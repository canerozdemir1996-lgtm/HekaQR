import { NextRequest, NextResponse } from "next/server";
import { authRequest, sbAdmin } from "@/lib/server/api-helpers";
import { orderTopic } from "@/lib/server/order-signal";
import { tableCode } from "@/lib/server/table-code";
import { getPublicAppOrigin } from "@/lib/publicOrigin";
import { range, report, toOrder, type OrderRow } from "@/lib/restaurant";
import type { MenuData } from "@/lib/menu";
import { menuSchema } from "@/lib/schemas/menu";
import { updateMenuSnapshot } from "@/lib/services/menuSnapshotService";

export const dynamic = "force-dynamic";
function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}
const failure = () =>
  json({ error: "İşletme verileri yüklenemedi. Bağlantıyı ve veritabanı kurulumunu kontrol edin." }, 503);
export async function GET(req: NextRequest) {
  const auth = await authRequest(req);
  if (!auth || auth.role === "api") return json({ error: "Tekrar giriş yapın." }, 401);
  const db = sbAdmin();
  const query = req.nextUrl.searchParams;
  const id = query.get("id");
  const owned = db
    .from("qr_codes")
    .select("id,title,short_slug,is_active,updated_at,dynamic_content")
    .eq("user_id", auth.userId)
    .eq("qr_type", "menu")
    .is("deleted_at", null);
  const { data, error } = await (id ? owned.eq("id", id) : owned.order("created_at")).limit(1).maybeSingle();
  if (error) return failure();
  if (!data) return json({ shop: null });
  const menu = data.dynamic_content as MenuData;
  if (!menu?.categories) return failure();
  if (query.has("days")) {
    const period = range(Number(query.get("days")));
    const scans = await db.rpc("menu_scan_days", {
      p_owner: auth.userId,
      p_qr: data.id,
      p_from: period.from,
      p_to: period.to,
    });
    if (scans.error) return failure();
    const rows: OrderRow[] = [];
    for (;;) {
      const page = await db
        .from("menu_orders")
        .select("id,table_no,items,subtotal,currency,status,created_at,paid_at")
        .eq("user_id", auth.userId)
        .eq("qr_id", data.id)
        .gte("created_at", period.from)
        .lt("created_at", period.to)
        .order("created_at")
        .order("id")
        .range(rows.length, rows.length + 499);
      if (page.error) return failure();
      rows.push(...(page.data as OrderRow[]));
      if (page.data.length < 500) break;
    }
    return json({ report: report(rows.map(toOrder), scans.data || [], period, menu.currency) });
  }
  const links = Array.from(
    { length: Math.min(menu.tableCount || 10, 999) },
    (_, i) =>
      getPublicAppOrigin() +
      "/q/" +
      encodeURIComponent(data.short_slug) +
      "?table=" +
      (i + 1) +
      "&seat=" +
      tableCode(data.id, i + 1),
  );
  return json({ shop: { ...data, dynamic_content: { ...menu, orders: undefined }, links, orderTopic: orderTopic(auth.userId, data.id) } });
}
export async function PUT(req: NextRequest) {
  const auth = await authRequest(req);
  if (!auth || auth.role === "api") return json({ error: "Tekrar giriş yapın." }, 401);
  const body = await req.json().catch(() => null);
  const parsed = menuSchema.safeParse(body?.menu);
  if (!parsed.success || !body?.id || !body.version)
    return json({ error: "Ürünleri, fiyatları ve masa sayısını kontrol edin." }, 400);
  const db = sbAdmin();
  const { data: row, error } = await db
    .from("qr_codes")
    .select("short_slug,dynamic_content,read_only_reason")
    .eq("user_id", auth.userId)
    .eq("id", body.id)
    .eq("qr_type", "menu")
    .is("deleted_at", null)
    .eq("updated_at", body.version)
    .maybeSingle();
  if (error) return failure();
  if (!row) return json({ error: "Başka bir ekranda değişiklik yapıldı. Sayfayı yenileyin." }, 409);
  if (row.read_only_reason) return json({ error: "Bu menü şu anda salt okunur." }, 403);
  const menu = { ...parsed.data, kind: "menu", orders: row.dynamic_content?.orders ?? [] };
  const write = await db
    .from("qr_codes")
    .update({ dynamic_content: menu, title: menu.restaurantName, updated_at: new Date().toISOString() })
    .eq("id", body.id)
    .eq("user_id", auth.userId)
    .is("deleted_at", null)
    .eq("updated_at", body.version)
    .select("id")
    .maybeSingle();
  if (write.error) return failure();
  if (!write.data) return json({ error: "Menü değişti. Sayfayı yenileyin." }, 409);
  updateMenuSnapshot(row.short_slug);
  return json({ ok: true });
}
