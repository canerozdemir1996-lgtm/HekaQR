import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { sbAdmin } from "@/lib/server/api-helpers";
import { roleFromMetadata } from "@/lib/auth";
import { MFA_COOKIE_NAME, isMfaCookieValid } from "@/lib/mfaCookie";
import { getMFAStatus } from "@/lib/services/mfaService";
import { findPricingPlan } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rateLimit";
export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private,no-store" } });
const failed = () =>
  json({ error: "Havale kaydı güncellenemedi. Planı ve bekleyen kayıtları kontrol edin." }, 409);
async function actor(req: NextRequest, owner: boolean) {
  const sb = await createSupabaseServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  if (owner) {
    if (roleFromMetadata(user) !== "owner" || !user.email_confirmed_at) return null;
    const mfa = await getMFAStatus(user.id);
    if (
      !mfa?.verified ||
      !mfa.mfa_enabled ||
      !(await isMfaCookieValid(req.cookies.get(MFA_COOKIE_NAME)?.value, user.id))
    )
      return null;
  }
  return user.id;
}
function config() {
  const iban = process.env.TRANSFER_IBAN?.replace(/\s/g, "").toUpperCase() || "";
  const recipient = process.env.TRANSFER_RECIPIENT?.trim();
  const amount = findPricingPlan("starter").price?.monthly.TRY;
  if (
    !recipient ||
    !amount ||
    !/^TR\d{24}$/.test(iban) ||
    BigInt(iban.slice(4) + "2927" + iban.slice(2, 4)) % BigInt(97) !== BigInt(1)
  )
    return null;
  return { iban, recipient, amount };
}
export async function GET(req: NextRequest) {
  const owner = req.nextUrl.searchParams.get("owner") === "1";
  const uid = await actor(req, owner);
  if (!uid) return json({ error: "Yetki gerekli." }, 403);
  const query = sbAdmin()
    .from("plan_transfers")
    .select("id,user_id,reference,amount,status,created_at,expires_at");
  const { data, error } = await (owner
    ? query.eq("status", "reported").order("created_at").limit(100)
    : query.eq("user_id", uid).order("created_at", { ascending: false }).limit(10));
  if (error) return failed();
  return json({ config: owner ? null : config(), rows: data });
}
export async function POST(req: NextRequest) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) return failed();
  const body = await req.json().catch(() => null);
  const review = body?.action === "approve" || body?.action === "reject";
  const uid = await actor(req, review);
  if (!uid) return json({ error: "Yetki gerekli." }, 403);
  if (!checkRateLimit("transfer:" + uid, 25, 60000)) return json({ error: "Bir dakika bekleyin." }, 429);
  const db = sbAdmin();
  if (review) {
    const res = await db.rpc("review_plan_transfer", {
      p_id: body.id,
      p_owner: uid,
      p_accept: body.action === "approve",
    });
    return res.error || res.data !== true ? failed() : json({ ok: true });
  }
  if (body?.action === "report") {
    const res = await db
      .from("plan_transfers")
      .update({ status: "reported" })
      .eq("user_id", uid)
      .eq("id", body.id)
      .eq("status", "requested")
      .select("id")
      .maybeSingle();
    return res.error || !res.data ? failed() : json({ ok: true });
  }
  const conf = config();
  if (!conf || body?.action !== "request" || body.amount !== conf.amount) return failed();
  const { data: settings, error } = await db
    .from("user_settings")
    .select("current_plan,plan_expires_at")
    .eq("user_id", uid)
    .maybeSingle();
  if (error) return failed();
  if (settings?.current_plan && settings.current_plan !== "free") {
    const last = await db
      .from("plan_transfers")
      .select("id")
      .eq("user_id", uid)
      .eq("status", "approved")
      .eq("expires_at", settings.plan_expires_at)
      .limit(1);
    if (settings.current_plan !== "starter" || !last.data?.length) return failed();
  }
  const sub = await db
    .from("subscriptions")
    .select("id")
    .eq("user_id", uid)
    .not("status", "in", "(expired,refunded)")
    .limit(1);
  if (sub.error || sub.data.length) return failed();
  const insert = await db.from("plan_transfers").insert({
    user_id: uid,
    reference: "QP-" + randomBytes(6).toString("hex").toUpperCase(),
    amount: conf.amount,
  });
  return insert.error ? failed() : json({ ok: true });
}
