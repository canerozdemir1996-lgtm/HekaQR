import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { notifyOrderPanel } from "@/lib/server/order-signal";
import { verifiedTable } from "@/lib/server/table-code";
import { toOrder, transition, type OrderRow } from "@/lib/restaurant";
import { buildOrderItems } from "@/lib/menu-pricing";
import { menuAccess } from "@/lib/server/menu-access";
import { authRequest, sbAdmin } from "@/lib/server/api-helpers";
import type { MenuData } from "@/lib/menu";
import { checkRateLimit, RATE_LIMITS, tooManyRequestsResponse } from "@/lib/rateLimit";
import { createOwnerInAppNotification, notifyOwnerOfSubmission } from "@/lib/email/ownerNotifications";
import { dispatchWebhook } from "@/lib/webhooks/dispatch";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

type QrMenuRow = {
  id: string;
  user_id: string;
  title: string;
  short_slug: string;
  is_active: boolean;
  dynamic_content: MenuData | null;
  webhook_url?: string | null;
  password: string | null;
  expires_at: string | null;
  updated_at: string | null;
};

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const json = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
const offline = () => json({ error: "Sipariş sistemine ulaşılamıyor. Tekrar deneyin." }, 503);
async function resolveMenu(req: NextRequest, slug: string, table: number, code: string | null) {
  const { data, error } = await sbAdmin()
    .from("qr_codes")
    .select(
      "id,user_id,title,short_slug,is_active,dynamic_content,updated_at,password,expires_at,webhook_url",
    )
    .eq("short_slug", slug)
    .eq("qr_type", "menu")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return offline();
  const row = data as QrMenuRow | null;
  if (
    !row ||
    row.dynamic_content?.kind !== "menu" ||
    (await menuAccess(row, req.headers.get("host"), req.cookies)) !== "allowed"
  )
    return json({ error: "Menü kullanılamıyor." }, 404);
  if (!verifiedTable(row.id, table, row.dynamic_content.tableCount || 10, code))
    return json({ error: "Lütfen masanızdaki QR kodu yeniden okutun." }, 403);
  return row;
}

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams;
  const slug = query.get("slug");
  const db = sbAdmin();
  if (slug) {
    const table = Number(query.get("tableNo"));
    const ids = (query.get("orderIds") || "")
      .split(",")
      .filter((id) => uuid.test(id))
      .slice(0, 10);
    if (!ids.length) return json({ orders: [] });
    const row = await resolveMenu(req, slug, table, query.get("seat"));
    if (row instanceof NextResponse) return row;
    const lookup = await db
      .from("menu_orders")
      .select("*")
      .eq("qr_id", row.id)
      .eq("table_no", table)
      .in("id", ids)
      .order("created_at", { ascending: false });
    return lookup.error ? offline() : json({ orders: lookup.data.map(toOrder) });
  }
  const auth = await authRequest(req);
  if (!auth || auth.role === "api") return json({ error: "Giriş yapın." }, 401);
  const id = query.get("id") || "";
  if (!uuid.test(id)) return json({ error: "Menü seçin." }, 400);
  const active = db
    .from("menu_orders")
    .select("*")
    .eq("user_id", auth.userId)
    .eq("qr_id", id)
    .is("paid_at", null)
    .eq("legacy_closed", false)
    .neq("status", "cancelled")
    .order("created_at")
    .limit(500);
  const recent = db
    .from("menu_orders")
    .select("*")
    .eq("user_id", auth.userId)
    .eq("qr_id", id)
    .or("paid_at.not.is.null,status.eq.cancelled")
    .order("updated_at", { ascending: false })
    .limit(40);
  const [a, r] = await Promise.all([active, recent]);
  if (a.error || r.error) return offline();
  const rows = new Map<string, OrderRow>();
  for (const o of [...a.data, ...r.data]) rows.set(o.id, o);
  return json({ orders: [...rows.values()].map(toOrder), more: a.data.length === 500 });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const body = await req.json().catch(() => null);
  const tableNo = Number(body?.tableNo);
  const slug = String(body?.slug || "");
  if (!/^[a-z0-9-]{1,40}$/.test(slug) || !Number.isInteger(tableNo) || tableNo < 1 || tableNo > 999)
    return json({ error: "Masayı kontrol edin." }, 400);
  if (
    !checkRateLimit(
      "menu_order:" + ip + ":" + slug + ":" + tableNo,
      RATE_LIMITS.MENU_ORDER.max,
      RATE_LIMITS.MENU_ORDER.windowMs,
    ) ||
    !checkRateLimit("menu_total:" + ip, 150, 60000)
  )
    return tooManyRequestsResponse();
  if (
    !slug ||
    !uuid.test(body?.requestId || "") ||
    !Array.isArray(body?.items) ||
    !body.items.every((i: { unitPrice: number }) => Number.isFinite(i?.unitPrice))
  )
    return json({ error: "Sepeti kontrol edin." }, 400);
  const row = await resolveMenu(req, slug, tableNo, String(body.seat || ""));
  if (row instanceof NextResponse) return row;
  const menu = row.dynamic_content!;
  const sb = sbAdmin();
  const note = String(body.note || "")
    .trim()
    .slice(0, 500);
  if (menu.ordersEnabled === false) return json({ error: "İşletme sipariş alımını durdurdu." }, 409);
  const items = buildOrderItems(menu, body.items, new Date());
  if (!items) return json({ error: "Ürün, stok veya fiyat değişti. Menüyü yenileyin." }, 409);
  const subtotal = items.reduce((sum, o) => sum + Math.round(o.lineTotal * 100), 0) / 100;
  const { data, error } = await sb.rpc("place_menu_order", {
    p_qr: row.id,
    p_owner: row.user_id,
    p_version: row.updated_at,
    p_table: tableNo,
    p_request: body.requestId,
    p_items: items,
    p_total: subtotal,
    p_note: note,
    p_currency: menu.currency,
  });
  if (error) return offline();
  if (!data?.order || data.order.table_no !== tableNo)
    return json({ error: "Menü değişti. Sayfayı yenileyin." }, 409);
  const order = toOrder(data.order);
  if (data.duplicate) return json({ order });
  after(async () => {
    const notifications = await Promise.allSettled([
      notifyOrderPanel(row.user_id, row.id),
      notifyOwnerOfSubmission(sb, row.user_id, {
        kind: "menu_order",
        qrTitle: row.title,
        tableNo,
        itemCount: items.length,
        subtotal,
        currency: order.currency,
      }),
      createOwnerInAppNotification(sb, row.user_id, {
        kind: "menu_order",
        qrTitle: row.title,
        tableNo,
        itemCount: items.length,
        subtotal,
        currency: order.currency,
      }),
      dispatchWebhook(row.webhook_url, {
        type: "menu_order.created",
        qrId: row.id,
        qrSlug: row.short_slug,
        data: { tableNo, items, note, subtotal, currency: order.currency },
      }),
    ]);
    if (notifications.some((n) => n.status === "rejected"))
      console.warn("[menu-orders] notification delivery failed");
  });
  return json({ order }, 201);
}
export async function PATCH(req: NextRequest) {
  const auth = await authRequest(req);
  if (!auth || auth.role === "api") return json({ error: "Giriş yapın." }, 401);
  const body = await req.json().catch(() => null);
  if (!uuid.test(body?.orderId || "")) return json({ error: "Sipariş seçin." }, 400);
  const db = sbAdmin();
  const current = await db
    .from("menu_orders")
    .select("*")
    .eq("id", body.orderId)
    .eq("legacy_closed", false)
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (current.error) return offline();
  if (!current.data) return json({ error: "Sipariş bulunamadı." }, 404);
  const next = transition(toOrder(current.data), body.action, new Date().toISOString());
  if (!next || body.version !== current.data.updated_at)
    return json({ error: "Sipariş değişti. Listeyi yenileyin." }, 409);
  const result = await db
    .from("menu_orders")
    .update({
      status: next.status,
      updated_at: next.updatedAt,
      paid_at: next.paidAt,
      payment_method: next.paymentMethod,
    })
    .eq("user_id", auth.userId)
    .eq("id", body.orderId)
    .eq("status", current.data.status)
    .eq("updated_at", body.version)
    .is("paid_at", null)
    .select("id")
    .maybeSingle();
  if (result.error) return offline();
  if (!result.data) return json({ error: "Bu sipariş zaten güncellendi." }, 409);
  after(() => notifyOrderPanel(auth.userId, current.data.qr_id));
  return json({ ok: true });
}
