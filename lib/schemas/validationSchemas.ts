import { z } from "zod";

// ─── QR Code Schemas ────────────────────────────────────────────────────────
const httpUrl = z.string().url().refine(
  (v) => /^https?:\/\//i.test(v),
  { message: "Yalnızca http/https URL'lerine izin verilir" }
);

const safeTargetUrl = z.string().min(1).max(4000).refine((value) => {
  if (/^(javascript|data|vbscript):/i.test(value.trim())) return false;
  return /^(https?:\/\/|WIFI:|sms:|mailto:|tel:|BEGIN:VCALENDAR|BEGIN:VCARD)/i.test(value.trim()) || !/^[a-z][a-z0-9+.-]*:/i.test(value.trim());
}, { message: "Güvenli olmayan hedef içerik" });

const redirectRulesSchema = z.object({
  device_redirect: z.object({
    mobile: httpUrl.optional(),
    tablet: httpUrl.optional(),
    desktop: httpUrl.optional(),
  }).strict().optional(),
  country_redirect: z.record(z.string().regex(/^[A-Za-z]{2}$/), httpUrl).optional(),
  schedule_redirect: z.array(z.object({
    start: z.string().datetime().optional(),
    end: z.string().datetime().optional(),
    url: httpUrl,
  }).strict()).max(50).optional(),
}).strict();

export const createQrCodeSchema = z.object({
  title: z.string().min(1).max(255).trim(),
  short_slug: z.string().min(1).max(40).regex(/^[a-z0-9-]+$/, "Slug yalnızca küçük harf, rakam ve tire içerebilir"),
  target_url: safeTargetUrl,
  qr_type: z.enum(["url", "product", "vcard", "multi", "wifi", "email", "sms", "phone", "whatsapp", "text", "menu", "feedback", "booking", "doc", "appstore", "quiz", "event", "location", "coupon", "gs1", "audio"]).optional(),
  qr_mode: z.enum(["static", "dynamic"]).optional(),
  password: z.string().max(64).optional().nullable(),
  scan_limit: z.number().int().positive().optional().nullable(),
  expires_at: z.string().datetime().optional().nullable(),
  pixel_id: z.string().max(128).optional().nullable(),
  pixel_enabled: z.boolean().optional(),
  is_active: z.boolean().optional(),
  template_id: z.string().uuid().optional().nullable(),
  style_id: z.string().uuid().optional().nullable(),
  organization_id: z.string().uuid().optional().nullable(),
  utm_source: z.string().max(128).optional().nullable(),
  utm_medium: z.string().max(128).optional().nullable(),
  utm_campaign: z.string().max(128).optional().nullable(),
  utm_term: z.string().max(128).optional().nullable(),
  utm_content: z.string().max(128).optional().nullable(),
  tags: z.array(z.string()).optional(),
  notes: z.string().max(500).optional().nullable(),
  redirect_type: z.enum(["301", "302"]).optional().nullable(),
  ab_test_url: httpUrl.optional().nullable(),
  ab_test_weight: z.number().min(0).max(1).optional().nullable(),
  folder_id: z.string().uuid().optional().nullable(),
  ga4_measurement_id: z.string().max(64).optional().nullable(),
  gtm_container_id: z.string().max(64).optional().nullable(),
  webhook_url: httpUrl.optional().nullable(),
  // Dinamik içerik / tip-spesifik alanlar — derin doğrulama bu katmanın kapsamı dışında,
  // sadece tip ve üst düzey şekil kontrol edilir.
  vcard_data: z.record(z.string(), z.any()).optional().nullable(),
  dynamic_content: z.record(z.string(), z.any()).optional().nullable(),
  is_dynamic: z.boolean().optional(),
  rules: redirectRulesSchema.optional(),
  event_data: z.record(z.string(), z.any()).optional().nullable(),
  location_data: z.record(z.string(), z.any()).optional().nullable(),
  document_urls: z.array(z.string()).optional(),
  logo_url: z.string().optional().nullable(),
  qr_design: z.record(z.string(), z.any()).optional().nullable(),
  frame_style: z.string().optional().nullable(),
  logo_transparent: z.boolean().optional(),
  logo_size_percent: z.number().optional(),
});

// Printed product integrations may use the original product or GS1 payload.
export function isProductIntegration(payload: CreateQrCodeInput, authorizedIntegration: boolean) {
  if (!authorizedIntegration) return false;
  const type = payload.qr_type ?? "url";
  const kind = payload.dynamic_content?.kind;
  if (type === "product") return !kind || kind === "product" || kind === "gs1";
  if (type === "gs1") return !kind || kind === "gs1";
  return type === "url" && (!kind || kind === "url" || kind === "product" || kind === "gs1");
}

export const updateQrCodeSchema = createQrCodeSchema.partial();

// Kept deliberately narrow: changing the destination of an already printed
// dynamic QR must not depend on unrelated design, analytics or legacy-schema
// fields from the full editor payload.
export const updateQrTargetSchema = z.object({
  target_url: safeTargetUrl,
}).strict();

export type CreateQrCodeInput = z.infer<typeof createQrCodeSchema>;
export type UpdateQrCodeInput = z.infer<typeof updateQrCodeSchema>;
export type UpdateQrTargetInput = z.infer<typeof updateQrTargetSchema>;

// ─── User Schemas ────────────────────────────────────────────────────────
export const createUserSchema = z.object({
  email: z.string().email().max(255),
  full_name: z.string().max(255).optional(),
  password: z.string().min(8).max(128).optional(),
  role: z.enum(["user", "admin", "owner"]).optional(),
});

export const updateUserSchema = createUserSchema.partial();

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// ─── Settings Schema ────────────────────────────────────────────────────────
export const settingsSchema = z.object({
  custom_domain: z.string().max(255).optional().nullable(),
  ga4_measurement_id: z.string().max(64).optional().nullable(),
  gtm_container_id: z.string().max(64).optional().nullable(),
  webhook_url: z.string().url().optional().nullable(),
});

export type SettingsInput = z.infer<typeof settingsSchema>;

// ─── Bulk QR Schema ────────────────────────────────────────────────────────
export const bulkQrRowSchema = z.object({
  title: z.string().min(1).max(255),
  target_url: z.string().url(),
  is_active: z.boolean().optional(),
});

export const bulkQrSchema = z.array(bulkQrRowSchema).min(1);

export type BulkQrInput = z.infer<typeof bulkQrSchema>;

export const bulkImportRowSchema = z.object({
  title: z.string().min(1).max(255).trim(),
  type: z.enum(["url", "wifi", "vcard", "phone", "text", "email", "sms"]),
  fields: z.record(z.string(), z.string().max(4000)),
  is_active: z.boolean().optional(),
  source_row: z.number().int().positive(),
});

export const createBulkImportSchema = z.object({
  name: z.string().min(1).max(160).trim(),
  source_file_name: z.string().max(255).trim().optional().nullable(),
  source_format: z.enum(["csv", "xlsx"]),
  qr_mode: z.enum(["static", "dynamic"]).default("dynamic"),
  folder_id: z.string().uuid().optional().nullable(),
  organization_id: z.string().uuid().optional().nullable(),
  style_id: z.string().uuid().optional().nullable(),
  rows: z.array(bulkImportRowSchema).min(1).max(5000),
});

export type CreateBulkImportInput = z.infer<typeof createBulkImportSchema>;

// ─── Validation Helper ────────────────────────────────────────────────────────
export const validateInput = <T>(schema: z.ZodSchema<T>, data: unknown): T => {
  return schema.parse(data);
};

export const safeValidateInput = <T>(
  schema: z.ZodSchema<T>,
  data: unknown
): { data: T | null; error: z.ZodError | null } => {
  const result = schema.safeParse(data);
  if (result.success) {
    return { data: result.data, error: null };
  }
  return { data: null, error: result.error };
};
