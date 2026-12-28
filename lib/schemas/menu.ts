import { z } from "zod";
import { priceNumber } from "@/lib/menu-pricing";

const label = z.string().trim().min(1).max(255);
const image = z.string().max(2_000_000).optional();
const item = z.looseObject({
  id: label,
  name: label,
  soldOut: z.boolean().optional(),
  price: z.string().max(40).optional(),
  image,
  description: z.string().max(4000).optional(),
});
const group = z.looseObject({ id: label, name: label, image, items: z.array(item).min(1).max(500) });

export const menuSchema = z
  .looseObject({
    kind: z.literal("menu").optional(),
    restaurantName: label,
    currency: z.string().min(1).max(12),
    subtitle: z.string().max(1000).optional(),
    logo: image,
    coverImage: image,
    categories: z.array(group).min(1).max(120),
    presentation: z.literal("sheet").optional(),
    ordersEnabled: z.boolean().optional(),
    tableCount: z.number().int().min(1).max(999).optional(),
    discounts: z
      .array(
        z
          .looseObject({
            id: label,
            name: z.string(),
            type: z.enum(["amount", "percent"]),
            value: z.string(),
            scope: z.enum(["all", "category", "item"]),
            targetIds: z.array(label).optional(),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            active: z.boolean().optional(),
          })
          .refine((d) => {
            const n = priceNumber(d.value);
            const valid = (date?: string) =>
              !date ||
              (/^\d{4}-\d{2}-\d{2}$/.test(date) &&
                !Number.isNaN(Date.parse(date)) &&
                new Date(date).toISOString().slice(0, 10) === date);
            return (
              !!n &&
              (d.type !== "percent" || n <= 100) &&
              valid(d.startDate) &&
              valid(d.endDate) &&
              (!d.startDate || !d.endDate || d.endDate >= d.startDate)
            );
          }),
      )
      .max(500)
      .optional(),
  })
  .refine((menu) => {
    const items = menu.categories.flatMap((c) => c.items);
    return (
      new Set(menu.categories.map((c) => c.id)).size === menu.categories.length &&
      new Set(items.map((i) => i.id)).size === items.length &&
      (menu.ordersEnabled === false || items.every((i) => priceNumber(i.price) !== null))
    );
  }, "Kategori ve ürün kimlikleri benzersiz olmalı. Sipariş için geçerli bir fiyat girin.");
