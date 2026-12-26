import { bakeryMenu } from "./bakery-menu";
import type { MenuOrder } from "./menu";
import { buildOrderItems } from "./menu-pricing";

export const trialMenu = bakeryMenu();
export const trialId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const trialNotes = ["", "İki çatal lütfen.", "Çikolata sosu ayrı olsun.", "Mum ekler misiniz?"];

// This exercise accepts only the sample catalog and predefined notes. Never persist it as a sale.
export function receiveTrial(value: unknown, now = new Date()): MenuOrder | null {
  if (!value || typeof value !== "object") return null;
  const { id, items: rows, note } = value as Record<string, unknown>;
  if (
    typeof id !== "string" ||
    !trialId.test(id) ||
    typeof note !== "number" ||
    !Number.isInteger(note) ||
    (!trialNotes[note] && note !== 0) ||
    !Array.isArray(rows) ||
    rows.length > 6
  )
    return null;
  const items = buildOrderItems(trialMenu, rows, now);
  if (!items) return null;
  const time = now.toISOString();
  return {
    id,
    items,
    tableNo: 1,
    status: "new",
    createdAt: time,
    updatedAt: time,
    note: trialNotes[note],
    currency: trialMenu.currency,
    subtotal: items.reduce((total, row) => total + Math.round(row.lineTotal * 100), 0) / 100,
  };
}
