import { expect, test } from "@playwright/test";

test("guest can preview six product photos, replace and remove one before signing in", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/qr-menu");
  await page.getByRole("button", { name: "Sadece gerekli" }).click();
  await page.getByRole("button", { name: /Tatlıcı örneğini kullan/ }).click();
  const photos=page.locator(".sheet-product img");
  await expect(photos).toHaveCount(6);
  await expect(page.getByLabel("İşletme adı")).toHaveValue("Dilim Pastanesi");
  await page.getByLabel("San Sebastian görseli").setInputFiles("public/patisserie/magnolia.webp");
  await expect(photos.first()).toHaveAttribute("src", /^data:image\/(webp|jpeg)/);
  await page.getByRole("button",{name:"Görseli kaldır"}).first().click();
  await expect(photos).toHaveCount(5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
