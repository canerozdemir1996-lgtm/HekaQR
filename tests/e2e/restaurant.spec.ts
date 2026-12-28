import { expect, test } from "@playwright/test";
import { day } from "../../lib/restaurant";

test("bakery simulation shows a table order immediately, follows preparation and records payment", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1420, height: 950 });
  await page.goto("/demo/tatlici");
  const consent = page.getByRole("button", { name: "Sadece gerekli" });
  if (await consent.isVisible()) await consent.click();
  await expect(page.getByRole("heading", { name: "Siparişler", exact: true })).toBeVisible();
  const guest = await context.newPage();
  await guest.setViewportSize({ width: 390, height: 844 });
  await guest.goto("/demo/tatlici?masa=1");
  await guest.getByRole("button", { name: "San Sebastian sepete ekle" }).click();
  await guest.getByLabel("Not ekle").fill("Mum ekler misiniz?");
  await guest.getByRole("button", { name: /Siparişi Gönder/ }).click();
  await expect(page.getByText("Mum ekler misiniz?")).toBeVisible({ timeout: 5000 });
  const row = page.locator(".ticket").filter({ hasText: "Mum ekler misiniz?" });
  await row.getByText("Hazırlamaya başla").click();
  await expect(guest.getByRole("dialog")).toContainText("Hazırlanıyor");
  await row.getByText("Teslim edildi").click();
  page.once("dialog", (d) => d.accept());
  await row.getByText("Nakit").click();
  await expect(row).toHaveCount(0);
  await page.getByText("Son kapananlar").click();
  await expect(page.getByText(/Masa 1 · .*Nakit/).first()).toBeVisible();
  await page.getByRole("button", { name: "Raporlar" }).click();
  await expect(page.getByText("En çok sipariş edilen ürünler")).toBeVisible();
  await page.getByText("Bugün", { exact: true }).click();
  await expect(page.locator(".day-list>div")).toHaveCount(2);
  await page.getByRole("button", { name: "Kampanyalar" }).click();
  await page.getByLabel("Adı", { exact: true }).fill("Pasta günü");
  await page.getByLabel("Değer").fill("25");
  await page.getByLabel("Bitiş").fill(day(new Date(Date.now() + 86400000)));
  await page.getByText("Kampanya ekle").click();
  await expect(page.getByText("Yayında", { exact: false })).toBeVisible();
  await guest.reload();
  await expect(guest.getByText(/Pasta günü/).first()).toBeVisible();
  await expect(guest.locator("#category-0").getByText(/180 ₺/).first()).toBeVisible();
  await page.getByRole("button", { name: "Masalar" }).click();
  await page.getByLabel("Masa sayısı").fill("12");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.locator(".table-card")).toHaveCount(12);
  await page.getByRole("button", { name: "Menü", exact: true }).click();
  await page.getByLabel("İşletme adı").fill("Gün Pastanesi");
  await page.getByLabel("Bugün tükendi").first().check();
  await page.getByText("Değişiklikleri kaydet").click();
  await expect(page.getByRole("heading", { name: "Siparişler", exact: true })).toBeVisible();
  await guest.reload();
  await expect(guest.getByText("Gün Pastanesi")).toBeVisible();
  await expect(guest.getByText("Bugün tükendi")).toBeVisible();
  await expect(guest.getByRole("button", { name: "San Sebastian sepete ekle" })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 820 });
  for (const name of ["Masalar", "Raporlar", "Kampanyalar", "Menü", "Abonelik", "Siparişler"]) {
    await page
      .getByRole("navigation", { name: "İşletme" })
      .getByRole("button", { name: new RegExp("^" + name) })
      .click();
    await expect(page.getByRole("heading", { name, exact: true }).first()).toBeVisible();
    expect(
      await page
        .locator(".cafe-side nav button")
        .evaluateAll((buttons) => buttons.every((button) => button.scrollWidth <= button.clientWidth + 1)),
    ).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  }
});
