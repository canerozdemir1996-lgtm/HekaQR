import {z} from "zod";
import type { MenuData } from "./menu";
import {menuSchema} from "./schemas/menu";
import {menuPhoto} from "./menu-photo";
import {priceNumber} from "./menu-pricing";

export const maxMenuBytes = 20 * 1024 * 1024;
const optional = z.string().optional();
const flag = z.boolean().optional();
const product = z.object({
  id:z.string(), name:z.string(), price:z.string().refine(p=>priceNumber(p)!==null),
  description:optional, image:optional, soldOut:flag, discountIds:z.array(z.string()).optional(),
  calories:optional, protein:optional, carbs:optional, fat:optional, allergens:optional,
  preparationTime:optional, spicyLevel:optional, vegan:flag, vegetarian:flag, glutenFree:flag,
  isNew:flag, popular:flag, chefRecommended:flag,
});
const category = z.object({id:z.string(), name:z.string(), image:optional, items:z.array(product)});
const promotion = z.object({
  id:z.string(), name:z.string(), type:z.enum(["percent","amount"]), value:z.string(),
  scope:z.enum(["all","category","item"]), targetIds:z.array(z.string()).optional(),
  startDate:optional, endDate:optional, active:flag,
});

// Only catalog data is portable. Never copy order history, QR links, account IDs or access settings.
const catalog = z.object({
  restaurantName:z.string(), subtitle:optional, currency:z.string(), tableCount:z.number().int().optional(),
  ordersEnabled:flag, categories:z.array(category), discounts:z.array(promotion).default([]),
}).refine(menu=>menuSchema.safeParse(menu).success);
const fileSchema = z.object({
  format:z.literal("qrpublish-menu"), version:z.literal(1), savedAt:z.iso.datetime(), menu:catalog,
});
export type MenuFile = z.infer<typeof fileSchema>;

function embedded(src: string) {
  return src.startsWith("data:image/") && !!menuPhoto(src);
}
function photos(menu: MenuFile["menu"]) {
  return menu.categories.flatMap(group=>[group, ...group.items]);
}

export function readMenuFile(content:string) {
  if (new Blob([content]).size > maxMenuBytes) throw Error("Yedek 20 MB sınırını aşıyor.");
  const result=fileSchema.safeParse(JSON.parse(content));
  if (!result.success) throw Error("Geçerli bir QR Publish menü yedeği seçin.");
  if (photos(result.data.menu).some(entry=>entry.image && !embedded(entry.image)))
    throw Error("Yedekte desteklenmeyen bir görsel var.");
  return result.data;
}

export async function writeMenuFile(menu:MenuData, loadImage:(src:string)=>Promise<string>) {
  const parsed=catalog.safeParse(menu);
  if (!parsed.success) throw Error("Yedek almadan önce işletme adını, kategorileri ve fiyatları kontrol edin.");
  const cache = new Map<string,string>();
  let bytes=0;
  for (const entry of photos(parsed.data)) {
    if (!entry.image) continue;
    const src=entry.image;
    const data=cache.get(src) ?? (embedded(src) ? src : await loadImage(src));
    if (!embedded(data)) throw Error("Bir fotoğraf yedeklenemedi. Görselleri kontrol edin.");
    bytes+=data.length;
    if (bytes>maxMenuBytes) throw Error("Görsellerle birlikte yedek 20 MB sınırını aşıyor.");
    entry.image=data;
    cache.set(src,data);
  }
  const content=JSON.stringify({format:"qrpublish-menu", version:1, savedAt:new Date().toISOString(),menu:parsed.data});
  const file=new Blob([content],{type:"application/json"});
  if (file.size>maxMenuBytes) throw Error("Yedek 20 MB sınırını aşıyor.");
  return file;
}

export async function embedProductPhoto(src:string) {
  const url=new URL(src,location.origin);
  const local=url.origin===location.origin && /^\/patisserie\/[a-z-]+\.webp$/.test(url.pathname);
  const hosted=process.env.NEXT_PUBLIC_SUPABASE_URL && url.origin===new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin &&
    url.pathname.startsWith("/storage/v1/object/public/hekaqr-assets/");
  if (!local && !hosted) throw Error("Harici fotoğrafı önce cihazınızdan yeniden yükleyin.");
  const res=await fetch(url,{credentials:"omit", redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)});
  if (!res.ok) throw Error("Fotoğraflardan biri indirilemedi. Bağlantınızı kontrol edin.");
  const blob=await res.blob();
  if (blob.size>1500000 || !blob.size) throw Error("Ürün fotoğrafının boyutu desteklenmiyor.");
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(Error("Fotoğraf okunamadı."));
    reader.readAsDataURL(blob);
  });
}
