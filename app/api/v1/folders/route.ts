import { NextRequest, NextResponse } from "next/server";
import { authRequest, sbAdmin } from "@/lib/server/api-helpers";
import { assertCanCreateFolder } from "@/lib/check-plan";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authRequest(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await sbAdmin()
    .from("qr_folders")
    .select("*")
    .eq("user_id", auth.userId)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ folders: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await authRequest(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const payload = await req.json();
  const name = String(payload.name ?? "").trim();
  if (!name || name.length > 80) return NextResponse.json({ error: "1–80 karakterlik bir klasör adı girin." }, { status: 400 });

  try {
    await assertCanCreateFolder(auth.userId);
  } catch (error) {
    const e = error as Error & { code?: string };
    return NextResponse.json({ error: e.message, code: e.code ?? "PLAN_LIMIT" }, { status: 402 });
  }

  const { data, error } = await sbAdmin()
    .from("qr_folders")
    .insert({ user_id: auth.userId, name })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ folder: data });
}
