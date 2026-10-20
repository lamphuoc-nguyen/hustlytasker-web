import { canSeeMoney } from "@/lib/access"
import type { MyAccessResponse, ProfileRole } from "@/lib/api"

/** `true` = Salary reader, `false` = not one (gets My pay), `"unknown"` = not decided yet (still loading, or unreadable). */
export type PayrollReadAccess = boolean | "unknown"

/**
 * Who reads the full Salary page (owner decision D2, plan §8.1). Mirrors the server's
 * `API:payroll/util/PayrollAccessGuard.java` `requirePayrollReader` / `canReadPayroll`: the caller is an OWNER or ADMIN of
 * the agency (Profile) **and** their effective `VIEW_MONEY` on the active board is WORKSPACE (`canSeeMoney`). Both halves
 * come from what the API sent (`getMyProfiles` role, `GET …/me/access`); this adds no rule of its own.
 *
 * - A known non-admin agency role is `false` right away: no Money grant can make them a reader.
 * - An unknown agency role, or an admin whose access hasn't arrived (loading, or the read failed), is `"unknown"`, so the
 *   page shows neither view until it knows (plan §2.3: never show a reader's view first).
 */
export function canReadPayroll({
  profileRole,
  access,
}: {
  profileRole: ProfileRole | null | undefined
  access: MyAccessResponse | null | undefined
}): PayrollReadAccess {
  if (profileRole == null) return "unknown"
  if (profileRole !== "OWNER" && profileRole !== "ADMIN") return false
  if (!access) return "unknown"
  return canSeeMoney(access)
}
