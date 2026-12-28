"use client";

import { useState } from "react";
import Link from "next/link";
import { Frame } from "@/components/landing/Frame";
import { PLAN_LIMITS } from "@/lib/plan-limits";
import { getPlanCheckoutHref, pricingPlans, type BillingCycle } from "@/lib/pricing";

export default function PricingPageClient({ available }: { available: string[] }) {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  return (
    <Frame active="pricing">
      <section className="pub-library">
        <h1>
          Planlar<span>.</span>
        </h1>
        <p className="pub-intro">
          Statik QR kodlar ücretsiz. Dinamik QR kod ve menü limitlerini ihtiyacına göre seç.
        </p>
        <div className="pub-tabs max-w-xs">
          <button aria-pressed={cycle === "monthly"} onClick={() => setCycle("monthly")}>
            Aylık
          </button>
          <button aria-pressed={cycle === "yearly"} onClick={() => setCycle("yearly")}>
            Yıllık
          </button>
        </div>
        <div className="pub-plans">
          {pricingPlans.map((plan) => {
            if (!plan.price || plan.key === "enterprise") return null;
            const limits = PLAN_LIMITS[plan.key];
            const amount = plan.price[cycle].TRY * (cycle === "yearly" ? 12 : 1);
            const free = plan.key === "free";
            const ready = available.includes(plan.key + "_" + cycle);
            return (
              <article className="pub-group" key={plan.key}>
                <h2>{plan.name.tr}</h2>
                <p>
                  <strong>{amount.toLocaleString("tr-TR")} ₺</strong> / {cycle === "yearly" ? "yıl" : "ay"}
                </p>
                <ul>
                  <li>{limits.max_qr} dinamik QR kod</li>
                  <li>Bu limit içinde {limits.max_menu_qr} QR menü</li>
                  <li>Aylık {limits.max_monthly_scans.toLocaleString("tr-TR")} tarama</li>
                </ul>
                <Link
                  className="pub-btn ink"
                  href={free ? "/register" : ready ? getPlanCheckoutHref(plan.key, cycle) : "/contact"}
                >
                  {free ? "Ücretsiz başla" : ready ? "Planı seç" : "Bilgi al"}
                </Link>
                {!free && !ready && <small>Bu plan için online ödeme kapalı.</small>}
              </article>
            );
          })}
        </div>
      </section>
    </Frame>
  );
}
