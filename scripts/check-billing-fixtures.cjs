// Local provider and database fixtures only. Run with node --require tsx/cjs scripts/check-billing-fixtures.cjs
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
Object.assign(process.env, {
  NODE_ENV: "test",
  NEXT_PUBLIC_SUPABASE_URL: "https://db.example.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "fake",
  LEMONSQUEEZY_API_KEY: "fake",
  LEMONSQUEEZY_STORE_ID: "10",
  LEMONSQUEEZY_STARTER_MONTHLY_VARIANT_ID: "101",
  LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID: "202",
  LEMONSQUEEZY_WEBHOOK_SECRET: "test-signing",
  LEMONSQUEEZY_TEST_MODE: "true",
  NEXT_PUBLIC_APP_URL: "https://example.com",
});
const { NextRequest } = require("next/server");
const { createLemonCheckout } = require("../lib/billing/lemon-squeezy.ts");
const { POST } = require("../app/api/webhooks/lemon-squeezy/route.ts");
let settings,
  calls = 0,
  updates = 0,
  event = null,
  sub = null;
const json = (x, s = 200) => Response.json(x, { status: s });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url || input.href);
  const body = init.body && JSON.parse(init.body);
  const method = init.method;
  if (url.hostname === "api.lemonsqueezy.com") {
    assert.equal(url.pathname, "/v1/checkouts");
    assert.equal(method, "POST");
    assert.equal(body.data.relationships.variant.data.id, "101");
    assert.equal(body.data.attributes.test_mode, true);
    assert.deepEqual(body.data.attributes.product_options.enabled_variants, [101]);
    return json({ data: { id: "checkout", attributes: { url: "https://example.invalid/fake-checkout" } } });
  }
  calls++;
  assert.equal(url.hostname, "db.example.invalid");
  const table = url.pathname.split("/").at(-1);
  if (table === "billing_webhook_events") {
    if (method === "POST") {
      if (event?.payload_hash === body.payload_hash)
        return json({ code: "23505", message: "duplicate" }, 409);
      event = { id: "e1", ...body };
      return json({ id: "e1" }, 201);
    }
    if (method === "PATCH") {
      Object.assign(event, body);
      return new Response(null, { status: 204 });
    }
    if (method === "GET") return json([event]);
  }
  if (table === "subscriptions" && method === "GET") return json(sub ? [sub] : []);
  if (table === "subscriptions" && method === "POST") {
    sub = body;
    return new Response(null, { status: 204 });
  }
  if (table === "user_settings" && method === "POST") {
    settings = body;
    updates++;
    return new Response(null, { status: 204 });
  }
  if (table === "refresh_qr_read_only_for_user" || table === "enterprise_quotes")
    return new Response(null, { status: 204 });
  throw Error("Unexpected call " + method + " " + table);
};
const payload = {
  meta: {
    event_name: "subscription_created",
    custom_data: { user_id: "test-user", plan_key: "pro_yearly" },
    test_mode: true,
  },
  data: {
    id: "777",
    type: "subscriptions",
    attributes: {
      store_id: 10,
      variant_id: 101,
      test_mode: true,
      status: "active",
      updated_at: "2026-12-20T11:11:00Z",
    },
  },
};
const send = async (p, header = p.meta.event_name) => {
  const body = JSON.stringify(p);
  const signature = crypto.createHmac("sha256", "test-signing").update(body).digest("hex");
  return POST(
    new NextRequest("http://127.0.0.1/api/webhooks/lemon-squeezy", {
      method: "POST",
      body,
      headers: { "x-signature": signature, "x-event-name": header },
    }),
  );
};
(async () => {
  if (Date.now() < Date.UTC(2027, 2, 31)) {
    const { url } = await createLemonCheckout({
      planKey: "starter_monthly",
      email: "fake@example.invalid",
      userId: "test-user",
      locale: "tr",
    });
    assert.equal(url, "https://example.invalid/fake-checkout");
  }
  assert.equal((await send(payload, "subscription_expired")).status, 400);
  for (const attrs of [{ store_id: 12 }, { test_mode: false }]) {
    const wrong = structuredClone(payload);
    Object.assign(wrong.data.attributes, attrs);
    assert.equal((await send(wrong)).status, 400);
  }
  assert.equal(calls, 0);
  assert.equal((await send(payload)).status, 200);
  assert.equal(settings.current_plan, "starter");
  assert.equal(settings.subscription_status, "active");
  assert.equal((await (await send(payload)).json()).duplicate, true);
  assert.equal(updates, 1);
  event.processed_at = null;
  assert.equal((await send(payload)).status, 503);
  payload.meta.event_name = "subscription_expired";
  payload.data.attributes.updated_at = "2026-12-18T00:00:00Z";
  assert.equal((await send(payload)).status, 200);
  assert.equal(updates, 1);
  payload.data.attributes.updated_at = "2026-12-25T00:00:00Z";
  assert.equal((await send(payload)).status, 200);
  assert.equal(settings.subscription_status, "expired");
  assert.equal(updates, 2);
  console.log(
    "Mock checkout + signed events OK. Correct variant, store, mode, duplicate, unprocessed retry, stale event, expiry.",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
