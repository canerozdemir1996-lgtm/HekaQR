/** Bu rota uygulama ve veritabanı erişimi gerektirir. Yedekler herkese açık olarak önbelleğe alınmaz. */

import { NextRequest, NextResponse } from "next/server";
import { sbAdmin } from "@/lib/server/api-helpers";
import { menuAccess } from "@/lib/server/menu-access";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!slug) {
    return new NextResponse("Sayfa bulunamadı", { status: 404 });
  }

  try {
    const sb = sbAdmin();
    const { data: qr } = await sb.from("qr_codes")
      .select("id,short_slug,user_id,is_active,password,expires_at")
      .eq("short_slug", slug.toLowerCase()).eq("qr_type", "menu").is("deleted_at", null).maybeSingle();
    if (!qr || await menuAccess(qr, req.headers.get("host"), req.cookies) !== "allowed") {
      return new NextResponse("Sayfa bulunamadı", { status: 404 });
    }
    const { data, error } = await sb
      .from("menu_snapshots")
      .select("html, snapshot_at")
      .eq("qr_id", qr.id)
      .eq("slug", slug.toLowerCase())
      .maybeSingle();

    if (error || !data?.html) {
      return new NextResponse(
        `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>Menü Yüklenemedi</title></head>
<body style="font-family:system-ui;text-align:center;padding:40px">
  <h1>Menü şu anda kullanılamıyor</h1>
  <p>Lütfen daha sonra tekrar deneyin veya personelden yardım alın.</p>
</body></html>`,
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    return new NextResponse(data.html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        "X-Snapshot-At": data.snapshot_at ?? "",
      },
    });
  } catch (err) {
    console.error("[fallback] snapshot okuma hatası:", err);
    return new NextResponse("Sunucu hatası", { status: 500 });
  }
}
