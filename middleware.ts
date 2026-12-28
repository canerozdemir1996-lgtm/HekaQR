import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "./lib/supabase-middleware";
import { MFA_COOKIE_NAME, isMfaCookieValid } from "./lib/mfaCookie";
import { safeInternalPath } from "./lib/auth-redirect";

export default async function middleware(req: NextRequest) {
  const api = req.nextUrl.pathname.startsWith("/api/");
  const authUnavailableRedirect = () => {
    if (api) return NextResponse.json({ error: "Oturum doğrulanamadı." }, { status: 503 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", safeInternalPath(req.nextUrl.pathname + req.nextUrl.search));
    url.searchParams.set("error", "auth_unavailable");
    return NextResponse.redirect(url);
  };

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return authUnavailableRedirect();
  }

  let session: Awaited<ReturnType<typeof updateSession>>;
  try {
    session = await updateSession(req);
  } catch (error) {
    console.error("[middleware] auth session refresh failed", {
      path: req.nextUrl.pathname,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return authUnavailableRedirect();
  }
  const { supabaseResponse, user } = session;

  if (!user) {
    // Public read/order endpoints and API keys perform their own authorization.
    if (api) return supabaseResponse;
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", safeInternalPath(`${req.nextUrl.pathname}${req.nextUrl.search}`));
    return NextResponse.redirect(url);
  }

  // If the user has 2FA enabled but hasn't completed the challenge yet on
  // this browser, redirect them to the 2FA challenge page.
  // This table intentionally denies browser reads. Only look up flags for the verified session.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return authUnavailableRedirect();
  const server = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: mfaSettings, error: mfaError } = await server
    .from("user_mfa_settings")
    .select("mfa_enabled, verified")
    .eq("user_id", user.id)
    .maybeSingle();

  if (mfaError)
    return NextResponse.json({ error: "İki adımlı doğrulama kontrol edilemedi." }, { status: 503 });
  const mfaEnabled = Boolean(mfaSettings?.mfa_enabled && mfaSettings?.verified);
  const mfaCookie = req.cookies.get(MFA_COOKIE_NAME)?.value;

  if (
    mfaEnabled &&
    !(await isMfaCookieValid(mfaCookie, user.id)) &&
    !req.nextUrl.pathname.startsWith("/auth/2fa-challenge")
  ) {
    const url = req.nextUrl.clone();
    if (api)
      return NextResponse.json(
        { error: "İki adımlı doğrulama gerekli.", code: "MFA_REQUIRED" },
        { status: 403 },
      );
    url.pathname = "/auth/2fa-challenge";
    url.search = "";
    url.searchParams.set("next", safeInternalPath(`${req.nextUrl.pathname}${req.nextUrl.search}`));
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

// Matcher is an allow-list, not a deny-list: anything not listed here (including
// /api/webhooks/*) never runs through this auth middleware. Webhook routes must
// stay excluded — providers like Lemon Squeezy can't carry a user session/CSRF
// token, so they rely solely on their own signature verification.
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/api/admin/:path*",
    "/api/auth/post-login",
    "/api/billing/:path*",
    "/api/enterprise/:path*",
    "/api/v1/((?!auth/mfa/challenge-|public/|qr/instant|qrcodes/render|protected-qr/verify).*)",
    "/admin/:path*",
    "/vcard-builder/:path*",
  ],
};
