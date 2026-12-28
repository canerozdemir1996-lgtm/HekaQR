// Offline HTTP contract check. Runs in its own process, never connects to a Supabase project.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");
const { readFileSync } = require("node:fs");
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://pilot.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "fake-server",
  MENU_TABLE_SECRET: "test-only",
});
let notifications = 0;
const server = require("next/server");
server.after = () => {
  notifications++;
};
const { NextRequest } = server;
const { tableCode } = require("../lib/server/table-code.ts");

const user = randomUUID(),
  id = randomUUID(),
  version = new Date().toISOString();
const menu = {
  kind: "menu",
  ordersEnabled: true,
  tableCount: 10,
  currency: "₺",
  restaurantName: "Pilot",
  categories: [{ id: "g", name: "Tatlı", items: [{ id: "p", name: "Kek", price: "100" }] }],
  discounts: [{ value: "10", type: "percent", scope: "all" }],
};
const qr = {
  id,
  user_id: user,
  qr_type: "menu",
  is_active: true,
  short_slug: "pilot",
  updated_at: version,
  dynamic_content: menu,
};
const root = "http://localhost/api/v1/menu-orders";
const db = new PGlite();
const good = {
  tableNo: 3,
  seat: tableCode(id, 3),
  slug: "pilot",
  items: [{ itemId: "p", unitPrice: 90, qty: 2 }],
  requestId: randomUUID(),
  note: "Kremasız",
};
const send = (payload) =>
  POST(
    new NextRequest(root, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "content-type": "application/json" },
    }),
  );
let uid = user;
const auth = {};
const sessionModule = require.resolve("../lib/supabase-server.ts");
require.cache[sessionModule] = { exports: auth, loaded: true };
auth.createSupabaseServerClient = async () => ({
  auth: { getUser: async () => ({ data: { user: { id: uid, app_metadata: {} } } }) },
});
const { GET, POST, PATCH } = require("../app/api/v1/menu-orders/route.ts");
const change = async (o, action) =>
  PATCH(
    new NextRequest(root, {
      method: "PATCH",
      body: JSON.stringify({ orderId: o.id, version: o.updatedAt, action }),
    }),
  );
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url || input.href);
  assert.equal(url.hostname, "pilot.invalid");
  const param = (k) => url.searchParams.get(k)?.replace(/^eq\./, "");
  const body = init.body && JSON.parse(init.body);
  const table = url.pathname.split("/").at(-1);
  if (table === "qr_codes") {
    assert.equal(param("short_slug"), "pilot");
    return Response.json([qr]);
  }
  if (table === "place_menu_order") {
    assert.equal(body.p_owner, user);
    assert.equal(body.p_qr, id);
    assert.equal(body.p_total, 180);
    const r = await db.query("select place_menu_order($1,$2,$3,$4,$5,$6,$7,$8,$9) as result", [
      id,
      user,
      version,
      body.p_request,
      body.p_table,
      JSON.stringify(body.p_items),
      body.p_note,
      body.p_total,
      "₺",
    ]);
    return Response.json(r.rows[0].result);
  }
  if (table === "menu_orders") {
    if (init.method === "PATCH") {
      assert.equal(param("paid_at"), "is.null");
      return Response.json(
        (
          await db.query(
            "update menu_orders set status=$1,paid_at=$2,payment_method=$3,updated_at=$4 where id=$5 and user_id=$6 and updated_at=$7 and status=$8 and paid_at is null returning id",
            [
              body.status,
              body.paid_at,
              body.payment_method,
              body.updated_at,
              param("id"),
              param("user_id"),
              param("updated_at"),
              param("status"),
            ],
          )
        ).rows,
      );
    }
    if (param("qr_id")) {
      const ids = param("id").slice(4, -1).split(",");
      return Response.json(
        (
          await db.query("select to_jsonb(m) as record from menu_orders m where qr_id=$1 and table_no=$2", [
            param("qr_id"),
            param("table_no"),
          ])
        ).rows
          .map((o) => o.record)
          .filter((o) => ids.includes(o.id)),
      );
    }
    return Response.json(
      (
        await db.query("select to_jsonb(m) as record from menu_orders m where id=$1 and user_id=$2", [
          param("id"),
          param("user_id"),
        ])
      ).rows.map((o) => o.record),
    );
  }
  throw Error("Unexpected fixture request " + table);
};
(async () => {
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role;create table qr_codes(id uuid primary key,user_id uuid,qr_type text,is_active boolean,deleted_at timestamptz,expires_at timestamptz,updated_at timestamptz,dynamic_content jsonb);create table scan_logs(qr_id uuid,scanned_at timestamptz);",
    );
    await db.query("insert into qr_codes values($1,$2,'menu',true,null,null,$3,$4)", [
      id,
      user,
      version,
      JSON.stringify(menu),
    ]);
    await db.exec(readFileSync("supabase/migrations/20261226100000_restaurant.sql", "utf8"));
    assert.equal((await send({ ...good, tableNo: 5 })).status, 403);
    assert.equal((await send({ ...good, items: [{ ...good.items[0], unitPrice: 100 }] })).status, 409);
    const res = await send(good);
    assert.equal(res.status, 201);
    const { order } = await res.json();
    assert.equal(order.subtotal, 180);
    assert.equal((await (await send(good)).json()).order.id, order.id);
    assert.equal(notifications, 1);
    const check = async () =>
      (
        await (
          await GET(
            new NextRequest(root + "?slug=pilot&tableNo=3&seat=" + good.seat + "&orderIds=" + order.id),
          )
        ).json()
      ).orders[0];
    assert.equal((await check()).status, "new");
    uid = randomUUID();
    assert.equal((await change(order, "preparing")).status, 404);
    uid = user;
    assert.equal((await change(order, "preparing")).status, 200);
    assert.equal((await change(order, "preparing")).status, 409);
    assert.equal((await change(await check(), "done")).status, 200);
    assert.equal((await change(await check(), "cash")).status, 200);
    assert.equal((await check()).paymentMethod, "cash");
    console.log(
      "OK: signed table, locked prices, retry, owner scope, guest tracking and cash settlement through Next handlers + local SQL",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e.message, e.stack?.split("\n").slice(-3));
  process.exitCode = 1;
});
