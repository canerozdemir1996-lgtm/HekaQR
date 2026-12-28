import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MenuSheet from "../components/MenuSheet";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type { MenuData } from "../lib/menu";
import { buildOrderItems, menuForGuest, priceNumber } from "../lib/menu-pricing";
import { menuSchema } from "../lib/schemas/menu";
import { buildFallbackHtml } from "../lib/services/menuSnapshotService";
import { createCode, webAddress, wifiCode } from "../lib/instant-code";
import { isLemonCheckoutConfigured } from "../lib/billing/lemon-squeezy";
import { findCheckoutPlanKeyByVariantId } from "../lib/billing/plans";

import { createQrCodeSchema, isProductIntegration } from "../lib/schemas/validationSchemas";

test("legacy product integrations keep the product metadata without reopening unrelated QR types", () => {
  const row = { title:"Lamba", short_slug:"sku-123", target_url:"https://example.com/sku-123", qr_type:"product", dynamic_content:{ kind:"product", sku:"123" } };
  const parsed = createQrCodeSchema.parse(row);
  assert.equal(isProductIntegration(parsed,true), true);
  assert.deepEqual(parsed.dynamic_content, row.dynamic_content);
  assert.equal(isProductIntegration(parsed,false), false);
  assert.equal(isProductIntegration({...parsed, dynamic_content:{kind:"menu"}},true), false);
  assert.equal(isProductIntegration({...parsed, qr_type:"gs1", dynamic_content:{kind:"gs1"}},true), true);
  assert.equal(isProductIntegration({...parsed, qr_type:"url"},true), true);
  assert.equal(isProductIntegration({...parsed, qr_type:"coupon"},true), false);
});

const menu: MenuData = {
  kind: "menu",
  restaurantName: "Cafe",
  currency: "₺",
  theme: "classic",
  ordersEnabled: true,
  categories: [{ id: "food", name: "Yemekler", items: [{ id: "1", name: "Omlet", price: "1.250,50" }] }],
  discounts: [{ id: "d", name: "Özel", scope: "all", type: "percent", value: "10", endDate: "2026-11-02" }],
  orders: [
    {
      id: "private",
      note: "özel bilgi",
      items: [],
      tableNo: 8,
      status: "new",
      currency: "TL",
      subtotal: 10,
      createdAt: "",
    },
  ],
};
const now = new Date("2026-11-02T12:00:00Z");

test("published menu and editor show the same discounted price without private orders", () => {
  for (const preview of [true, false]) {
    const html = renderToStaticMarkup(createElement(MenuSheet, { menu, now, preview }));
    assert.match(html, /1\.125,45 ₺/);
    assert.ok(html.includes("MENÜ TASLAĞI") === preview);
    assert.doesNotMatch(html, /özel bilgi|private/);
  }
});

test("guest prices match orders without sending other tables' notes or IDs", () => {
  const guest = menuForGuest(menu, now);
  assert.equal(guest.categories[0].items[0].price, "1125.45");
  assert.ok(!("orders" in guest));
  assert.ok(!JSON.stringify(guest).includes("private"));
  assert.equal(
    buildOrderItems(menu, [{ itemId: "1", qty: 2, unitPrice: 1125.45 }], now)?.[0].lineTotal,
    2250.9,
  );
  assert.equal(menuForGuest(menu, new Date("2026-11-02T21:01:00Z")).categories[0].items[0].price, "1250.5");
  assert.equal(priceNumber("12,35 TL"), 12.35);
  assert.equal(priceNumber("-14"), null);
});

test("reject incomplete menus, duplicate items, changed prices, missing products and invalid quantities", () => {
  assert.equal(menuSchema.safeParse(menu).success, true);
  assert.equal(menuSchema.safeParse({ ...menu, categories: [{}] }).success, false);
  assert.equal(
    menuSchema.safeParse({ ...menu, categories: [...menu.categories, ...menu.categories] }).success,
    false,
  );
  const one = { itemId: "1", qty: 1 };
  for (const rows of [
    [one, one],
    [{ ...one, unitPrice: 0 }],
    [{ ...one, itemId: "missing" }],
    ...[NaN, 0, -1, 1.5, 100, "2"].map((qty) => [{ ...one, qty }]),
  ]) {
    assert.equal(buildOrderItems(menu, rows, now), null);
  }
});

test("static QR inputs preserve content and never silently truncate oversized text", () => {
  assert.equal(webAddress(" ornek.com/menu "), "https://ornek.com/menu");
  assert.equal(webAddress("https://"), "");
  assert.equal(webAddress("file:///test"), "");
  assert.equal(wifiCode("Cafe;A", "a:b"), "WIFI:T:WPA;S:Cafe\\;A;P:a\\:b;;");
  assert.ok(createCode("Merhaba", "#112233", true)?.startsWith("data:image/svg+xml"));
  assert.equal(createCode("ğ".repeat(1001), "#112233", false), null);
});

test("fallback HTML displays user-provided markup as text", () => {
  const html = buildFallbackHtml("demo", {
    restaurantName: "Ada <B>",
    categories: [{ name: "A&B", items: [{ name: "<C>", price: "<D>", description: "<E>" }] }],
  });
  assert.ok(html.includes("Ada &lt;B&gt;"));
  assert.ok(html.includes("A&amp;B"));
  assert.doesNotMatch(html, /<[CDE]>/);
});

test("snapshot migration protects both old tables and new installations", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls; create table qr_codes(id uuid primary key);",
    );
    const sql = await readFile("supabase/migrations/20261226090000_private_menu_snapshots.sql", "utf8");
    await db.exec(sql);
    await db.exec(`
      grant select on menu_snapshots to anon, authenticated;
      create policy menu_snapshots_public_read on menu_snapshots for select using (true);
      with qr as (insert into qr_codes values (gen_random_uuid()) returning id)
      insert into menu_snapshots(qr_id,slug,menu_json) select id, 'demo', '{"orders":[1],"restaurantName":"Cafe"}' from qr;
    `);
    const check = await readFile("scripts/check-core-schema.sql", "utf8");
    const before = await db.query<{ object_name: string }>(check);
    assert.ok(before.rows.some((r) => r.object_name === "anon.menu_snapshots"));
    assert.ok(before.rows.some((r) => r.object_name === "qr_codes.short_slug"));
    await db.exec(sql);
    const after = await db.query<{ object_name: string }>(check);
    assert.ok(!after.rows.some((r) => r.object_name.includes("menu_snapshots")));
    const checked = await db.query(`select menu_json,
      has_table_privilege('anon','menu_snapshots','select') as anon_read,
      has_table_privilege('authenticated','menu_snapshots','select') as user_read,
      has_table_privilege('service_role','menu_snapshots','select') as server_read from menu_snapshots`);
    assert.deepEqual(checked.rows, [
      { menu_json: { restaurantName: "Cafe" }, anon_read: false, user_read: false, server_read: true },
    ]);
  } finally {
    await db.close();
  }
});

test("checkout requires complete settings, distinct variants and no test mode in production", () => {
  const env = {
    LEMONSQUEEZY_API_KEY: "test",
    LEMONSQUEEZY_STORE_ID: "10",
    LEMONSQUEEZY_WEBHOOK_SECRET: "secret",
    NEXT_PUBLIC_APP_URL: "https://example.com",
    NODE_ENV: "production",
    LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID: "12",
  } as NodeJS.ProcessEnv;
  assert.equal(isLemonCheckoutConfigured("pro_monthly", env), Date.now() < Date.UTC(2027, 2, 31));
  assert.equal(isLemonCheckoutConfigured("pro_monthly", { ...env, LEMONSQUEEZY_WEBHOOK_SECRET: "" }), false);
  assert.equal(isLemonCheckoutConfigured("pro_monthly", { ...env, LEMONSQUEEZY_TEST_MODE: "true" }), false);
  assert.equal(
    findCheckoutPlanKeyByVariantId("12", { ...env, LEMONSQUEEZY_STARTER_MONTHLY_VARIANT_ID: "12" }),
    null,
  );
});
