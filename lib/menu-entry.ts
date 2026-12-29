import { priceNumber } from "./menu-pricing";

export function pastedItems(raw: string, existing: string[], freeRows: number, currency: string) {
  const rows: { name: string; price: string }[] = [];
  const errors: string[] = [];
  const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr").normalize("NFC");
  const used = new Set(existing.map(normalize));
  const isLira = ["₺", "TRY", "TL"].includes(currency);
  for (const [index, line] of raw.split(/\r?\n/).entries()) {
    const input = line.trim();
    if (!input) continue;
    const parsed = input.length <= 170 && input.match(/^([^;\t]+?)(?: *[-–—] +| *[;\t] *| +)((?:(?:₺|TL) *)?[0-9][0-9.,]*(?: *(?:₺|TL))?)$/i) || null;
    const name = parsed?.[1].trim() ?? "";
    const value = parsed?.[2] ?? "";
    const price = priceNumber(value);
    let issue = "";
    if (!name || name.length > 120 || price === null || /[-–—]$/.test(name) || (!isLira && /₺|TL/i.test(value))) {
      issue = "Ürün adını ve fiyatı kontrol et.";
    } else if (used.has(normalize(name))) {
      issue = "Bu ürün kategoride zaten var.";
    } else if (rows.length >= freeRows) {
      issue = "Kategori başına en fazla 500 ürün eklenebilir.";
    }
    if (issue) errors.push((index + 1) + ". satır · " + issue);
    else {
      used.add(normalize(name));
      rows.push({ name, price: String(price).replace(".", ",") });
    }
  }
  return { rows, errors };
}

export function quickNotes(names: string[], locale: "tr" | "en") {
  const products = names.join(" ").toLocaleLowerCase("tr");
  const labels = locale === "tr"
    ? ["Şekersiz", "Buzsuz", "Sos ayrı", "Mum ekleyin", "Ekstra çatal", "Ekstra peçete"]
    : ["No sugar", "No ice", "Sauce on the side", "Add a candle", "Extra fork", "Extra napkin"];
  const result = [];
  if (/kahve|türk kahvesi|coffee|çay|tea\b|latte|espresso/.test(products)) result.push(labels[0]);
  if (/limonata|soğuk|lemonade|buzlu|iced|kola|cola|meyve suyu/.test(products)) result.push(labels[1]);
  if (/san sebastian|cheesecake|waffle|sufle|profiterol/.test(products)) result.push(labels[2]);
  if (/pasta|san sebastian|cheesecake|cake|tiramisu/.test(products)) result.push(labels[3]);
  if (result.length === 0 || result.some(s => s === labels[2] || s === labels[3])) result.push(labels[4]);
  return [...result.slice(0, 3), labels[5]];
}
