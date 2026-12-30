import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { sbAdmin } from "@/lib/server/api-helpers";
import { menuAccess } from "@/lib/server/menu-access";
import VCardPageClient from "./VCardPageClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dijital Kartvizit", robots: { index: false } };

export default async function CardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9_-]{1,128}$/i.test(slug)) notFound();
  const { data: qr, error } = await sbAdmin()
    .from("qr_codes")
    .select("id,title,short_slug,vcard_data,is_active,user_id,password,expires_at")
    .eq("qr_type", "vcard").is("deleted_at", null)
    .ilike("short_slug", slug.replaceAll("_", "\\_")).maybeSingle();
  if (error) throw new Error("Kartvizit yüklenemedi.");
  if (!qr?.vcard_data) notFound();
  const access = await menuAccess(qr, (await headers()).get("host"), await cookies());
  if (access === "missing") notFound();
  if (access === "protected") redirect("/q/" + qr.short_slug);
  if (access !== "allowed") redirect("/inactive");
  const { id, title, short_slug, vcard_data } = qr;
  return <VCardPageClient qr={{ id, title, short_slug, vcard_data }} />;
}
