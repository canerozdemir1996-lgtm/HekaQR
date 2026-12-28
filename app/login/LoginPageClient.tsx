"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { signInWithCredentials, signInWithOAuthProvider } from "@/lib/auth-client";
import { getSupabase, hasSupabaseBrowserEnv } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Wordmark } from "@/components/landing/Frame";
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { safeInternalPath, withNextParam } from "@/lib/auth-redirect";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Post-login redirect target from a `?next=` param. Only same-origin absolute
// paths are honoured — protocol-relative (`//host`) and any scheme are rejected
// to avoid an open redirect. Falls back to the dashboard.
function resolveSafeNextPath(): string {
  const fallback = "/dashboard";
  if (typeof window === "undefined") return fallback;
  const params = new URLSearchParams(window.location.search);
  // `callbackUrl` is read only as a compatibility bridge for old links. New
  // auth entry points consistently emit `next`.
  return safeInternalPath(params.get("next") ?? params.get("callbackUrl"), fallback);
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

function GithubIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 0C5.373 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.52 11.52 0 0 1 12 5.8c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.8 24 17.302 24 12 24 5.373 18.627 0 12 0Z" />
    </svg>
  );
}

function LoginInput({
  label,
  htmlFor,
  children,
  rightLabel,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
  rightLabel?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={htmlFor} className="text-[12.5px] font-semibold text-slate-700">
          {label}
        </label>
        {rightLabel}
      </div>
      {children}
    </div>
  );
}

export default function LoginPageClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [nextPath, setNextPath] = useState("/dashboard");
  const [mfaStep, setMfaStep] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const validateLoginFields = useCallback(() => {
    const next: { email?: string; password?: string } = {};
    const normalizedEmail = email.trim();
    if (!normalizedEmail) next.email = "E-posta adresi gerekli.";
    else if (!EMAIL_REGEX.test(normalizedEmail)) next.email = "Geçerli bir e-posta adresi girin.";
    if (!password) next.password = "Şifre gerekli.";
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }, [email, password]);

  useEffect(() => {
    if (
      hasSupabaseBrowserEnv() &&
      new URLSearchParams(window.location.search).get("error") === "auth_unavailable"
    ) {
      setError("Oturum hizmetine şu anda ulaşılamıyor. Lütfen daha sonra tekrar deneyin.");
    }
    const checkSession = async () => {
      const destination = resolveSafeNextPath();
      const params = new URLSearchParams(window.location.search);
      setNextPath(destination);
      if (params.get("verified") === "1") {
        setNotice("E-posta adresiniz doğrulandı. Şimdi hesabınıza giriş yapabilirsiniz.");
      }
      if (params.get("error") && params.get("error") !== "auth_unavailable") {
        setError("Sosyal giriş tamamlanamadı. Lütfen tekrar deneyin veya e-posta ile giriş yapın.");
      }
      if (!hasSupabaseBrowserEnv()) {
        setChecking(false);
        return;
      }
      setChecking(true);
      try {
        const {
          data: { session },
        } = await getSupabase().auth.getSession();
        if (session?.user) {
          router.replace(destination);
          return;
        }
      } finally {
        setChecking(false);
      }
    };

    void checkSession();
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (loading || !hasSupabaseBrowserEnv()) return;
    if (!mfaStep && !validateLoginFields()) return;
    setLoading(true);

    try {
      const result = await signInWithCredentials({
        email,
        password,
        totpCode: mfaStep ? totpCode : undefined,
      });

      if (result?.error === "MFA_REQUIRED") {
        setMfaStep(true);
        setLoading(false);
        return;
      }

      if (result?.error === "MFA_INVALID") {
        setError("Doğrulama kodu geçersiz. Lütfen tekrar deneyin.");
        setTotpCode("");
        setLoading(false);
        return;
      }

      if (result?.error) {
        if (result.error === "EMAIL_NOT_CONFIRMED") {
          setError(
            "E-postanızı doğrulamanız gerekiyor. Lütfen gelen kutunuzdaki doğrulama bağlantısını açın.",
          );
        } else {
          setError(
            mfaStep
              ? "Doğrulama kodu geçersiz. Lütfen tekrar deneyin."
              : "E-posta veya şifre hatalı. Lütfen tekrar deneyin.",
          );
        }
        setLoading(false);
        return;
      }

      if (result?.ok) {
        router.replace(nextPath);
      }
    } catch {
      setError("Giriş sırasında bir hata oluştu. Lütfen tekrar deneyin.");
      setLoading(false);
    }
  };

  const handleOAuthSignIn = async (provider: "google" | "github") => {
    setLoading(true);
    try {
      await signInWithOAuthProvider(provider, { callbackUrl: nextPath });
    } catch {
      setError(`${provider} ile giriş başarısız.`);
      setLoading(false);
    }
  };

  return (
    <main className="publish pub-auth">
      <section>
        <Wordmark />

        <div className="mt-8 md:mt-10">
          <div className="mb-8">
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <h1 className="text-[2rem] font-semibold tracking-tight text-slate-950 sm:text-[2.15rem]">
                Tekrar hoş geldiniz
              </h1>
              {checking && (
                <Loader2
                  size={18}
                  className="animate-spin text-violet-500"
                  aria-label="Oturum kontrol ediliyor"
                />
              )}
            </div>
            <p className="mt-3 max-w-[28rem] text-[15px] leading-7 text-slate-600">
              QR kodlarını ve menülerini yönetmek için giriş yap.
            </p>
          </div>

          {!hasSupabaseBrowserEnv() && (
            <p role="alert" className="pub-error mb-5">
              Giriş hizmeti şu anda kullanılamıyor.{" "}
              <Link className="underline" href={nextPath.includes("draft=1") ? "/qr-menu" : "/"}>
                {nextPath.includes("draft=1") ? "Menü taslağına dön" : "Statik QR oluştur"}
              </Link>
            </p>
          )}
          {!mfaStep && (
            <>
              <button
                type="button"
                onClick={() => handleOAuthSignIn("google")}
                disabled={!hasSupabaseBrowserEnv() || loading}
                className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white/70 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <GoogleIcon />
                Google ile devam et
              </button>

              <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200/80" />
                <span>veya e-posta ile</span>
                <div className="h-px flex-1 bg-slate-200/80" />
              </div>
            </>
          )}

          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/90 px-3 py-2.5 text-sm text-red-600">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && !error && (
            <div
              className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2.5 text-sm font-semibold text-emerald-700"
              role="status"
            >
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-5">
            {mfaStep ? (
              <div className="space-y-2">
                <LoginInput label="Doğrulama kodu" htmlFor="login-totp">
                  <input
                    id="login-totp"
                    type="text"
                    inputMode="numeric"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    autoFocus
                    required
                    disabled={!hasSupabaseBrowserEnv() || loading}
                    className="login-input h-12 w-full rounded-xl border border-white/65 px-4 text-center font-mono text-lg tracking-[0.35em] outline-none transition focus:border-violet-500 focus:bg-white focus:ring-4 focus:ring-violet-100"
                  />
                </LoginInput>
                <p className="text-xs leading-6 text-slate-500">
                  Authenticator uygulamanızdaki 6 haneli kodu girin.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMfaStep(false);
                    setTotpCode("");
                    setError("");
                  }}
                  disabled={!hasSupabaseBrowserEnv() || loading}
                  className="text-xs font-semibold text-slate-500 transition hover:text-[#315633]"
                >
                  ← E-posta ve şifreye geri dön
                </button>
              </div>
            ) : (
              <>
                <LoginInput label="E-posta" htmlFor="login-email">
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }}
                    onBlur={() => {
                      const normalizedEmail = email.trim();
                      setFieldErrors((prev) => ({
                        ...prev,
                        email: !normalizedEmail
                          ? undefined
                          : EMAIL_REGEX.test(normalizedEmail)
                            ? undefined
                            : "Geçerli bir e-posta adresi girin.",
                      }));
                    }}
                    placeholder="ornek@sirket.com"
                    autoFocus
                    disabled={!hasSupabaseBrowserEnv() || loading}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                    className={`login-input h-12 w-full rounded-xl border px-4 text-sm outline-none transition focus:border-violet-500 focus:bg-white focus:ring-4 focus:ring-violet-100 ${fieldErrors.email ? "border-red-500" : "border-white/65"}`}
                  />
                  {fieldErrors.email && (
                    <p id="login-email-error" className="mt-1 text-[12.5px] font-semibold text-red-600">
                      {fieldErrors.email}
                    </p>
                  )}
                </LoginInput>

                <LoginInput
                  label="Şifre"
                  htmlFor="login-password"
                  rightLabel={
                    <Link
                      href="/forgot-password"
                      className="inline-flex min-h-11 items-center text-[12.5px] font-semibold text-[#315633] transition hover:text-violet-700"
                    >
                      Şifremi unuttum
                    </Link>
                  }
                >
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPw ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, password: undefined }));
                      }}
                      onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                      onKeyDown={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                      placeholder="••••••••"
                      disabled={!hasSupabaseBrowserEnv() || loading}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={
                        [
                          fieldErrors.password ? "login-password-error" : "",
                          capsLock ? "login-caps-warning" : "",
                        ]
                          .filter(Boolean)
                          .join(" ") || undefined
                      }
                      className={`login-input h-12 w-full rounded-xl border px-4 pr-16 text-sm outline-none transition focus:border-violet-500 focus:bg-white focus:ring-4 focus:ring-violet-100 ${fieldErrors.password ? "border-red-500" : "border-white/65"}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((prev) => !prev)}
                      disabled={!hasSupabaseBrowserEnv() || loading}
                      aria-label={showPw ? "Şifreyi gizle" : "Şifreyi göster"}
                      aria-pressed={showPw}
                      className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p id="login-password-error" className="mt-1 text-[12.5px] font-semibold text-red-600">
                      {fieldErrors.password}
                    </p>
                  )}
                  {capsLock && (
                    <p id="login-caps-warning" className="mt-1 text-[12.5px] font-semibold text-amber-600">
                      Caps Lock açık görünüyor.
                    </p>
                  )}
                </LoginInput>
              </>
            )}

            <button
              type="submit"
              disabled={!hasSupabaseBrowserEnv() || loading || (mfaStep && totpCode.length !== 6)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1a1c19] text-sm font-bold text-white  transition hover:bg-[#333831] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Giriş yapılıyor...
                </>
              ) : (
                <>
                  <span>{mfaStep ? "Doğrula ve giriş yap" : "Giriş yap"}</span>
                  <ArrowRight size={15} />
                </>
              )}
            </button>
          </form>

          {!mfaStep && (
            <>
              <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200/80" />
                <span>alternatif giriş</span>
                <div className="h-px flex-1 bg-slate-200/80" />
              </div>

              <button
                type="button"
                onClick={() => handleOAuthSignIn("github")}
                disabled={!hasSupabaseBrowserEnv() || loading}
                className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white/70 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <GithubIcon className="text-slate-900" />
                GitHub ile devam et
              </button>
            </>
          )}

          <p className="mt-6 text-center text-sm font-medium text-slate-500">
            Hesabınız yok mu?{" "}
            <Link
              href={withNextParam("/register", nextPath)}
              className="inline-flex min-h-11 items-center font-semibold text-[#315633] transition hover:text-violet-700"
            >
              Kayıt olun
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
