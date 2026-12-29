import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { range, report, transition } from "../lib/restaurant";
import type { MenuOrder, MenuData } from "../lib/menu";
import { menuPrice, buildOrderItems } from "../lib/menu-pricing";
import { menuSchema } from "../lib/schemas/menu";
import { orderTopic, notifyOrderPanel } from "../lib/server/order-signal";
import { pastedItems, quickNotes } from "../lib/menu-entry";
import { tableCode, verifiedTable } from "../lib/server/table-code";

const owner = "b6000000-1234-4144-b123-000000000002";
const shop = "b6000000-1234-4144-b123-000000000001";
const now = "2026-12-26T21:05:00.000Z";
test("menu paste accepts spreadsheet rows and Turkish prices and explains bad lines", () => {
  const input = "San Sebastian\t240\r\nLimonata 85,50\nKutu – 1.250,90 TL\nÇay;40";
  const result = pastedItems(input, [], 10, "₺");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.rows.map(row => row.price), ["240", "85,5", "1250,9", "40"]);
  assert.equal(result.rows[2].name, "Kutu");
  const bad = pastedItems("Pasta -90\nAyran\nÇAY 50\nKek 55\nKek 60\nSüt 40", ["Çay"], 1, "₺");
  assert.equal(bad.errors.length, 5);
  assert.deepEqual(bad.rows, [{ name: "Kek", price: "55" }]);
  assert.equal(pastedItems("Fıstık 20 TL", [], 1, "€").errors.length, 1);
});
test("quick order notes match the selected items and language", () => {
  assert.ok(quickNotes(["Türk kahvesi"], "tr").includes("Şekersiz"));
  assert.ok(quickNotes(["San Sebastian"], "tr").includes("Mum ekleyin"));
  assert.ok(quickNotes(["Limonata"], "en").includes("No ice"));
  assert.ok(!quickNotes(["Çay"], "tr").includes("Mum ekleyin"));
});
const order: MenuOrder = {
  id: owner,
  tableNo: 2,
  items: [{ id: "cake", categoryId: "c", qty: 2, name: "Kek", lineTotal: 200 }],
  subtotal: 200,
  currency: "₺",
  status: "new",
  createdAt: now,
};
test("signed table links bind shop, table and configured range", () => {
  const secret = process.env.MENU_TABLE_SECRET;
  process.env.MENU_TABLE_SECRET = "local-unittest-only";
  try {
    const code = tableCode(shop, 2);
    assert.equal(verifiedTable(shop, 2, 10, code), 2);
    assert.equal(verifiedTable(shop, 3, 10, code), 0);
    assert.equal(verifiedTable(owner, 2, 10, code), 0);
    assert.equal(verifiedTable(shop, 2, 1, code), 0);
    assert.equal(verifiedTable(shop, 2, 2, ""), 0);
  } finally {
    if (secret === undefined) delete process.env.MENU_TABLE_SECRET;
    else process.env.MENU_TABLE_SECRET = secret;
  }
});
test("service state changes, paid tickets are final, report dates are Istanbul-local", () => {
  assert.equal(transition(order, "cash", now), null);
  const ready = transition(transition(order, "preparing", now)!, "done", now)!;
  const paid = transition(ready, "card", now)!;
  assert.equal(transition(paid, "transfer", now), null);
  assert.equal(transition(paid, "cancelled", now), null);
  const period = range(7, new Date(now));
  assert.equal(period.days.at(-1), "2026-12-27");
  const r = report(
    [
      paid,
      order,
      { ...order, status: "cancelled" },
      { ...order, currency: "€" },
      { ...order, createdAt: "2020-10-12" },
    ],
    [
      { day: "2026-12-27", scans: 8 },
      { day: "2026-12-26", scans: 10 },
    ],
    period,
    "₺",
  );
  assert.deepEqual(
    [
      r.scans,
      r.peak.day,
      r.count,
      r.cancelled,
      r.amount,
      r.paid,
      r.other,
      r.tables[0].count,
      r.products[0].count,
    ],
    [18, "2026-12-26", 3, 1, 400, 200, 1, 3, 6],
  );
});
test("a campaign price is enforced by the server and sold out products cannot be ordered", () => {
  const menu: MenuData = {
    restaurantName: "Dilim",
    theme: "classic",
    currency: "₺",
    categories: [{ id: "c", name: "Tatlılar", items: [{ id: "cake", name: "Kek", price: "100" }] }],
    discounts: [
      {
        id: "d",
        scope: "item",
        type: "percent",
        targetIds: ["cake"],
        name: "İndirim",
        value: "15",
        startDate: "2026-12-27",
        endDate: "2026-12-27",
      },
    ],
  };
  assert.ok(menuSchema.safeParse(menu).success);
  const group = menu.categories[0],
    item = group.items[0];
  assert.equal(menuPrice(menu, group, item, new Date(now)).price, 85);
  const rows = [{ itemId: "cake", unitPrice: 85, qty: 2 }];
  assert.equal(buildOrderItems(menu, rows, new Date(now))?.[0].lineTotal, 170);
  item.soldOut = true;
  assert.equal(buildOrderItems(menu, rows, new Date(now)), null);
  menu.discounts![0].value = "140";
  assert.equal(menuSchema.safeParse(menu).success, false);
});
test("PostgreSQL migration, two tables, duplicate retries, stale menu, private orders and one-time transfer review", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create table qr_codes(id uuid primary key,user_id uuid,qr_type text,is_active boolean,deleted_at timestamptz,expires_at timestamptz,updated_at timestamptz,dynamic_content jsonb);
 create table scan_logs(qr_id uuid,scanned_at timestamptz);
 create table user_settings(user_id uuid primary key,current_plan text,subscription_status text,billing_cycle text,updated_at timestamptz,plan_expires_at timestamptz);
 create table subscriptions(user_id uuid,status text);
 create function refresh_qr_read_only_for_user(uuid) returns void language sql as $$select null::void$$;
 insert into qr_codes values ('${shop}','${owner}','menu',true,null,null,'${now}','{"ordersEnabled":true,"orders":[${JSON.stringify(order)}]}');
 insert into scan_logs values ('${shop}','${now}');
 `);
    for (const f of ["20261226100000_restaurant", "20261226103000_manual_transfers"]) {
      const migration = await readFile("supabase/migrations/" + f + ".sql", "utf8");
      await db.exec(migration);
      await db.exec(migration);
    }
    const run = async (sql: string) =>
      (await db.query<{ v: unknown }>("select (" + "select " + sql + ") as v")).rows[0]?.v;
    assert.equal(await run("count(*)::int from menu_orders"), 1);
    assert.equal(await run("has_table_privilege('anon','menu_orders','select')"), false);
    assert.equal(await run("has_table_privilege('authenticated','plan_transfers','update')"), false);
    const place = (table: number, id: string) =>
      run(
        `place_menu_order('${shop}','${owner}','${now}','${id}',${table},'[{"name":"Kek"}]','',10,'₺')->>'duplicate'`,
      );
    const rid = crypto.randomUUID();
    assert.equal(await place(3, rid), "false");
    assert.equal(await place(3, rid), "true");
    assert.equal(await place(4, crypto.randomUUID()), "false");
    assert.equal(await run("count(*)::int from menu_orders"), 3);
    await db.exec("update qr_codes set updated_at=now()");
    assert.equal(await place(2, crypto.randomUUID()), null);
    assert.equal(
      await run(`day from menu_scan_days('${shop}','${owner}','2026-12-26','2026-12-28')`),
      "2026-12-27",
    );
    await db.exec(
      `insert into plan_transfers(id,user_id,reference,amount,status) values ('${rid}','${owner}','TEST',399,'reported')`,
    );
    const review = (id: string) => run(`review_plan_transfer('${rid}','${id}',true)`);
    assert.equal(await review(owner), false);
    assert.equal(await review(shop), true);
    assert.equal(await review(shop), false);
    assert.equal(await run("current_plan from user_settings"), "starter");
  } finally {
    await db.close();
  }
});

test("order notifications only invalidate one panel without carrying order or customer data", async () => {
  const prev = { ...process.env };
  const original = global.fetch;
  try {
    process.env.MENU_TABLE_SECRET = "local-unittest-only";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://pilot.invalid";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-test-key";
    const topic = orderTopic(owner, shop);
    assert.notEqual(topic, orderTopic(shop, shop));
    assert.notEqual(topic, orderTopic(owner, owner));
    assert.equal(topic.includes(shop), false);
    assert.equal(topic.includes(owner), false);
    let request: Request | undefined;
    global.fetch = async (input, init) => {
      request = new Request(input, init);
      return new Response(null, { status: 202 });
    };
    await notifyOrderPanel(owner, shop);
    assert.ok(request);
    assert.equal(request.url, "https://pilot.invalid/realtime/v1/api/broadcast");
    assert.equal(request.headers.get("apikey"), "public-test-key");
    assert.deepEqual(await request.json(), {
      messages: [{ topic, event: "refresh", payload: {}, private: false }],
    });
  } finally {
    global.fetch = original;
    for (const name of ["MENU_TABLE_SECRET", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
      if (prev[name] === undefined) delete process.env[name];
      else process.env[name] = prev[name];
    }
  }
});
