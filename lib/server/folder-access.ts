import type { sbAdmin } from "@/lib/server/api-helpers";

export async function ownsFolder(sb: ReturnType<typeof sbAdmin>, userId: string, folderId: string) {
  const { data, error } = await sb.from("qr_folders").select("id")
    .eq("id", folderId).eq("user_id", userId).maybeSingle();
  return !error && !!data;
}
