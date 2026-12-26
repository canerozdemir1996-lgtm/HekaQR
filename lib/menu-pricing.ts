import type { MenuData, MenuCategory, MenuItem, MenuOrderItem } from "./menu";

// Accept decimal commas and grouped Turkish prices without mistaking invalid text for a free item.
export function priceNumber(raw?: string) {
  const text = String(raw ?? "")
    .trim()
    .replace(/^(?:₺|TL)\s*|\s*(?:₺|TL)$/gi, "");
  const value = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text) ? text.replace(/\./g, "") : text;
  if (!/^\d{1,8}(?:[.,]\d{1,2})?$/.test(value)) return null;
  return Number(value.replace(",", "."));
}

export function menuPrice(menu: MenuData, category: MenuCategory, item: MenuItem, now: Date) {
  const base = priceNumber(item.price);
  if (base === null) return { price: null, discount: null };
  const day = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const discount = menu.discounts?.find((d) => {
    if (d.active === false || (d.startDate && day < d.startDate) || (d.endDate && day > d.endDate))
      return false;
    if ((priceNumber(d.value) ?? 0) <= 0) return false;
    return d.scope === "all" || d.targetIds?.includes(d.scope === "category" ? category.id : item.id);
  });
  if (!discount) return { price: base, discount: null };
  const value = priceNumber(discount.value)!;
  const cents = Math.round(base * 100);
  const amount =
    discount.type === "percent" ? Math.round((cents * (100 - value)) / 100) : cents - Math.round(value * 100);
  return { price: Math.max(0, amount) / 100, discount };
}

// Public clients only need the displayed prices. Never serialize private order history.
export function menuForGuest(menu: MenuData, now: Date): MenuData {
  return {
    restaurantName: menu.restaurantName,
    currency: menu.currency,
    theme: menu.theme,
    tableCount: menu.tableCount,
    ordersEnabled: menu.ordersEnabled,
    categories: menu.categories.map((category) => ({
      id: category.id,
      name: category.name,
      items: category.items.map((item) => {
        const { price } = menuPrice(menu, category, item, now);
        return { id: item.id, name: item.name, soldOut: item.soldOut, price: price === null ? undefined : String(price) };
      }),
    })),
  };
}

export function buildOrderItems(menu: MenuData, rows: unknown[], now: Date): MenuOrderItem[] | null {
  if (!rows.length || rows.length > 50) return null;
  const seen = new Set<string>();
  const result: MenuOrderItem[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") return null;
    const { itemId, qty, unitPrice } = row as Record<string, unknown>;
    if (
      typeof itemId !== "string" ||
      seen.has(itemId) ||
      typeof qty !== "number" ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > 99
    )
      return null;
    seen.add(itemId);
    const category = menu.categories.find((c) => c.items.some((i) => i.id === itemId));
    const item = category?.items.find((i) => i.id === itemId);
    if (!category || !item?.name.trim() || item.soldOut) return null;
    const { price } = menuPrice(menu, category, item, now);
    if (price === null || (unitPrice !== undefined && price !== unitPrice)) return null;
    result.push({
      id: itemId,
      categoryId: category.id,
      name: item.name,
      qty,
      price: String(price),
      lineTotal: (Math.round(price * 100) * qty) / 100,
    });
  }
  return result;
}
