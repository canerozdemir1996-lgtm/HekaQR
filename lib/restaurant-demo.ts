// Local demonstration only. No customer or session data, no requests to production.
import { bakeryMenu } from "./bakery-menu";
import { type MenuOrder } from "./menu";
import { buildOrderItems } from "./menu-pricing";
import { type ScanDay, day, transition, type Shop } from "./restaurant";
const key = "qrpublish.demo.bakery.v2";
type State = { photos?: boolean; shop: Shop; orders: MenuOrder[]; scans: ScanDay[] };
export function saveDemo(data: State) {
  localStorage.setItem(key, JSON.stringify(data));
  window.dispatchEvent(new Event("bakery-demo"));
}
export function readDemo(): State {
  const saved = localStorage.getItem(key);
  if (saved) {
    const data: State = JSON.parse(saved);
    if (!data.photos) {
      const samples = bakeryMenu().categories.flatMap((c) => c.items);
      for (const item of data.shop.dynamic_content.categories.flatMap((c) => c.items)) {
        item.image ??= samples.find((s) => s.id === item.id && s.name === item.name)?.image;
      }
      data.photos = true;
      localStorage.setItem(key, JSON.stringify(data));
    }
    return data;
  }
  const menu = bakeryMenu();
  const orders: MenuOrder[] = [];
  const scans: ScanDay[] = [];
  for (let i = 0; i < 7; i++) {
    const when = new Date(Date.now() - 86400000 * i);
    scans.push({ day: day(when), scans: [38, 43, 55, 28, 69, 32, 18][i] });
    for (let n = 0; n < (i ? i + 3 : 6); n++) {
      const item = menu.categories[n % 2].items[(n + i) % 3];
      const items = buildOrderItems(menu, [{ itemId: item.id, qty: 1 + (n % 2) }], when)!;
      const createdAt = new Date(+when - n * 60000 * 3).toISOString();
      const closed = i > 0 || n >= 3;
      orders.push({
        id: crypto.randomUUID(),
        tableNo: 1 + ((n + 3 + i) % 8),
        items,
        note: !i && !n ? "Çikolata sosu ayrı olsun." : "",
        subtotal: items[0].lineTotal,
        currency: "₺",
        createdAt,
        updatedAt: createdAt,
        status: closed ? "done" : n === 0 ? "new" : n === 1 ? "preparing" : "done",
        paidAt: closed ? createdAt : null,
        paymentMethod: closed ? "cash" : null,
      });
    }
  }
  const state = {
    photos: true,
    shop: {
      id: "demo",
      short_slug: "dilim-demo",
      title: menu.restaurantName,
      is_active: true,
      updated_at: new Date().toISOString(),
      dynamic_content: menu,
      links: [],
    },
    orders,
    scans,
  };
  localStorage.setItem(key, JSON.stringify(state));
  return state;
}
export function demoShop() {
  const { shop } = readDemo();
  shop.links = Array.from(
    { length: shop.dynamic_content.tableCount || 1 },
    (_, i) => location.origin + "/demo/tatlici?masa=" + (i + 1),
  );
  return shop;
}
export function submitDemo(body: { tableNo: number; items: unknown[]; note: string; requestId: string }) {
  const data = readDemo(),
    menu = data.shop.dynamic_content;
  const existing = data.orders.find((o) => o.id === body.requestId);
  if (existing) return existing;
  const items = buildOrderItems(menu, body.items, new Date());
  if (!menu.ordersEnabled || body.tableNo < 1 || body.tableNo > (menu.tableCount || 0) || !items)
    throw Error("Sipariş alınamıyor. Menüyü yenileyin.");
  const createdAt = new Date().toISOString();
  const order: MenuOrder = {
    id: body.requestId,
    tableNo: body.tableNo,
    items,
    note: body.note,
    subtotal: items.reduce((total, i) => total + Math.round(i.lineTotal * 100), 0) / 100,
    currency: menu.currency,
    status: "new",
    createdAt,
    updatedAt: createdAt,
  };
  data.orders.unshift(order);
  saveDemo(data);
  return order;
}
export function changeDemo(order: MenuOrder, action: string) {
  const data = readDemo();
  const index = data.orders.findIndex((o) => o.id === order.id && o.updatedAt === order.updatedAt);
  const next = index < 0 ? null : transition(data.orders[index], action, new Date().toISOString());
  if (!next) throw Error("Sipariş güncellendi. Tekrar deneyin.");
  data.orders[index] = next;
  saveDemo(data);
}
