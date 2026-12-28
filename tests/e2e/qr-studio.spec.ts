import { expect, test } from "@playwright/test";
import sharp from "sharp";
import jsQR from "jsqr";

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1400, height: 900 },
]) {
  test(`QR exports decode and menu draft survives sign in redirect at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.getByRole("button", { name: "Sadece gerekli" }).click();
    await expect(page.getByRole("button", { name: "PNG indir" })).toBeDisabled();
    const address = page.getByLabel("Web adresi");
    await address.fill("ornek.com/menu?masa=14");
    const exportCode = async (format: "PNG" | "SVG", value: string) => {
      const pending = page.waitForEvent("download");
      await page.getByRole("button", { name: format + " indir" }).click();
      const download = await pending;
      expect(download.suggestedFilename()).toBe("qr-publish." + format.toLowerCase());
      const { data, info } = await sharp(await download.path())
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect(info.width).toBe(1024);
      expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(value);
    };
    await exportCode("PNG", "https://ornek.com/menu?masa=14");
    await page.getByRole("button", { name: "Noktalı" }).click();
    await page.getByRole("button", { name: "Mavi" }).click();
    await page.getByRole("button", { name: "Metin", exact: true }).click();
    await page.getByPlaceholder("Mesajını yaz").fill("Türkçe çığ köşesi 42");
    await exportCode("SVG", "Türkçe çığ köşesi 42");
    await page.getByRole("button", { name: "Wi-Fi" }).click();
    await page.getByLabel("Ağ adı").fill("Cafe");
    await page.getByLabel("WPA şifresi").fill("a;b");
    await exportCode("PNG", "WIFI:T:WPA;S:Cafe;P:a\\;b;;");
    await page.getByRole("navigation").getByText("QR menü").click();
    await page.getByLabel("İşletme adı").fill("Ada Mutfak");
    await page.getByLabel("Kategori 1").fill("Kahvaltı");
    await page.getByLabel("Ürün 1", { exact: true }).fill("Omlet");
    await page.getByLabel("Fiyat (₺)").fill("99,90");
    await expect(page.getByLabel("Menü taslağı")).toContainText("Omlet");
    await page.getByRole("button", { name: "Giriş yap ve devam et" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/dashboard/qrcodes/new?type=menu&draft=1");
    await page.goto("/qr-menu");
    await expect(page.getByLabel("İşletme adı")).toHaveValue("Ada Mutfak");
    await expect(page.getByLabel("Ürün 1", { exact: true })).toHaveValue("Omlet");
  });
}
