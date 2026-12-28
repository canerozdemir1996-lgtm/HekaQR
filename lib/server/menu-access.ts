import { isUnlockCookieValid, unlockCookieName } from "@/lib/qrPasswordGate";
import { resolveVerifiedDomainOwnerId } from "@/lib/domains/resolveDomainOwner";
import { sbAdmin } from "@/lib/server/api-helpers";

type AccessRow = {
  short_slug: string;
  user_id: string;
  is_active: boolean;
  expires_at: string | null;
  password: string | null;
};

export async function menuAccess(
  row: AccessRow,
  host: string | null,
  cookies: { get(name: string): { value: string } | undefined },
) {
  const owner = await resolveVerifiedDomainOwnerId(host, sbAdmin());
  if (owner && owner !== row.user_id) return "missing";
  if (!row.is_active) return "inactive";
  if (row.expires_at && !(Date.parse(row.expires_at) > Date.now())) return "expired";
  if (
    row.password &&
    !isUnlockCookieValid(row.short_slug, row.password, cookies.get(unlockCookieName(row.short_slug))?.value)
  )
    return "protected";
  return "allowed";
}
