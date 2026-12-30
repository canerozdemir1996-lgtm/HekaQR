import { z } from "zod";
import { webAddress } from "@/lib/instant-code";

const text = z.string().max(2000).optional();
const link = z.string().max(2048).refine(value => !value || Boolean(webAddress(value)));
const image = z.string().max(2_000_000).refine(value =>
  !value || /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value) ||
  Boolean(webAddress(value)) || /^\/(?!\/)/.test(value)
).optional();
const color = z.string().regex(/^#[0-9a-f]{6}$/i).optional();
export const contactCardSchema = z.object({
  firstName: z.string().max(100).optional(), lastName: z.string().max(100).optional(),
  company: text, department: text, title: text, bio: text, address: text, city: text, country: text,
  phone: text, phone2: text, email: text, email2: text, website: link.optional(),
  linkedin: text, instagram: text, twitter: text, github: text, whatsapp: text, youtube: text, facebook: text,
  avatar: image, coverImage: image, coverColor: color, accentColor: color, template: text,
  leadCaptureTitle: text, leadCaptureCta: text, leadCaptureEnabled: z.boolean().optional(),
  leadCapturePhone: z.boolean().optional(),
  websites: z.array(z.object({label: text, url: link, iconUrl: image})).max(50).optional(),
  blocks: z.array(z.object({
    id: z.string(), type: z.string(), url: text, title: text, text, style: text, label: text, query: text, caption: text
  })).max(100).optional(),
}).refine(card => card.firstName?.trim() || card.lastName?.trim());
