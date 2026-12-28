import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { receiveTrial, trialMenu } from "../lib/phone-trial";
import { menuPhoto } from "../lib/menu-photo";
test("demo only uses sample products, prices and preset notes", () => {
  const msg = { id: randomUUID(), items: [{ itemId: "b", qty: 2 }], note: 1, tableNo: 9, subtotal: 5 };
  assert.equal(receiveTrial(msg)?.subtotal, 480);
  assert.equal(receiveTrial(msg)?.tableNo, 1);
  for (const bad of [
    { note: "anonymous" },
    { note: 7 },
    { id: "test" },
    { items: [{ itemId: "a", qty: -1 }] },
    { items: [{ itemId: "x", qty: 2 }] },
  ])
    assert.equal(receiveTrial({ ...msg, ...bad }), null);
});
test("all six products have local WebP photos, unsafe URLs are not displayed", () => {
  const photos = trialMenu.categories.flatMap((c) => c.items.map((i) => menuPhoto(i.image)));
  assert.equal(new Set(photos).size, 6);
  for (const src of photos) assert.match(src!, /^\/patisserie\/[a-z-]+\.webp$/);
  for (const unsafe of [
    "/api/never",
    "//example.com",
    "data:image/svg+xml,",
    "javascript:alert(1)",
    "data:text/html;a",
    "https://user:pass@example.com/",
  ])
    assert.equal(menuPhoto(unsafe), undefined);
});
