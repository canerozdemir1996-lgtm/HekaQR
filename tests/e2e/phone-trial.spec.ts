import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import jsQR from "jsqr";

async function consent(page: Page) {
  const btn = page.getByRole("button", { name: /Sadece [gG]erekli/ });
  if (await btn.isVisible()) await btn.click();
}
test("phone reads the visible QR and gets a receipt only from a separate Supabase panel", async ({
  browser,
  page,
  baseURL,
}) => {
  test.skip(process.env.E2E_REALTIME !== "1", "Requires an explicitly selected live Supabase Realtime test");
  await page.setViewportSize({ width: 1400, height: 910 });
  await page.goto("/demo/telefon");
  const qr = page.getByRole("img", { name: "Masa 1 QR kodu" });
  await expect(qr).toBeVisible({ timeout: 18000 });
  await consent(page);
  const data = await sharp(await qr.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const url = jsQR(new Uint8ClampedArray(data.data), data.info.width, data.info.height)?.data;
  expect(url?.startsWith(new URL("/demo/telefon?masa=1#", baseURL).href)).toBe(true);
  const customer = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const phone = await customer.newPage();
    await phone.goto(url!);
    await expect(phone.getByText(/Deneme · Gerçek sipariş/)).toBeVisible({ timeout: 17000 });
    await consent(phone);
    await expect(phone.locator(".sheet-product img")).toHaveCount(6);
    await expect
      .poll(() =>
        phone
          .locator(".sheet-product img")
          .evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).naturalWidth === 512).length),
      )
      .toBe(6);
    if (process.env.E2E_SHOTS) await phone.screenshot({ path: ".cache/trial-guest.png" });
    await phone.getByRole("button", { name: "San Sebastian sepete ekle" }).click();
    await phone.getByRole("button", { name: "Artır" }).click();
    await phone.getByLabel("Sipariş notu").selectOption("3");
    const start = Date.now();
    await phone.getByRole("button", { name: /Siparişi gönder · 480/ }).click();
    const ticket = page.locator(".ticket").filter({ hasText: "Mum ekler misiniz?" });
    await expect(ticket).toHaveCount(1, { timeout: 6500 });
    console.log("Panel visible in", Date.now() - start, "ms");
    await expect(phone.getByRole("status")).toContainText("panele ulaştı");
    await expect(ticket).toContainText("Masa 1");
    await expect(ticket).toContainText("480");
    if (process.env.E2E_SHOTS) await page.screenshot({ path: ".cache/trial-board.png" });
    await ticket.getByText("Hazırlamaya başla").click();
    await expect(phone.getByRole("status")).toContainText("Hazırlanıyor");
    await page.reload();
    await expect(qr).toBeVisible();
    await expect(ticket).toHaveCount(1);
    await ticket.getByText("Teslim edildi").click();
    await expect(phone.getByRole("status")).toContainText("Teslim edildi");
    page.once("dialog", (dialog) => dialog.accept());
    await ticket.getByText("Nakit").click();
    await expect(phone.getByRole("status")).toContainText("Hesap kapandı");
  } finally {
    await customer.close();
  }
});
