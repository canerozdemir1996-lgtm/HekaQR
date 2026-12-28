import { sbAdmin } from "@/lib/server/api-helpers";
import {
  findCheckoutPlanKeyByVariantId,
  getCheckoutPlanMeta,
  isCheckoutPlanKey,
  type CheckoutPlanKey,
} from "@/lib/billing/plans";
import type { BillingCycle, PlanKey } from "@/lib/pricing";
import type { EnterpriseLimitsSnapshot } from "@/lib/plan-limits";
import {
  normalizeLemonStatus,
  resolvePlanExpiresAt,
  type InternalSubscriptionStatus,
} from "@/lib/billing/subscription-state";

export { normalizeLemonStatus, resolvePlanExpiresAt } from "@/lib/billing/subscription-state";
export type { InternalSubscriptionStatus } from "@/lib/billing/subscription-state";

export function resolveCheckoutPlanKey(input: {
  explicitPlanKey?: string | null;
  variantId?: string | number | null;
  existingPlanKey?: string | null;
}): CheckoutPlanKey | null {
  // Checkout metadata can outlive a plan change. Only the billed variant determines new access.
  if (input.variantId != null) return findCheckoutPlanKeyByVariantId(input.variantId);
  return isCheckoutPlanKey(input.existingPlanKey) ? input.existingPlanKey : null;
}

export function planFromCheckoutKey(planKey: CheckoutPlanKey | null): {
  currentPlan: PlanKey;
  billingCycle: BillingCycle;
} {
  if (!planKey) {
    return { currentPlan: "free", billingCycle: "monthly" };
  }
  const meta = getCheckoutPlanMeta(planKey);
  return {
    currentPlan: meta.plan,
    billingCycle: meta.billing,
  };
}

export async function getLatestSubscriptionForUser(userId: string) {
  const { data, error } = await sbAdmin()
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", "lemon_squeezy")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

export async function upsertSubscriptionRecord(input: {
  userId: string;
  providerSubscriptionId: string;
  providerCustomerId?: string | null;
  providerOrderId?: string | null;
  providerProductId?: string | null;
  providerVariantId?: string | null;
  explicitPlanKey?: string | null;
  status: InternalSubscriptionStatus;
  renewsAt?: string | null;
  endsAt?: string | null;
  trialEndsAt?: string | null;
  cancelledAt?: string | null;
  amount?: number | null;
  currency?: string | null;
  cardBrand?: string | null;
  cardLastFour?: string | null;
  paymentProcessor?: string | null;
  pause?: Record<string, unknown> | null;
  updatePaymentMethodUrl?: string | null;
  customerPortalUrl?: string | null;
  providerCreatedAt?: string | null;
  providerUpdatedAt?: string | null;
  testMode?: boolean | null;
  // Enterprise-only: the paid slider configuration to snapshot onto the user.
  // Applied to user_settings ONLY when the resolved plan is enterprise; ignored
  // otherwise so Starter/Pro/VIP rows are never touched by it.
  enterpriseLimits?: EnterpriseLimitsSnapshot | null;
}) {
  const sb = sbAdmin();
  const { data: existing, error: existingError } = await sb
    .from("subscriptions")
    .select("id, user_id, plan_key, amount, currency, provider_updated_at")
    .eq("provider", "lemon_squeezy")
    .eq("provider_subscription_id", input.providerSubscriptionId)
    .maybeSingle();

  if (existingError) {
    throw new Error(existingError.message);
  }

  if (existing?.user_id && existing.user_id !== input.userId) throw new Error("Subscription owner mismatch.");
  if (existing?.provider_updated_at && (!input.providerUpdatedAt || Date.parse(existing.provider_updated_at) > Date.parse(input.providerUpdatedAt))) return;

  const checkoutPlanKey = resolveCheckoutPlanKey({
    explicitPlanKey: input.explicitPlanKey,
    variantId: input.providerVariantId,
    existingPlanKey: existing?.plan_key as string | null | undefined,
  });

  if (!checkoutPlanKey) {
    throw new Error("Billing plan could not be resolved from Lemon Squeezy payload.");
  }

  const { currentPlan, billingCycle } = planFromCheckoutKey(checkoutPlanKey);
  const planExpiresAt = resolvePlanExpiresAt({
    status: input.status,
    renewsAt: input.renewsAt,
    endsAt: input.endsAt,
    trialEndsAt: input.trialEndsAt,
  });

  const subscriptionRow = {
    user_id: input.userId || existing?.user_id,
    provider: "lemon_squeezy",
    provider_subscription_id: input.providerSubscriptionId,
    provider_customer_id: input.providerCustomerId ?? null,
    provider_order_id: input.providerOrderId ?? null,
    provider_product_id: input.providerProductId ?? null,
    provider_variant_id: input.providerVariantId ?? null,
    plan_key: checkoutPlanKey,
    status: input.status,
    billing_interval: billingCycle,
    currency: input.currency ?? existing?.currency ?? null,
    amount: input.amount ?? existing?.amount ?? null,
    renews_at: input.renewsAt ?? null,
    ends_at: input.endsAt ?? null,
    trial_ends_at: input.trialEndsAt ?? null,
    cancelled_at: input.cancelledAt ?? null,
    provider_created_at: input.providerCreatedAt ?? null,
    provider_updated_at: input.providerUpdatedAt ?? null,
    card_brand: input.cardBrand ?? null,
    card_last_four: input.cardLastFour ?? null,
    payment_processor: input.paymentProcessor ?? null,
    pause: input.pause ?? null,
    update_payment_method_url: input.updatePaymentMethodUrl ?? null,
    customer_portal_url: input.customerPortalUrl ?? null,
    test_mode: Boolean(input.testMode),
    updated_at: new Date().toISOString(),
  };

  const { error: subscriptionError } = await sb
    .from("subscriptions")
    .upsert(subscriptionRow, { onConflict: "provider,provider_subscription_id" });

  if (subscriptionError) {
    throw new Error(subscriptionError.message);
  }

  const settingsRow: Record<string, unknown> = {
    user_id: input.userId,
    current_plan: currentPlan,
    billing_cycle: billingCycle,
    subscription_status: input.status,
    plan_expires_at: planExpiresAt,
    updated_at: new Date().toISOString(),
  };

  // Only stamp the Enterprise snapshot when this activation actually resolves to
  // the enterprise plan and a fresh snapshot was supplied. On renewals/other
  // events (no snapshot) the column is left untouched so it isn't wiped.
  if (currentPlan === "enterprise" && input.enterpriseLimits) {
    settingsRow.enterprise_limits = input.enterpriseLimits;
  }

  const { error: settingsError } = await sb
    .from("user_settings")
    .upsert(settingsRow, { onConflict: "user_id" });

  if (settingsError) {
    throw new Error(settingsError.message);
  }

  // Do not deactivate existing printed/dynamic QR codes on downgrade. Mark
  // only excess dynamic records read-only so redirects keep working.
  const { error: readOnlyError } = await sb.rpc("refresh_qr_read_only_for_user", {
    p_user_id: input.userId,
  });
  if (readOnlyError) {
    throw new Error(readOnlyError.message);
  }

  return {
    currentPlan,
    billingCycle,
    status: input.status,
    planExpiresAt,
    checkoutPlanKey,
  };
}

export async function upsertPaymentHistoryRecord(input: {
  userId: string | null;
  providerInvoiceId: string;
  providerSubscriptionId: string;
  status: string;
  amount?: number | null;
  currency?: string | null;
  billedAt?: string | null;
  invoiceUrl?: string | null;
}) {
  const sb = sbAdmin();
  const { error } = await sb
    .from("billing_payment_history")
    .upsert(
      {
        user_id: input.userId,
        provider: "lemon_squeezy",
        provider_invoice_id: input.providerInvoiceId,
        provider_subscription_id: input.providerSubscriptionId,
        status: input.status,
        amount: input.amount ?? null,
        currency: input.currency ?? null,
        billed_at: input.billedAt ?? null,
        invoice_url: input.invoiceUrl ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "provider,provider_invoice_id" },
    );

  if (error) {
    throw new Error(error.message);
  }
}
