import PricingPageClient from "@/components/pricing/PricingPageClient";
import { buildPageMetadata } from "@/lib/seo";
import { CHECKOUT_PLAN_KEYS, isStandardCheckoutPlanKey } from "@/lib/billing/plans";
import { isLemonCheckoutConfigured } from "@/lib/billing/lemon-squeezy";

export const dynamic = "force-dynamic";
export const metadata = buildPageMetadata({
  title: "QR kod ve menü fiyatları",
  description: "QR kod ve restoran menüsü limitlerini karşılaştırın.",
  path: "/pricing",
});

export default function PricingPage() {
  const available = CHECKOUT_PLAN_KEYS.filter(isStandardCheckoutPlanKey).filter((plan) =>
    isLemonCheckoutConfigured(plan),
  );
  return <PricingPageClient available={available} />;
}
