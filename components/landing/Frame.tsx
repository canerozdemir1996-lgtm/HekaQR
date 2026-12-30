"use client";

import Link from "next/link";
import { useSession } from "@/hooks/useSupabaseSession";
import { ArrowUpRight } from "lucide-react";

export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="QR Publish">
      <svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden>
        <path
          fillRule="evenodd"
          d="M0 0h14v14H0zM4 4v6h6V4zM18 0h14v14H18zM22 4v6h6V4zM0 18h14v14H0zM4 22v6h6v-6z"
        />
        <path d="M18 18h6v6h-6zM26 18h6v9h-5v5h-9v-5h8z" />
      </svg>
      QR Publish
    </Link>
  );
}

export function Frame({
  children,
  active,
  en = false,
}: {
  children: React.ReactNode;
  active: "qr" | "card" | "menu" | "pricing";
  en?: boolean;
}) {
  const {data} = useSession();
  const home = en ? "/en" : "/";
  return (
    <div className="publish" lang={en ? "en" : "tr"}>
      <header className="pub-header">
        <div className="pub-wrap">
          <Wordmark />
          <nav aria-label={en ? "Main" : "Ana menü"}>
            <Link href={home} aria-current={active === "qr" ? "page" : undefined}>
              {en ? "QR generator" : "QR oluştur"}
            </Link>
            <Link href="/kartvizit" aria-current={active === "card" ? "page" : undefined}>
              {en ? "Contact card" : "Kartvizit"}
            </Link>
            <Link href="/qr-menu" aria-current={active === "menu" ? "page" : undefined}>
              {en ? "QR menu" : "QR menü"}
            </Link>
            <Link href="/pricing" aria-current={active === "pricing" ? "page" : undefined}>
              {en ? "Pricing" : "Fiyatlar"}
            </Link>
          </nav>
          <div className="pub-actions">
            {data?.user ? <Link className="pub-btn ink" href="/dashboard?codes=1">{en ? "My codes" : "Kodlarım"} <ArrowUpRight size={17}/></Link> : <>
            <Link href="/login">{en ? "Sign in" : "Giriş yap"}</Link>
            <Link className="pub-btn ink" href="/register">
              {en ? "Register" : "Üye ol"} <ArrowUpRight size={17} />
            </Link>
            </>}
          </div>
        </div>
      </header>
      <main className="pub-wrap">{children}</main>
      <footer className="pub-wrap pub-footer">
        <span>© QR Publish</span>
        <Link href="/contact">{en ? "Contact" : "İletişim"}</Link>
        <Link href="/privacy-policy">{en ? "Privacy" : "Gizlilik"}</Link>
        <Link href="/terms">{en ? "Terms" : "Kullanım koşulları"}</Link>
        <Link href="/cookie-policy">{en ? "Cookies" : "Çerezler"}</Link>
        <Link href={en ? "/" : "/en"}>{en ? "Türkçe" : "English"}</Link>
      </footer>
    </div>
  );
}
