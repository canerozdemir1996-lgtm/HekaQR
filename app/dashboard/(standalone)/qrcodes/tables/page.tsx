import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase-server";
export default async function Tables({ searchParams }: { searchParams: Promise<{ slug?: string }> }) {
  const { slug } = await searchParams;
  const sb = await createSupabaseServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await sb
    .from("qr_codes")
    .select("id")
    .eq("user_id", user.id)
    .eq("short_slug", slug || "")
    .eq("qr_type", "menu")
    .is("deleted_at", null)
    .maybeSingle();
  if (!data) redirect("/dashboard?codes=1");
  redirect("/dashboard/isletme?tab=tables&id=" + data.id);
}
