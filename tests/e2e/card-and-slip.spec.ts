import {expect, test} from "@playwright/test";
import sharp from "sharp";
import jsQR from "jsqr";

for (const width of [375, 1366]) {
  test("Contact QR exports and plan details at " + width, async ({page}) => {
    await page.setViewportSize({width, height:900});
    await page.goto("/");
    await page.getByRole("button",{name:"Sadece gerekli"}).click();
    if (process.env.E2E_SHOTS) await page.screenshot({path:".cache/home-"+width+".png", fullPage:true});
    await page.getByRole("navigation").getByText("Kartvizit").click();
    await page.getByLabel("Ad",{exact:true}).fill("Gül");
    await page.getByLabel("Soyad",{exact:true}).fill("Şen");
    await page.getByLabel("Telefon",{exact:true}).fill("+90 555 000 00 00");
    await page.getByLabel("Şirket",{exact:true}).fill("Kahve, Tatlı");
    await page.getByRole("button",{name:"Tarçın"}).click();
    await page.getByLabel("Fotoğraf ekle").setInputFiles("public/patisserie/magnolia.webp");
    await expect(page.locator(".studio-preview img").first()).toHaveAttribute("src",/^data:image/);
    await expect(page.locator(".studio-preview")).toContainText("Gül Şen");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    if (process.env.E2E_SHOTS) await page.screenshot({path:".cache/card-"+width+".png", fullPage:true});
    const pending = page.waitForEvent("download");
    await page.getByRole("button",{name:"Rehber QR indir"}).click();
    const code = await pending;
    const {data,info} = await sharp(await code.path()).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const result = jsQR(new Uint8ClampedArray(data),info.width,info.height)?.data;
    expect(result).toContain("FN:Gül Şen");
    expect(result).toContain("Kahve\\, Tatlı");
    expect(result).toContain("TEL;TYPE=CELL:+90 555 000 00 00");
    expect(result).not.toContain("image/");
    await page.getByRole("button",{name:"Hesabımla devam et"}).click();
    await expect(page).toHaveURL(/login.*vcard-builder/);
    expect(page.url()).not.toContain("555");
    await page.goto("/pricing");
    await expect(page.getByRole("table")).toContainText("Klasör");
    await page.getByRole("button",{name:"Yıllık"}).click();
    await expect(page.locator(".pub-plans")).toContainText("3.588");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    if (process.env.E2E_SHOTS) await page.screenshot({path:".cache/price-"+width+".png", fullPage:true});
  });
}

test("Print just one table ticket and reprint it from history", async ({page,context}) => {
  await page.setViewportSize({width:390, height:844});
  await page.goto("/demo/tatlici");
  await page.getByRole("button",{name:"Sadece gerekli"}).click();
  await expect(page.getByRole("heading",{name:"Siparişler"})).toBeVisible();
  const guest = await context.newPage();
  await guest.goto("/demo/tatlici?masa=1");
  await guest.getByRole("button",{name:"San Sebastian sepete ekle"}).click();
  await guest.getByLabel("Not ekle").fill("İki çatal, lütfen.");
  await guest.getByRole("button",{name:/Siparişi Gönder/}).click();
  const ticket = page.locator(".ticket").filter({hasText:"İki çatal"});
  await ticket.getByRole("button",{name:/fiş yazdır/i}).click();
  const slip = page.getByRole("dialog",{name:"Sipariş fişi"});
  await expect(slip).toContainText("İki çatal, lütfen.");
  await expect(slip).toContainText("1 × San Sebastian");
  await expect(slip).toContainText("240 ₺");
  await page.evaluate(()=>{ window.print = ()=>document.body.setAttribute("data-printed","1"); });
  await slip.getByRole("button",{name:/Yazdır veya/}).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed","1");
  for (const size of ["80 mm","A4","58 mm"]) {
    await slip.getByRole("button",{name:size}).click();
    await expect(slip.locator(".order-slip")).toHaveAttribute("data-paper",size);
    if (process.env.E2E_SHOTS) await page.screenshot({path:".cache/slip-"+size+".png"});
    await page.emulateMedia({media:"print"});
    await expect(slip.locator(".order-slip")).toBeVisible();
    await expect(ticket).toBeHidden();
    await expect(slip.locator(".slip-tools").first()).toBeHidden();
    if (process.env.E2E_SHOTS) await page.pdf({
      path:".cache/slip-"+size+".pdf", ...(size === "A4" ? {format:"A4"} : {width:size.replace(" ",""),height:"175mm"}),
    });
    await page.emulateMedia({media:"screen"});
  }
  await page.keyboard.press("Escape");
  await ticket.getByText("Hazırlamaya başla").click();
  await ticket.getByText("Teslim edildi").click();
  page.once("dialog",d=>d.accept());
  await ticket.getByText("Nakit").click();
  await expect(ticket).toHaveCount(0);
  await page.getByText("Son kapananlar").click();
  await page.locator(".cafe-history summary").filter({hasText:"Masa 1"}).first().click();
  await page.getByRole("button",{name:/Masa 1 fiş yazdır/i}).first().click();
  await expect(slip).toContainText("Ödendi");
  await expect(slip.locator(".order-slip")).toHaveAttribute("data-paper","58 mm");
});
