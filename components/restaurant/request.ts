export async function request(path: string, method = "GET", payload?: unknown) {
  const r = await fetch(path, {
    cache: "no-store",
    method,
    headers: { "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(14000),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) throw Error(body?.error || "Bağlantı kurulamadı. Yeniden deneyin.");
  return body;
}
