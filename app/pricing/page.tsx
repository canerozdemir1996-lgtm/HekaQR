import { transferConfig } from "@/lib/billing/transfer-config";
import PricingPageClient from "@/components/pricing/PricingPageClient";
import { buildPageMetadata } from "@/lib/seo";
import { CHECKOUT_PLAN_KEYS, isStandardCheckoutPlanKey } from "@/lib/billing/plans";
import { isLemonCheckoutConfigured } from "@/lib/billing/lemon-squeezy";

export const dynamic = "force-dynamic";
export const metadata = buildPageMetadata({
  title: "QR kod, kartvizit ve menü fiyatları",
  description: "Dinamik QR, kartvizit, menü, klasör, toplu oluşturma ve API limitlerini karşılaştırın.",
  path: "/pricing",
});

export default function PricingPage() {
  const available = CHECKOUT_PLAN_KEYS.filter(isStandardCheckoutPlanKey).filter((plan) =>
    isLemonCheckoutConfigured(plan),
  );
  return <PricingPageClient available={available} transfer={!!transferConfig()} />;
}
