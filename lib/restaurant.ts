import type { MenuData, MenuOrder } from "./menu";
export type Payment = "cash" | "card" | "transfer";
export type Shop = {
  id: string;
  title: string;
  short_slug: string;
  is_active: boolean;
  updated_at: string;
  dynamic_content: MenuData;
  links: string[];
  orderTopic?: string;
};
export type ScanDay = { day: string; scans: number };
export const payments = { cash: "Nakit", card: "Kart", transfer: "Havale" };
export const states = { new: "Yeni", preparing: "Hazırlanıyor", done: "Teslim edildi", cancelled: "İptal" };
export function money(value: number, currency = "₺") {
  return (
    value.toLocaleString("tr-TR", {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2,
    }) +
    " " +
    currency
  );
}
const fmt = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" });
export function day(value: string | Date) {
  return fmt.format(new Date(value));
}
export function range(days: number, now = new Date()) {
  const count = days === 7 || days === 30 ? days : 1;
  const end = Date.parse(day(now) + "T00:00:00+03:00") + 86400000;
  const start = end - count * 86400000;
  return {
    from: new Date(start).toISOString(),
    to: new Date(end).toISOString(),
    days: Array.from({ length: count }, (_, i) => day(new Date(start + i * 86400000))),
  };
}
export function report(
  orders: MenuOrder[],
  scans: ScanDay[],
  period: ReturnType<typeof range>,
  currency: string,
) {
  const days = period.days.map((d) => ({
    day: d,
    scans: Number(scans.find((s) => s.day === d)?.scans || 0),
    orders: 0,
  }));
  const products = new Map<string, { name: string; count: number }>();
  const tables = new Map<number, number>();
  let count = 0,
    cancelled = 0,
    amount = 0,
    paid = 0,
    other = 0;
  for (const o of orders) {
    const d = days.find((d) => d.day === day(o.createdAt));
    if (!d) continue;
    if (o.status === "cancelled") {
      cancelled++;
      continue;
    }
    count++;
    d.orders++;
    tables.set(o.tableNo, (tables.get(o.tableNo) || 0) + 1);
    if (
      o.currency === currency ||
      (["TL", "TRY", "₺"].includes(o.currency) && ["TL", "TRY", "₺"].includes(currency))
    ) {
      amount += Math.round(o.subtotal * 100);
      if (o.paidAt) paid += Math.round(o.subtotal * 100);
    } else other++;
    for (const item of o.items) {
      const current = products.get(item.id);
      products.set(item.id, { name: item.name, count: (current?.count || 0) + item.qty });
    }
  }
  return {
    days,
    scans: days.reduce((s, d) => s + d.scans, 0),
    peak: [...days].sort((a, b) => b.scans - a.scans)[0],
    count,
    cancelled,
    amount: amount / 100,
    paid: paid / 100,
    other,
    products: [...products.values()].sort((a, b) => b.count - a.count),
    tables: [...tables.entries()]
      .map(([n, count]) => ({ name: "Masa " + n, count }))
      .sort((a, b) => b.count - a.count),
  };
}
export type Report = ReturnType<typeof report>;
export function transition(order: MenuOrder, next: string, now: string): MenuOrder | null {
  if (order.paidAt || order.status === "cancelled") return null;
  if (next === "card" || next === "cash" || next === "transfer") {
    if (order.status !== "done") return null;
    return { ...order, paymentMethod: next, paidAt: now, updatedAt: now };
  }
  if (
    next === "cancelled" ||
    (next === "preparing" && order.status === "new") ||
    (next === "done" && order.status === "preparing")
  ) {
    return { ...order, status: next, updatedAt: now };
  }
  return null;
}
export type OrderRow = {
  id: string;
  table_no: number;
  items: MenuOrder["items"];
  note: string;
  subtotal: number;
  currency: string;
  status: MenuOrder["status"];
  created_at: string;
  updated_at: string;
  payment_method: Payment | null;
  paid_at: string | null;
};
export function toOrder(o: OrderRow): MenuOrder {
  return {
    id: o.id,
    tableNo: o.table_no,
    items: o.items,
    note: o.note,
    subtotal: Number(o.subtotal),
    currency: o.currency,
    status: o.status,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
    paymentMethod: o.payment_method,
    paidAt: o.paid_at,
  };
}
