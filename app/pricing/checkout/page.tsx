import { redirect } from "next/navigation";
import PricingCheckoutClient from "@/components/pricing/PricingCheckoutClient";
import { buildNoIndexMetadata } from "@/lib/seo";
import { isStandardCheckoutPlanKey } from "@/lib/billing/plans";
import { isLemonCheckoutConfigured } from "@/lib/billing/lemon-squeezy";

export const metadata = buildNoIndexMetadata("Ödeme");

export default async function PricingCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; billing?: string }>;
}) {
  const { plan, billing } = await searchParams;
  const key = plan + "_" + billing;
  if (!isStandardCheckoutPlanKey(key) || !isLemonCheckoutConfigured(key)) redirect("/pricing");
  return <PricingCheckoutClient plan={key} />;
}
