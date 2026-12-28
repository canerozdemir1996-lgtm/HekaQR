/** Yedek HTML yalnızca sunucuda, asıl menünün erişim denetiminden sonra sunulur. */

import { sbAdmin } from "@/lib/server/api-helpers";

export interface SnapshotResult {
  ok: boolean;
  error?: string;
  snapshot_at?: string;
}

/** Menü JSON verisinden minimal fallback HTML üretir */
function escapeText(value: unknown) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function buildFallbackHtml(slug: string, menu: Record<string, unknown>): string {
  const name = escapeText(menu.restaurantName ?? menu.name ?? slug);
  const subtitle = escapeText(menu.subtitle ?? "");
  const currency = escapeText(menu.currency ?? "₺");
  const categories = Array.isArray(menu.categories) ? menu.categories : [];

  const categoriesHtml = categories
    .map((cat: Record<string, unknown>) => {
      const catName = escapeText(cat.name ?? "");
      const items = Array.isArray(cat.items) ? cat.items : [];
      const itemsHtml = items
        .map((item: Record<string, unknown>) => {
          const itemName = escapeText(item.name ?? "");
          const price = item.price !== undefined ? `${currency}${escapeText(item.price)}` : "";
          const desc = item.description ? `<p class="desc">${escapeText(item.description)}</p>` : "";
          return `<div class="item"><span class="item-name">${itemName}</span>${price ? `<span class="price">${price}</span>` : ""}${desc}</div>`;
        })
        .join("");
      return `<section class="category"><h2>${catName}</h2><div class="items">${itemsHtml}</div></section>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name} — Menü</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:640px;margin:0 auto;padding:16px;background:#fafafa;color:#1a1a1a}
  .banner{background:#1c382e;color:#fff;border-radius:12px;padding:20px;margin-bottom:24px;text-align:center}
  .banner h1{margin:0;font:italic 2rem Georgia,serif}
  .banner p{margin:6px 0 0;font-size:.9rem;opacity:.85}
  .offline-notice{background:#fef3c7;border:1px solid #fbbf24;border-radius:8px;padding:12px 16px;font-size:.85rem;color:#92400e;margin-bottom:20px}
  .category{background:#fff;border-radius:10px;padding:16px;margin-bottom:16px;box-shadow:0 1px 4px #0001}
  .category h2{margin:0 0 12px;font-size:1rem;color:#1c382e;border-bottom:1px solid #dee5da;padding-bottom:8px}
  .item{display:flex;flex-wrap:wrap;gap:4px;align-items:baseline;padding:8px 0;border-bottom:1px solid #f3f4f6}
  .item:last-child{border:none}
  .item-name{flex:1;font-weight:600;font-size:.95rem}
  .price{font-weight:700;color:#1c382e;font-size:.95rem}
  .desc{width:100%;font-size:.82rem;color:#6b7280;margin:2px 0 0}
  footer{text-align:center;font-size:.75rem;color:#9ca3af;margin-top:32px}
</style>
</head>
<body>
<div class="banner"><h1>${name}</h1>${subtitle ? `<p>${subtitle}</p>` : ""}</div>
<div class="offline-notice">Bu bir yedek menüdür. Güncel fiyatları ve ürünleri işletmeden teyit edebilirsiniz.</div>
${categoriesHtml || "<p style='text-align:center;color:#9ca3af'>Menü içeriği bulunamadı.</p>"}
<footer>Bu sayfa çevrimdışı yedekten sunulmaktadır.</footer>
</body>
</html>`;
}

/**
 * Belirtilen slug için menü snapshot'ı oluşturur.
 * Hata durumunda loglar ve menu_snapshots.error alanını günceller.
 */
export async function generateMenuSnapshot(slug: string): Promise<SnapshotResult> {
  const sb = sbAdmin();

  try {
    const { data: qrRaw, error: qrErr } = await sb
      .from("qr_codes")
      .select("id, dynamic_content")
      .eq("short_slug", slug.toLowerCase())
      .is("deleted_at", null)
      .maybeSingle();
    const qr = qrRaw as { id: string; dynamic_content: unknown } | null;

    if (qrErr || !qr) {
      return { ok: false, error: "QR bulunamadı." };
    }

    const rawMenu = qr.dynamic_content;

    if (!rawMenu || typeof rawMenu !== "object") {
      return { ok: false, error: "Bu QR için menü verisi bulunamadı." };
    }

    const { orders: _orders, ...menu } = rawMenu as Record<string, unknown>;
    const html = buildFallbackHtml(slug, menu);
    const snapshot_at = new Date().toISOString();

    const { error: upsertErr } = await sb
      .from("menu_snapshots")
      .upsert(
        {
          qr_id: qr.id,
          slug: slug.toLowerCase(),
          html,
          menu_json: null,
          snapshot_at,
          error: null,
          updated_at: snapshot_at,
        },
        { onConflict: "qr_id" },
      );

    if (upsertErr) {
      console.error("[menuSnapshot] upsert error:", upsertErr.message);
      return { ok: false, error: upsertErr.message };
    }

    return { ok: true, snapshot_at };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[menuSnapshot] unexpected error:", msg);
    // Hata bilgisini tabloya yaz (admin'in görmesi için)
    await sb
      .from("menu_snapshots")
      .update({ error: msg.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("slug", slug.toLowerCase())
      .then(() => null, () => null);
    return { ok: false, error: msg };
  }
}

/** Sessiz background görevi — QR güncelleme akışlarında kullanılır (fire-and-forget) */
export function updateMenuSnapshot(slug: string): void {
  generateMenuSnapshot(slug).then((r) => {
    if (!r.ok) console.warn(`[menuSnapshot] arka plan snapshot hatası: slug=${slug} err=${r.error}`);
  }).catch((e) => console.error("[menuSnapshot] uncaught:", e));
}
