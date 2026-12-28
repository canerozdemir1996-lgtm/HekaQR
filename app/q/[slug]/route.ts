import { verifiedTable } from "@/lib/server/table-code";
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { checkRateLimit, clientIp, RATE_LIMITS, tooManyRequestsResponse } from "@/lib/rateLimit";
import { resolveVerifiedDomainOwnerId } from "@/lib/domains/resolveDomainOwner";
import { isUnlockCookieValid, unlockCookieName } from "@/lib/qrPasswordGate";
import { getUserPlan } from "@/lib/check-plan";
import { loadScanCount } from "@/lib/server/scanCounts";
import { getRequestPublicOrigin } from "@/lib/requestPublicOrigin";
import { managedQrRedirectStatus } from "@/lib/qr-capabilities";
import { sbAdmin } from "@/lib/server/api-helpers";

export const dynamic = "force-dynamic";

function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function loadQrBySlugFresh(slug: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase server configuration is missing");
  }

  // This lookup is the source of truth for printed dynamic QR codes. Use a
  // direct, explicitly uncached PostgREST request so neither a long-lived
  // Supabase client nor Next's server fetch cache can retain an old target.
  const endpoint = new URL("/rest/v1/qr_codes", supabaseUrl);
  endpoint.searchParams.set("select", "*");
  endpoint.searchParams.set("short_slug", `eq.${slug.toLowerCase()}`);
  endpoint.searchParams.set("deleted_at", "is.null");
  endpoint.searchParams.set("limit", "2");

  const response = await fetch(endpoint, {
    method: "GET",
    cache: "no-store",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: "application/json",
      "Cache-Control": "no-cache, no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
  if (!response.ok) {
    throw new Error(`Fresh QR lookup failed (${response.status})`);
  }

  const rows = await response.json() as Record<string, any>[];
  if (rows.length > 1) {
    throw new Error("Duplicate QR slug detected");
  }
  return rows[0] ?? null;
}

// geoip-lite require anında ~60MB veri dosyasını senkron yükler; paylaşımlı
// hosting'de bu yükleme başarısız olabiliyor (eksik veri dosyası / bellek
// limiti) ve modül-seviyesi import tüm route'u 500'e düşürüyordu. Lazy-load
// edip hatayı yutuyoruz — geo çözümlenemezse yönlendirme yine de çalışır,
// sadece ülke/şehir alanı fallback değerine düşer.
let geoipModule: typeof import("geoip-lite") | null | undefined;

function geoLookup(ip: string): { country?: string; city?: string } | null {
  if (geoipModule === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      geoipModule = require("geoip-lite");
    } catch (err) {
      console.error("geoip-lite unavailable, skipping geo lookup:", err);
      geoipModule = null;
    }
  }
  try {
    return geoipModule ? geoipModule.lookup(ip) : null;
  } catch {
    return null;
  }
}

function detectDevice(userAgent: string) {
  if (/tablet|ipad/i.test(userAgent)) return "tablet";
  if (/mobile|iphone|android/i.test(userAgent)) return "mobile";
  return "desktop";
}

function detectOs(userAgent: string) {
  if (/windows/i.test(userAgent)) return "Windows";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "iOS";
  if (/android/i.test(userAgent)) return "Android";
  if (/mac/i.test(userAgent)) return "MacOS";
  if (/linux/i.test(userAgent)) return "Linux";
  return "Unknown";
}

function currentMonthPeriod() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Aylık tarama limitini kontrol eder. Plan bilgisi okunamazsa veya RPC henüz
// migrate edilmemişse (isSchemaCompatError benzeri durum) sessizce true döner —
// bir altyapı arızası asla mevcut taramaları loglamayı durdurmamalı.
async function isUnderMonthlyScanCap(
  supabase: ReturnType<typeof sbAdmin>,
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId) return true;

  try {
    const cap = (await getUserPlan(userId)).limits.max_monthly_scans;
    if (cap === -1) return true;

    const { data, error } = await supabase.rpc("increment_monthly_scan_count", {
      p_user_id: userId,
      p_period: currentMonthPeriod(),
      p_cap: cap,
    });
    if (error) return true;
    return data !== false;
  } catch {
    return true;
  }
}

function redirectNoStore(url: URL | string, visitorId: string, status?: 301 | 302 | 307 | 308) {
  const response = status ? NextResponse.redirect(url, { status }) : NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store, max-age=0");
  response.cookies.set("qr_visitor_id", visitorId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const publicOrigin = getRequestPublicOrigin(req);
  const appUrl = (path: string) => new URL(path, publicOrigin);

  try {
    const ip = clientIp(req);
    const visitorId = req.cookies.get("qr_visitor_id")?.value || crypto.randomUUID();
    if (!checkRateLimit(`qr_scan:${ip}`, RATE_LIMITS.QR_SCAN.max, RATE_LIMITS.QR_SCAN.windowMs)) {
      return tooManyRequestsResponse();
    }

    const { slug } = await params;
    if (!slug) {
      return redirectNoStore(appUrl("/404"), visitorId);
    }

    // Redirects and dashboard mutations must use the exact same privileged
    // Supabase client. A separate client (especially one falling back to the
    // anon key) can make a successful edit and the public redirect observe
    // different database state.
    const supabase = sbAdmin();

    const qr = await loadQrBySlugFresh(slug);

    if (!qr) {
      return redirectNoStore(appUrl("/404"), visitorId);
    }

    // Bu sunucu birden fazla müşterinin custom domain'ini tek bir app
    // instance'ına proxy'liyor (nginx, bkz. scripts/provision-custom-domain.sh).
    // İstek bir müşterinin kendi doğrulanmış domain'i üzerinden geldiyse,
    // sadece O domain'in sahibine ait QR'lar gösterilebilir — aksi halde
    // herkes herkesin QR'ını kendi domain'inde görebilirdi.
    const domainOwnerId = await resolveVerifiedDomainOwnerId(req.headers.get("host"), supabase);
    if (domainOwnerId && qr.user_id !== domainOwnerId) {
      return redirectNoStore(appUrl("/404"), visitorId);
    }

    if (qr.is_active === false) {
      return redirectNoStore(appUrl("/inactive"), visitorId);
    }
    if (qr.expires_at && new Date() > new Date(qr.expires_at)) {
      return redirectNoStore(appUrl("/expired"), visitorId);
    }
    const actualScanCount = qr.scan_limit ? await loadScanCount(supabase, qr.id).catch(() => Number(qr.scan_count ?? 0)) : Number(qr.scan_count ?? 0);
    if (qr.scan_limit && actualScanCount >= qr.scan_limit) {
      return redirectNoStore(appUrl("/limit-reached"), visitorId);
    }
    if (qr.password) {
      const unlockCookie = req.cookies.get(unlockCookieName(slug))?.value;
      if (!isUnlockCookieValid(slug, qr.password, unlockCookie)) {
        const gate=appUrl("/protected/"+slug);
        for (const key of ["table","seat","lang"]) {
          const param=req.nextUrl.searchParams.get(key);
          if(param && param.length<=32)gate.searchParams.set(key,param);
        }
        return redirectNoStore(gate, visitorId);
      }
    }

    const userAgent = req.headers.get("user-agent") || "";
    // Vercel'de değiliz — geoip-lite ile IP'den ülke/şehir çözümlüyoruz.
    // Nginx X-Real-Country header'ı varsa önce onu deneriz (gelecekte nginx
    // GeoIP modülü eklenirse sıfır kod değişikliğiyle çalışır).
    const rawIpForGeo = ip;
    // Strip IPv4-mapped IPv6 prefix so geoip-lite can look up the IP
    const normalizedIp = rawIpForGeo.startsWith("::ffff:") ? rawIpForGeo.slice(7) : rawIpForGeo;
    const geoOverrideCountry = req.headers.get("x-real-country");
    const geoOverrideCity = req.headers.get("x-real-city");
    const geo = normalizedIp && normalizedIp !== "unknown" ? geoLookup(normalizedIp) : null;
    const country = geoOverrideCountry || geo?.country || "TR";
    const city = geoOverrideCity || geo?.city || null;
    const deviceType = detectDevice(userAgent);
    const os = detectOs(userAgent);

    const decodedCity = city ? (() => {
      try {
        return decodeURIComponent(city);
      } catch {
        return city;
      }
    })() : null;

    const shouldLogScan = await isUnderMonthlyScanCap(supabase, qr.user_id);

    const signedTable=qr.qr_type==="menu" ? verifiedTable(qr.id,Number(req.nextUrl.searchParams.get("table")),qr.dynamic_content?.tableCount||10,req.nextUrl.searchParams.get("seat")) : 0;
    if (shouldLogScan) {
      const { error: scanLogError } = await supabase.from("scan_logs").insert({
          qr_id: qr.id,
          ...(signedTable?{menu_table:signedTable}:{}),
          device: deviceType,
          os,
          country,
          city: decodedCity,
          ip_hash: ip === "unknown" ? null : sha256(ip),
          fingerprint: sha256(visitorId),
          user_agent: userAgent,
        });

      if (scanLogError) {
        console.error("Analytics log error:", scanLogError);
      }
    }
    // Aylık tarama limiti dolan kullanıcılar için yönlendirme her zaman
    // çalışmaya devam eder — sadece analitik kaydı durur. Ziyaretçi etkisi
    // sıfırdır; sahibi panelde "limite ulaşıldı" bilgisini görür.

    if (qr.qr_type === "vcard") {
      return redirectNoStore(appUrl(`/card/${slug}`), visitorId);
    }

    if (qr.qr_type === "wifi") {
      return redirectNoStore(appUrl(`/wifi/${slug}`), visitorId);
    }

    if (qr.qr_type === "text") {
      return redirectNoStore(appUrl(`/text/${slug}`), visitorId);
    }

    if (qr.qr_type === "audio") {
      return redirectNoStore(appUrl(`/audio/${slug}`), visitorId);
    }

    if (qr.qr_type === "multi" || qr.dynamic_content?.kind === "multi") {
      return redirectNoStore(appUrl(`/links/${slug}`), visitorId);
    }

    if (qr.qr_type === "menu" || qr.dynamic_content?.kind === "menu") {
      const menuUrl = appUrl(`/menu/${slug}`);
      const table = signedTable ? String(signedTable) : "";
      const lang = req.nextUrl.searchParams.get("lang");
      if (table && /^\d{1,3}$/.test(table)) menuUrl.searchParams.set("table", table);
      if (signedTable) menuUrl.searchParams.set("seat",req.nextUrl.searchParams.get("seat")!);
      if (lang === "tr" || lang === "en") menuUrl.searchParams.set("lang", lang);
      return redirectNoStore(menuUrl, visitorId);
    }

    if (qr.qr_type === "feedback" || qr.dynamic_content?.kind === "feedback") {
      const feedbackUrl = appUrl(`/feedback/${slug}`);
      const deviceId = req.nextUrl.searchParams.get("deviceId");
      const lang = req.nextUrl.searchParams.get("lang");
      if (deviceId) feedbackUrl.searchParams.set("deviceId", deviceId);
      if (lang === "tr" || lang === "en") feedbackUrl.searchParams.set("lang", lang);
      return redirectNoStore(feedbackUrl, visitorId);
    }

    if (qr.dynamic_content?.kind === "booking") {
      const bookingUrl = appUrl(`/booking/${slug}`);
      const lang = req.nextUrl.searchParams.get("lang");
      if (lang === "tr" || lang === "en") bookingUrl.searchParams.set("lang", lang);
      return redirectNoStore(bookingUrl, visitorId);
    }

    if (qr.dynamic_content?.kind === "doc") {
      const docUrl = appUrl(`/doc/${slug}`);
      return redirectNoStore(docUrl, visitorId);
    }

    if (qr.dynamic_content?.kind === "appstore") {
      return redirectNoStore(appUrl(`/appstore/${slug}`), visitorId);
    }

    if (qr.qr_type === "coupon" || qr.dynamic_content?.kind === "coupon") {
      return redirectNoStore(appUrl(`/coupon/${slug}`), visitorId);
    }

    if (qr.qr_type === "quiz" || qr.dynamic_content?.kind === "exam") {
      const examUrl = appUrl(`/exam/${slug}`);
      const code = req.nextUrl.searchParams.get("code");
      const submission = req.nextUrl.searchParams.get("submission");
      if (code) examUrl.searchParams.set("code", code);
      if (submission) examUrl.searchParams.set("submission", submission);
      return redirectNoStore(examUrl, visitorId);
    }

    if (qr.dynamic_content?.kind === "gs1") {
      return redirectNoStore(appUrl(`/product/${slug}`), visitorId);
    }

    let finalUrl = qr.target_url;
    let targetSource = "base";

    if (qr.rules?.country_redirect?.[country]) {
      finalUrl = qr.rules.country_redirect[country];
      targetSource = "country";
    } else if (qr.rules?.device_redirect?.[deviceType]) {
      finalUrl = qr.rules.device_redirect[deviceType];
      targetSource = "device";
    }

    if (qr.ab_test_url && qr.ab_test_weight) {
      const rand = Math.random() * 100;
      if (rand > qr.ab_test_weight) {
        finalUrl = qr.ab_test_url;
        targetSource = "ab";
      }
    }

    if (!finalUrl || typeof finalUrl !== "string") {
      return redirectNoStore(appUrl("/404"), visitorId);
    }

    const target = new URL(finalUrl);
    if (qr.utm_source) target.searchParams.set("utm_source", qr.utm_source);
    if (qr.utm_medium) target.searchParams.set("utm_medium", qr.utm_medium);
    if (qr.utm_campaign) target.searchParams.set("utm_campaign", qr.utm_campaign);
    if (qr.utm_term) target.searchParams.set("utm_term", qr.utm_term);
    if (qr.utm_content) target.searchParams.set("utm_content", qr.utm_content);

    const response = redirectNoStore(target.toString(), visitorId, managedQrRedirectStatus(qr, qr.redirect_type));
    // Non-sensitive production diagnostics: confirms which resolver build and
    // optional routing layer selected the destination without exposing URLs.
    response.headers.set("X-QR-Resolver-Version", "2026-09-11.1");
    response.headers.set("X-QR-Target-Source", targetSource);
    response.headers.set(
      "X-QR-Record-Version",
      sha256(`${qr.id}:${qr.updated_at ?? ""}:${qr.target_url ?? ""}`).slice(0, 12),
    );
    return response;
  } catch (error) {
    console.error("QR redirect error:", error);
    const visitorId = req.cookies.get("qr_visitor_id")?.value || crypto.randomUUID();
    return redirectNoStore(appUrl("/404"), visitorId);
  }
}
