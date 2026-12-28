"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  COOKIE_CONSENT_EVENT,
  COOKIE_CONSENT_STORAGE_KEY,
  parseCookieChoice,
  type CookieChoice,
} from "@/lib/cookie-consent";

export default function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const pathname = usePathname();
  const en = pathname === "/en";

  useEffect(() => {
    let shouldShow = true;
    try {
      const stored = parseCookieChoice(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY));
      shouldShow = !stored;
    } catch {
      shouldShow = true;
    }

    const timer = window.setTimeout(() => setVisible(shouldShow), 0);
    return () => window.clearTimeout(timer);
  }, []);

  function saveChoice(choice: CookieChoice) {
    try {
      window.localStorage.setItem(
        COOKIE_CONSENT_STORAGE_KEY,
        JSON.stringify({ choice, savedAt: new Date().toISOString() }),
      );
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent<CookieChoice>(COOKIE_CONSENT_EVENT, { detail: choice }));
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <aside aria-label={en ? "Cookies" : "Çerez tercihleri"} className="pub-consent">
      <p>{en ? "We use analytics cookies with your consent." : "Analiz çerezlerini izninle kullanıyoruz."} <Link href="/cookie-policy">{en ? "Details" : "Detaylar"}</Link></p>
      <button onClick={() => saveChoice("necessary")}>{en ? "Necessary only" : "Sadece gerekli"}</button>
      <button onClick={() => saveChoice("accepted")}>{en ? "Accept" : "Kabul et"}</button>
    </aside>
  );
}
