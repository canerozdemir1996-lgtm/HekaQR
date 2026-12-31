import type { MenuData } from "./menu";

const encoded = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;
export function menuPhoto(value?: string) {
  if (!value) return;
  if (/^\/patisserie\/[a-z-]+\.webp$/.test(value)) return value;
  if (value.length <= 2_000_000 && encoded.test(value)) return value;
  if (/^https:\/\/[^\s]+$/i.test(value)) {
    try {
      const url = new URL(value);
      if (!url.username && !url.password) return url.href;
    } catch {
      return;
    }
  }
}

export async function preparePhoto(file: File) {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || file.size > 12 * 1024 * 1024)
    throw Error("En fazla 12 MB boyutunda JPG, PNG, WebP veya AVIF seçin.");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw Error("Fotoğraf açılamadı. Başka bir görsel seçin.");
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Fotoğraf işlenemedi.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL("image/webp", 0.82);
    return result.startsWith("data:image/webp;") ? result : canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    bitmap.close();
  }
}

// Keep drafts local. Only upload new photos once the signed-in owner saves.
export async function publishPhotos(menu: MenuData, cache: Map<string, string>) {
  const copy = structuredClone(menu);
  for (const item of copy.categories.flatMap((c) => [c, ...c.items])) {
    const src = item.image;
    if (!src?.startsWith("data:")) continue;
    if (!menuPhoto(src)) throw Error("Ürün görselini yeniden seçin.");
    const existing = cache.get(src);
    if (existing) {
      item.image = existing;
      continue;
    }
    const [header, data] = src.split(",");
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const form = new FormData();
    form.set("file", new Blob([bytes], { type: header.slice(5, -7) }), "product");
    form.set("folder", "menu-products");
    const response = await fetch("/api/v1/uploads", {
      method: "POST",
      body: form,
      credentials: "same-origin",
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.url || !menuPhoto(result.url))
      throw Error(result?.error || "Ürün fotoğrafı yüklenemedi. Tekrar deneyin.");
    item.image = result.url;
    cache.set(src, result.url);
  }
  return copy;
}
