"use client";

import { getSupabase } from "@/lib/supabase";
import { getPublicAppOrigin } from "@/lib/publicOrigin";
import { safeInternalPath } from "@/lib/auth-redirect";

export type CredentialsSignInResult = { ok: boolean; error?: string };

function normalizeAuthError(error?: { message?: string; code?: string; status?: number } | null) {
  const code = error?.code?.toLowerCase();
  const message = error?.message?.toLowerCase() ?? "";
  if (code === "email_not_confirmed" || message.includes("email not confirmed") || message.includes("not confirmed")) {
    return "EMAIL_NOT_CONFIRMED";
  }
  return error?.message ?? "Invalid credentials";
}

// Drop-in replacement for next-auth/react's signIn("credentials", ...).
// Mirrors the old authorize() behavior: password check + inline TOTP
// verification before the login flow is considered complete. On success the
// Supabase session cookie is already set by signInWithPassword; the TOTP
// step (if required) additionally sets the mfa_verified cookie via
// /api/v1/auth/mfa/challenge-verify so middleware won't re-prompt for 2FA.
export async function signInWithCredentials(params: {
  email: string;
  password: string;
  totpCode?: string;
}): Promise<CredentialsSignInResult> {
  const sb = getSupabase();
  const { data, error } = await sb.auth.signInWithPassword({
    email: params.email,
    password: params.password,
  });

  if (error || !data.session || !data.user) {
    return { ok: false, error: normalizeAuthError(error) };
  }

  const challenge = await fetch("/api/v1/auth/mfa/challenge-status", { cache: "no-store" }).catch(() => null);
  const state = await challenge?.json().catch(() => null);
  if (!challenge?.ok || typeof state?.completed !== "boolean") {
    await sb.auth.signOut({ scope: "local" });
    throw new Error("Doğrulama durumu alınamadı.");
  }
  if (state.completed) {
    void fetch("/api/auth/post-login", { method: "POST", credentials: "same-origin" }).catch(() => {});
    return { ok: true };
  }

  // Password was correct but 2FA hasn't been verified yet — sign back out so
  // no usable session sits around while the login form prompts for the code.
  // This mirrors the old NextAuth authorize()'s guarantee that no session
  // token is ever issued until MFA passes.
  if (!params.totpCode) {
    await sb.auth.signOut({ scope: "local" });
    return { ok: false, error: "MFA_REQUIRED" };
  }

  const res = await fetch("/api/v1/auth/mfa/challenge-verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ totpCode: params.totpCode }),
  });
  if (!res.ok) {
    await sb.auth.signOut({ scope: "local" });
    return { ok: false, error: "MFA_INVALID" };
  }

  void fetch("/api/auth/post-login", { method: "POST", credentials: "same-origin" }).catch(() => {});
  return { ok: true };
}

// Drop-in replacement for next-auth/react's signIn(provider, ...) for OAuth.
export async function signInWithOAuthProvider(
  provider: "google" | "github",
  opts?: { callbackUrl?: string }
) {
  const sb = getSupabase();
  const next = encodeURIComponent(safeInternalPath(opts?.callbackUrl));
  const origin = getPublicAppOrigin(window.location.origin);
  const { error } = await sb.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${origin}/auth/callback?next=${next}` },
  });
  if (error) throw error;
}

// Drop-in replacement for next-auth/react's signOut(...).
export async function signOutAndRedirect(opts?: { callbackUrl?: string }) {
  const sb = getSupabase();
  await sb.auth.signOut({ scope: "local" });
  window.location.href = safeInternalPath(opts?.callbackUrl, "/login");
}
