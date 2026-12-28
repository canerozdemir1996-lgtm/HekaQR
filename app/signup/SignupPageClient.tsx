"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signInWithOAuthProvider } from "@/lib/auth-client";
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { Wordmark } from "@/components/landing/Frame";
import { getSupabase, hasSupabaseBrowserEnv } from "@/lib/supabase";
import { isDisposableEmail } from "@/lib/disposable-email";
import { getPublicAppOrigin } from "@/lib/publicOrigin";
import { safeInternalPath, withNextParam } from "@/lib/auth-redirect";

function passwordStrength(password: string) {
  const checks = [
    password.length >= 8,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ];
  const score = checks.filter(Boolean).length;
  if (score <= 1)
    return { label: "Zayıf", color: "#EF4444", width: "25%", hint: "En az 8 karakterle başlayın." };
  if (score <= 3)
    return {
      label: "Orta",
      color: "#F59E0B",
      width: "65%",
      hint: "Büyük/küçük harf, rakam ve sembol ekleyin.",
    };
  return { label: "Güçlü", color: "#10B981", width: "100%", hint: "Güçlü bir şifre görünüyor." };
}

export default function SignupPageClient() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mailSent, setMailSent] = useState(false);
  const [nextPath, setNextPath] = useState("/dashboard");
  const strength = passwordStrength(password);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNextPath(safeInternalPath(params.get("next") ?? params.get("callbackUrl")));
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!hasSupabaseBrowserEnv() || loading) return;
    setError("");
    if (password.length < 8) return setError("Şifre en az 8 karakter olmalı.");
    if (password !== confirm) return setError("Şifreler eşleşmiyor.");
    if (isDisposableEmail(email))
      return setError(
        "Geçici e-posta adresleriyle hesap oluşturulamaz. Lütfen kalıcı bir e-posta adresi kullanın.",
      );
    setLoading(true);
    try {
      const confirmationUrl = new URL("/login", getPublicAppOrigin(window.location.origin));
      confirmationUrl.searchParams.set("verified", "1");
      confirmationUrl.searchParams.set("next", nextPath);
      const { data, error: signUpError } = await getSupabase().auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: confirmationUrl.toString(),
          data: { full_name: name.trim(), name: name.trim(), role: "user" },
        },
      });
      if (signUpError) throw signUpError;
      if (!data.session) {
        setMailSent(true);
        return;
      }
      void fetch("/api/auth/post-login", { method: "POST", credentials: "same-origin" }).catch(() => {});
      router.replace(nextPath);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Hesap oluşturulamadı.";
      setError(
        message.toLowerCase().includes("already") ? "Bu e-posta ile daha önce hesap açılmış." : message,
      );
    } finally {
      setLoading(false);
    }
  }

  async function oauth(provider: "google" | "github") {
    setLoading(true);
    try {
      await signInWithOAuthProvider(provider, { callbackUrl: nextPath });
    } catch {
      setError(
        `${provider === "google" ? "Google" : "GitHub"} ile kayıt başlatılamadı. Lütfen tekrar deneyin.`,
      );
      setLoading(false);
    }
  }

  return (
    <main className="publish pub-auth">
      <div className="w-full max-w-md">
        <section>
          <Wordmark />
          <div className="text-center">
            <h1 className="text-2xl font-semibold">Ücretsiz Hesap Oluştur</h1>
            <p className="mt-2 text-sm font-semibold text-slate-500">
              İlk dinamik QR kodunuzu birkaç dakika içinde yayınlayın.
            </p>
          </div>

          {!hasSupabaseBrowserEnv() && (
            <p role="alert" className="pub-error">
              Kayıt hizmeti şu anda kullanılamıyor.{" "}
              <Link href="/" className="underline">
                Statik QR oluştur
              </Link>
            </p>
          )}
          {mailSent ? (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800">
              <CheckCircle2 size={20} />
              <p className="mt-3 font-semibold">E-postanızı doğrulayın</p>
              <p className="mt-1 text-sm font-semibold">
                Gönderdiğimiz bağlantıya tıkladıktan sonra giriş yapabilirsiniz.
              </p>
              <Link
                href={withNextParam("/login", nextPath)}
                className="mt-4 inline-flex font-semibold underline"
              >
                Giriş ekranına dön
              </Link>
            </div>
          ) : (
            <>
              {error && (
                <div className="mt-5 flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
                  <AlertCircle size={17} className="shrink-0" />
                  {error}
                </div>
              )}
              <form onSubmit={submit} className="mt-6">
                <fieldset disabled={!hasSupabaseBrowserEnv()} className="space-y-4">
                  <Field label="Ad Soyad">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      autoComplete="name"
                      className="signup-input"
                      placeholder="Adınız Soyadınız"
                    />
                  </Field>
                  <Field label="E-posta">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                      className="signup-input"
                      placeholder="ornek@sirket.com"
                    />
                  </Field>
                  <Field label="Şifre">
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                        className="signup-input pr-14"
                        placeholder="En az 8 karakter"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={showPassword ? "Şifreyi gizle" : "Şifreyi göster"}
                        aria-pressed={showPassword}
                        className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {password && (
                      <div className="mt-2">
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: strength.width, backgroundColor: strength.color }}
                          />
                        </div>
                        <p className="mt-1 text-xs font-bold" style={{ color: strength.color }}>
                          {strength.label} · {strength.hint}
                        </p>
                      </div>
                    )}
                  </Field>
                  <Field label="Şifre Tekrar">
                    <input
                      type="password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      required
                      autoComplete="new-password"
                      className={`signup-input ${confirm && confirm !== password ? "signup-input-error" : ""}`}
                      aria-invalid={Boolean(confirm && confirm !== password)}
                      aria-describedby={confirm && confirm !== password ? "signup-confirm-error" : undefined}
                    />
                    {confirm && confirm !== password && (
                      <p id="signup-confirm-error" className="mt-1 text-[12.5px] font-semibold text-red-600">
                        Şifreler eşleşmiyor.
                      </p>
                    )}
                  </Field>
                  <button
                    disabled={!hasSupabaseBrowserEnv() || loading}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1a1c19] text-sm font-semibold text-white transition hover:bg-[#333831] disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : (
                      <>
                        Hesap Oluştur <ArrowRight size={16} />
                      </>
                    )}
                  </button>
                </fieldset>
              </form>
              <div className="my-5 flex items-center gap-3 text-xs font-bold text-slate-400">
                <span className="h-px flex-1 bg-slate-200" />
                veya
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  onClick={() => void oauth("google")}
                  disabled={!hasSupabaseBrowserEnv() || loading}
                  className="h-11 rounded-xl border border-slate-200 text-sm font-semibold hover:bg-slate-50"
                >
                  Google ile Üye Ol
                </button>
                <button
                  onClick={() => void oauth("github")}
                  disabled={!hasSupabaseBrowserEnv() || loading}
                  className="h-11 rounded-xl border border-slate-200 text-sm font-semibold hover:bg-slate-50"
                >
                  GitHub ile Üye Ol
                </button>
              </div>
            </>
          )}
          <p className="mt-6 text-center text-sm font-semibold text-slate-500">
            Zaten hesabınız var mı?{" "}
            <Link
              href={withNextParam("/login", nextPath)}
              className="inline-flex min-h-11 items-center font-semibold text-[#315633]"
            >
              Giriş Yap
            </Link>
          </p>
          <p className="mt-5 text-center text-xs font-semibold leading-6 text-slate-500">
            Kayıt olarak{" "}
            <Link href="/terms" className="font-semibold text-[#315633]">
              Kullanım Şartları
            </Link>
            ,{" "}
            <Link href="/privacy" className="font-semibold text-[#315633]">
              Gizlilik Politikası
            </Link>{" "}
            ve{" "}
            <Link href="/cookie-policy" className="font-semibold text-[#315633]">
              Çerez Politikası
            </Link>{" "}
            metinlerini kabul etmiş olursunuz.
          </p>
        </section>
      </div>
      <style jsx>{`
        .signup-input {
          height: 44px;
          width: 100%;
          border-radius: 12px;
          border: 1px solid rgb(226 232 240);
          background: transparent;
          padding: 0 12px;
          font-size: 14px;
          outline: none;
        }
        .signup-input:focus {
          border-color: rgb(124 58 237);
          box-shadow: 0 0 0 3px rgb(124 58 237 / 0.12);
        }
        .signup-input-error {
          border-color: #ef4444;
        }
        :global(.dark) .signup-input {
          border-color: rgb(255 255 255 / 0.1);
          background: rgb(255 255 255 / 0.03);
          color: white;
        }
        :global(.dark) .signup-input-error {
          border-color: #ef4444;
        }
      `}</style>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}
