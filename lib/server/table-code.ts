import { createHmac, timingSafeEqual } from "node:crypto";

// Create only in the owner's authenticated panel. A public menu URL cannot select a table.
export function tableCode(qrId: string, table: number) {
  const key = process.env.MENU_TABLE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw Error("Masa anahtarı eksik");
  return createHmac("sha256", key)
    .update("qrpublish:table:v1:" + qrId + ":" + table)
    .digest("base64url")
    .slice(0, 24);
}

export function verifiedTable(qrId: string, table: number, count: number, value?: string | null) {
  if (
    !Number.isInteger(table) ||
    table < 1 ||
    !Number.isInteger(count) ||
    table > count ||
    count > 999 ||
    !value ||
    !/^[a-zA-Z0-9_-]{24}$/.test(value)
  )
    return 0;
  return timingSafeEqual(Buffer.from(value), Buffer.from(tableCode(qrId, table))) ? table : 0;
}
