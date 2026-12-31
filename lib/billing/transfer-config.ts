import { findPricingPlan } from "@/lib/pricing";

// Keep the bank details on the server. Public pages only get availability.
export function transferConfig(env: NodeJS.ProcessEnv = process.env) {
  const iban = env.TRANSFER_IBAN?.replace(/\s/g, "").toUpperCase() || "";
  const recipient = env.TRANSFER_RECIPIENT?.trim();
  const amount = findPricingPlan("starter").price?.monthly.TRY;
  if (!recipient || !amount || !/^TR\d{24}$/.test(iban) ||
    BigInt(iban.slice(4) + "2927" + iban.slice(2, 4)) % BigInt(97) !== BigInt(1)) return null;
  return {iban, recipient, amount};
}
