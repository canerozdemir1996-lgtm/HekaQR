import { createHmac } from "node:crypto";

// Only the owner's authenticated shop response contains this opaque topic.
// Broadcast is an invalidation hint. Order data always requires an authenticated read.
export function orderTopic(owner: string, menu: string) {
  const key = process.env.MENU_TABLE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Sipariş bağlantısı yapılandırılmadı.");
  return "orders-" + createHmac("sha256", key)
    .update("qrpublish:orders:v1:" + owner + ":" + menu)
    .digest("base64url");
}

export async function notifyOrderPanel(owner: string, menu: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !apikey) return;
  try {
    const result = await fetch(new URL("/realtime/v1/api/broadcast", url), {
      method: "POST",
      headers: { apikey, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ topic: orderTopic(owner, menu), event: "refresh", payload: {}, private: false }],
      }),
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!result.ok) console.warn("[menu-orders] refresh signal returned", result.status);
    await result.body?.cancel();
  } catch {
    // The transaction has already committed. The panel also resyncs on a timer.
    console.warn("[menu-orders] refresh signal unavailable");
  }
}
