import { ownsFolder } from "@/lib/server/folder-access";
import { generateVCF } from "@/lib/contact-card";
import { contactCardSchema } from "@/lib/schemas/contact-card";
import { getPublicAppOrigin } from "@/lib/publicOrigin";
import { updateMenuSnapshot } from "@/lib/services/menuSnapshotService";
import { NextRequest, NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/middleware/auditLog";
import { createQrCodeSchema, isProductIntegration } from "@/lib/schemas/validationSchemas";
import { verifyImportDispatchToken } from "@/lib/server/import-dispatch-auth";
import { validateRequestBody } from "@/lib/middleware/validation";
import { checkRateLimit, RATE_LIMITS, tooManyRequestsResponse } from "@/lib/rateLimit";
import { menuSchema } from "@/lib/schemas/menu";
import { webAddress } from "@/lib/instant-code";
import { authRequest, sbAdmin, isSchemaCompatError, safeDbErrorMessage } from "@/lib/server/api-helpers";
import { getVisibleQrTemplate, resolveQrTemplateId } from "@/lib/qr-templates";
import { buildApiQrPngUrl } from "@/lib/utils/urlBuilder";
import { loadScanCountMap as loadQrScanCountMap } from "@/lib/server/scanCounts";
import { managedQrRedirectStatus, supportsQrMode } from "@/lib/qr-capabilities";
import { IMPORT_HEADERS, LEGACY_IMPORT_HEADERS } from "@/lib/brand";

export const dynamic = "force-dynamic";

async function apiKeyQuotaResponse(auth: { userId: string; role?: string }) {
  if (auth.role !== "api") return null;
  try {
    const { assertCanUseApi } = await import("@/lib/check-plan");
    await assertCanUseApi(auth.userId);
    return null;
  } catch (error) {
    const e = error as Error & { code?: string; planInfo?: unknown };
    return NextResponse.json({ error: e.message, code: e.code ?? "API_ACCESS_DENIED", plan_info: e.planInfo ?? null }, { status: 402 });
  }
}

const ORG_ROLE_RANK: Record<string, number> = {
  owner: 4,
  admin: 3,
  editor: 2,
  viewer: 1,
};

async function getActiveOrgMemberships(sb: ReturnType<typeof sbAdmin>, userId: string) {
  const { data, error } = await sb
    .from("organization_members")
    .select("org_id, role")
    .eq("user_id", userId)
    .eq("status", "active");

  if (error) return [];
  return (data ?? []) as { org_id: string; role: string }[];
}

async function getOrgRole(sb: ReturnType<typeof sbAdmin>, userId: string, orgId: string) {
  const { data, error } = await sb
    .from("organization_members")
    .select("role, status")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data || data.status !== "active") return null;
  return data.role as string;
}

type QrListRow = {
  id: string;
  title: string;
  short_slug: string;
  qr_type: string | null;
  is_active: boolean | null;
  scan_count: number | null;
  created_at: string;
  updated_at?: string | null;
  style_id?: string | null;
  folder_id?: string | null;
  organization_id?: string | null;
  user_id?: string | null;
  tags?: string[] | null;
  kind?: string | null;
};

function withApiUrls<T extends { id: string; updated_at?: string | null }>(req: NextRequest, row: T) {
  return {
    ...row,
    png_url: buildApiQrPngUrl(row.id, 720, req.nextUrl.origin, row.updated_at ?? null),
  };
}

export async function GET(req: NextRequest) {
  const auth = await authRequest(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const apiQuotaError = await apiKeyQuotaResponse(auth);
  if (apiQuotaError) return apiQuotaError;
  const sb = sbAdmin();
  const requestedLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") ?? "500", 10);
  const requestedOffset = Number.parseInt(req.nextUrl.searchParams.get("offset") ?? "0", 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(500, Math.max(1, requestedLimit)) : 500;
  const offset = Number.isFinite(requestedOffset) ? Math.max(0, requestedOffset) : 0;
  const orgs = await getActiveOrgMemberships(sb, auth.userId);
  const orgIds = orgs.map((org) => org.org_id).filter(Boolean);

  const applyOwnership = (query: any) => (
    orgIds.length
      ? query.or(`user_id.eq.${auth.userId},organization_id.in.(${orgIds.join(",")})`)
      : query.eq("user_id", auth.userId)
  );

  const fullColumns = "id,title,short_slug,qr_type,qr_mode,is_active,scan_count,created_at,updated_at,style_id,folder_id,organization_id,user_id,tags,kind:dynamic_content->>kind";
  const minimalColumns = "id,title,short_slug,qr_type,is_active,scan_count,created_at,style_id,user_id";
  let { data, error, count } = await applyOwnership(
    sb
      .from("qr_codes")
      .select(fullColumns, { count: "exact" })
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1),
  ) as { data: QrListRow[] | null; error: { message: string; code?: string } | null; count: number | null };

  if (error && isSchemaCompatError(error)) {
    const fallback = await applyOwnership(
      sb
        .from("qr_codes")
        .select(minimalColumns, { count: "exact" })
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1),
    ) as { data: QrListRow[] | null; error: { message: string; code?: string } | null; count: number | null };
    data = fallback.data;
    error = fallback.error;
    count = fallback.count;
  }

  if (error) return NextResponse.json({ error: safeDbErrorMessage(error, "qrcodes.GET") }, { status: 500 });
  const qrIds = (data ?? []).map((row) => row.id);
  const scanCountMap = await loadQrScanCountMap(sb, qrIds).catch(() => null);
  const qrcodes = (data ?? []).map(row => {
    const { kind, ...summary } = row;
    return withApiUrls(req, {
      ...summary,
      template_id: row.style_id ?? null,
      scan_count: scanCountMap?.get(row.id) ?? row.scan_count ?? 0,
      dynamic_content: kind ? { kind } : null,
    });
  });
  const total = count ?? qrcodes.length;
  return NextResponse.json({
    qrcodes,
    pagination: {
      total,
      limit,
      offset,
      has_more: offset + qrcodes.length < total,
    },
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(req: NextRequest) {
  const auth = await authRequest(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const apiQuotaError = await apiKeyQuotaResponse(auth);
  if (apiQuotaError) return apiQuotaError;

  const trustedImportDispatch = verifyImportDispatchToken(
    req.headers.get(IMPORT_HEADERS.token) ?? req.headers.get(LEGACY_IMPORT_HEADERS.token),
    req.headers.get(IMPORT_HEADERS.batch) ?? req.headers.get(LEGACY_IMPORT_HEADERS.batch),
    req.headers.get(IMPORT_HEADERS.row) ?? req.headers.get(LEGACY_IMPORT_HEADERS.row),
    auth.userId,
  );
  if (!trustedImportDispatch && !checkRateLimit(`qr_create:${auth.userId}`, RATE_LIMITS.QR_CREATE.max, RATE_LIMITS.QR_CREATE.windowMs)) {
    return tooManyRequestsResponse();
  }

  const validation = await validateRequestBody(req, createQrCodeSchema);
  if (!validation.valid) {
    return NextResponse.json(
      { error: validation.error.message, details: (validation.error as { details?: unknown }).details ?? null },
      { status: 400 }
    );
  }
  const payload = validation.data;
  const qrMode = payload.qr_mode ?? "dynamic";
  const kind = payload.dynamic_content?.kind;
  const productIntegration = isProductIntegration(payload, auth.role === "api" || trustedImportDispatch);
  if ((!payload.qr_type || payload.qr_type === "url" || payload.qr_type === "product") && webAddress(payload.target_url) !== payload.target_url) {
    return NextResponse.json({ error: "Geçerli bir HTTP veya HTTPS bağlantısı girin." }, { status: 400 });
  }
  if (!productIntegration && (
    !["url", "menu", "vcard", "wifi", "email", "phone", "sms", "text", "whatsapp", "location"].includes(payload.qr_type ?? "url")
    || (kind && kind !== (payload.qr_type ?? "url"))
  )) {
    return NextResponse.json({ error: "Bu QR türü artık yeni kayıtlara kapalı." }, { status: 400 });
  }
  const staticCard = trustedImportDispatch && payload.qr_type === "vcard" && qrMode === "static";
  const isCard = payload.qr_type === "vcard" && !staticCard;
  if (staticCard) {
    const parsed = contactCardSchema.safeParse(payload.vcard_data);
    if (!parsed.success) return NextResponse.json({error:"Kartvizit verisi geçersiz."}, {status:400});
    const {firstName="",lastName="", phone, email, company} = parsed.data;
    payload.target_url = generateVCF({firstName,lastName,phone,email,company});
    if (new TextEncoder().encode(payload.target_url).length > 2000) {
      return NextResponse.json({error:"Kartvizit QR koduna sığmıyor."},{status:400});
    }
    payload.vcard_data = null;
  }
  if (isCard && (qrMode !== "dynamic" || payload.is_dynamic === false || !contactCardSchema.safeParse(payload.vcard_data).success)) {
    return NextResponse.json({ error: "Kartvizitin adını, görsellerini ve bağlantılarını kontrol edin." }, { status: 400 });
  }
  if (payload.qr_type === "menu" && (payload.is_dynamic === false || !menuSchema.safeParse(payload.dynamic_content).success)) {
    return NextResponse.json({ error: "Menü içeriği eksik." }, { status: 400 });
  }
  if (!supportsQrMode(payload.qr_type, qrMode)) {
    return NextResponse.json({ error: "Bu QR türü seçilen oluşturma modunu desteklemiyor." }, { status: 400 });
  }
  if (trustedImportDispatch) {
    try {
      const { canAccessFeature, getUserPlan } = await import("@/lib/check-plan");
      const { consumeMonthlyPlanUsage } = await import("@/lib/plan-usage");
      const planInfo = await getUserPlan(auth.userId);
      if (!(await canAccessFeature(auth.userId, "bulk_upload"))) {
        return NextResponse.json({ error: "Toplu QR oluşturma mevcut planınızda yok.", code: "BULK_ACCESS_DENIED", plan_info: planInfo }, { status: 402 });
      }
      const accepted = await consumeMonthlyPlanUsage(auth.userId, "bulk_qr_created", planInfo.limits.max_bulk_qr_per_month);
      if (!accepted) {
        return NextResponse.json({ error: "Aylık toplu QR oluşturma kotanız doldu.", code: "BULK_MONTHLY_LIMIT_REACHED", plan_info: planInfo }, { status: 402 });
      }
    } catch (error) {
      const e = error as Error;
      return NextResponse.json({ error: e.message || "Toplu QR kotası kontrol edilemedi." }, { status: 500 });
    }
  }
  let planInfo: Awaited<ReturnType<typeof import("@/lib/check-plan").assertCanCreateQR>> | null = null;
  if (qrMode === "dynamic") {
    try {
      const { assertCanCreateQR } = await import("@/lib/check-plan");
      planInfo = await assertCanCreateQR(auth.userId);
    } catch (e: any) {
      return NextResponse.json({ error: e.message, code: e.code ?? "PLAN_LIMIT", plan_info: e.planInfo ?? null }, { status: 402 });
    }
  }

  const sb = sbAdmin();
  if (payload.folder_id && !(await ownsFolder(sb, auth.userId, payload.folder_id))) {
    return NextResponse.json({ error: "Klasör bulunamadı." }, { status: 404 });
  }
  if (isCard && planInfo) {
    try {
      const { assertCanCreateVcardPage } = await import("@/lib/check-plan");
      await assertCanCreateVcardPage(auth.userId, planInfo);
    } catch (error) {
      const e = error as Error & { code?: string };
      if (e.code !== "VCARD_LIMIT_REACHED") return NextResponse.json({ error: "Kartvizit limiti kontrol edilemedi." }, { status: 503 });
      return NextResponse.json({ error: e.message, code: e.code }, { status: 402 });
    }
  }
  const isMenuPayload = payload.qr_type === "menu";
  if (isMenuPayload && planInfo) {
    try {
      const { assertCanCreateMenuQr } = await import("@/lib/check-plan");
      await assertCanCreateMenuQr(auth.userId, planInfo);
    } catch (error) {
      const e = error as Error & { code?: string };
      if (e.code !== "MENU_QR_LIMIT_REACHED") return NextResponse.json({ error: "Menü limiti kontrol edilemedi." }, { status: 503 });
      return NextResponse.json({ error: e.message, code: e.code }, { status: 402 });
    }
  }
  const dynamicContent = isMenuPayload
    ? { ...payload.dynamic_content, kind: "menu", orders: [] }
    : productIntegration && payload.is_dynamic !== false ? (payload.dynamic_content ?? {}) : null;
  const organizationId = typeof payload.organization_id === "string" && payload.organization_id
    ? payload.organization_id
    : null;

  if (organizationId) {
    const role = await getOrgRole(sb, auth.userId, organizationId);
    if (!role || ORG_ROLE_RANK[role] < ORG_ROLE_RANK.editor) {
      return NextResponse.json({ error: "Bu organizasyonda QR oluşturma yetkiniz yok." }, { status: 403 });
    }
  }

  const templateId = resolveQrTemplateId(payload);
  const selectedTemplate = templateId
    ? await getVisibleQrTemplate(sb, auth.userId, templateId).catch(() => null)
    : null;

  if (templateId && !selectedTemplate) {
      return NextResponse.json({ error: "Seçilen QR şablonuna erişiminiz yok." }, { status: 403 });
  }

  const row = {
    user_id: auth.userId,
    organization_id: organizationId,
    title: payload.title,
    short_slug: payload.short_slug,
    target_url: isCard ? getPublicAppOrigin() + "/card/" + payload.short_slug : payload.target_url,
    qr_type: payload.qr_type ?? "url",
    qr_mode: qrMode,
    static_payload: qrMode === "static" ? payload.target_url : null,
    is_active: payload.is_active ?? true,
    scan_count: 0,
    style_id: templateId,
    // null = seçili şablonu canlı kullan; nesne = bu QR'a özel tasarım.
    // Eski/haricî istemci yalnız style_id gönderirse de şablona bağlı kalır.
    qr_design: payload.qr_design !== undefined
      ? payload.qr_design
      : selectedTemplate
        ? null
        : {},
    pixel_id: payload.pixel_id ?? null,
    pixel_enabled: payload.pixel_enabled ?? false,
    password: payload.password ?? null,
    scan_limit: payload.scan_limit ?? null,
    expires_at: payload.expires_at ?? null,
    utm_source: payload.utm_source ?? null,
    utm_medium: payload.utm_medium ?? null,
    utm_campaign: payload.utm_campaign ?? null,
    utm_term: payload.utm_term ?? null,
    utm_content: payload.utm_content ?? null,
    redirect_type: String(managedQrRedirectStatus(
      { qr_mode: qrMode, qr_type: payload.qr_type },
      payload.redirect_type,
    )),
    ab_test_url: payload.ab_test_url ?? null,
    ab_test_weight: payload.ab_test_weight ?? null,
    tags: payload.tags ?? [],
    notes: payload.notes ?? null,
    vcard_data: payload.vcard_data ?? null,
    folder_id: payload.folder_id ?? null,
    rules: payload.rules ?? {},
    ga4_measurement_id: payload.ga4_measurement_id ?? null,
    gtm_container_id: payload.gtm_container_id ?? null,
    webhook_url: payload.webhook_url ?? null,
    // Dinamik QR desteği
    is_dynamic: qrMode === "dynamic",
    dynamic_content: dynamicContent,
    event_data: payload.event_data ?? null,
    location_data: payload.location_data ?? null,
    document_urls: payload.document_urls ?? [],
  };

  const { data, error } = await sb.from("qr_codes").insert(row).select().single();
  if (error) {
    void logAuditEvent(sb, { user_id: auth.userId, action: "create", resource: "qr_code", status: "failure", status_code: 400 });
    return NextResponse.json({ error: error.code === "23505" ? "Bu kısa bağlantı kullanılıyor." : safeDbErrorMessage(error, "qrcodes.create") }, { status: error.code === "23505" ? 409 : 400 });
  }
  if (data.qr_type === "menu") updateMenuSnapshot(data.short_slug);
  void logAuditEvent(sb, { user_id: auth.userId, action: "create", resource: "qr_code", resource_id: data.id, status: "success", status_code: 201, details: { title: data.title, slug: data.short_slug } });
  return NextResponse.json({ qrcode: withApiUrls(req, { ...data, template_id: data.style_id ?? null }) });
}
