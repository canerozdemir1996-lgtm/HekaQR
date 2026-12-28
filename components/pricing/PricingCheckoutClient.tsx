"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Frame } from "@/components/landing/Frame";
import type { StandardCheckoutPlanKey } from "@/lib/billing/plans";
import { getCheckoutPlanMeta } from "@/lib/billing/plans";
import { findPricingPlan } from "@/lib/pricing";

export default function PricingCheckoutClient({ plan }: { plan: StandardCheckoutPlanKey }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const meta = getCheckoutPlanMeta(plan);
  const product = findPricingPlan(meta.plan);
  const yearly = meta.billing === "yearly";
  const total = product.price![meta.billing].TRY * (yearly ? 12 : 1);
  async function checkout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      if (res.status === 401) {
        router.push("/login?next=" + encodeURIComponent(location.pathname + location.search));
        return;
      }
      const json = await res.json();
      if (!res.ok || typeof json.url !== "string" || !json.url.startsWith("https://")) throw new Error();
      location.assign(json.url);
    } catch {
      setBusy(false);
      setError("Ödeme sayfası açılamadı. Lütfen tekrar dene.");
    }
  }

  return (
    <Frame active="pricing">
      <section className="pub-editor">
        <h1>{product.name.tr}</h1>
        <p className="pub-intro">
          {yearly ? "Yıllık" : "Aylık"} abonelik · {total.toLocaleString("tr-TR")} ₺
        </p>
        <p className="my-6">Ödeme sağlayıcısının sayfasında toplamı ve yenileme koşullarını kontrol et.</p>
        <button className="pub-btn ink" onClick={checkout} disabled={busy}>
          {busy ? "Hazırlanıyor…" : "Ödemeye geç"}
        </button>
        {error && (
          <p className="pub-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </Frame>
  );
}
