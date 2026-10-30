import { updateMyTimeZone } from "@/lib/api"
import type { UserResponse } from "@/lib/api"
import { canonicalTimeZone, isValidTimeZone, sameTimeZone, viewerTimeZone } from "@/lib/deadline"

/**
 * The account's time zone (V103 `user.timeZone`) — the zone the server writes deadline notices, e-mails and exports in.
 * The web keeps it equal to the browser's zone: once per app start, when they differ, it sends `PATCH /users/me` with
 * ONLY `{ timeZone }` (merged by the server; nickname and phone stay).
 *
 * A zone picked by hand on the profile page stops that. The API has no field for "picked by hand", so the choice is kept
 * in this browser's localStorage, per account (`hustlytasker:time-zone-manual:<userId>`): another browser of the same
 * person still syncs to its own zone.
 */

const MANUAL_KEY_PREFIX = "hustlytasker:time-zone-manual:"

function manualKey(userId: string) {
  return `${MANUAL_KEY_PREFIX}${userId}`
}

/** Did this person pick their zone by hand in this browser? */
export function isTimeZoneManual(userId: string): boolean {
  try {
    return localStorage.getItem(manualKey(userId)) === "1"
  } catch {
    return false
  }
}

/** Remember (or forget) that the zone was picked by hand, so the automatic sync leaves it alone. */
export function setTimeZoneManual(userId: string, manual: boolean): void {
  try {
    if (manual) localStorage.setItem(manualKey(userId), "1")
    else localStorage.removeItem(manualKey(userId))
  } catch {
    // Storage blocked: the choice still holds on the server until the next app start syncs it back.
  }
}

/**
 * The zone to send, or null when nothing should be sent: no user, an API before V103 (no `timeZone` field at all), an
 * impersonation (the zone is the real person's, not the admin's browser), a zone picked by hand, or already the same.
 */
export function timeZoneToSync(user: UserResponse | null, browserZone: string = viewerTimeZone()): string | null {
  if (!user || !("timeZone" in user) || user.impersonator) return null
  if (isTimeZoneManual(user.id)) return null
  if (user.timeZone && sameTimeZone(user.timeZone, browserZone)) return null
  return browserZone
}

/** Accounts already synced (or being synced) in this app session — the sync runs once, not on every user refresh. */
const syncedThisSession = new Set<string>()

/**
 * Once per app session per account: sends the browser's zone when it differs. Resolves to the updated user, or null when
 * nothing was sent or the call failed (it is retried at the next app start; nothing on screen depends on it).
 */
export async function syncTimeZoneOnce(
  user: UserResponse | null,
  browserZone: string = viewerTimeZone()
): Promise<UserResponse | null> {
  if (!user || syncedThisSession.has(user.id)) return null
  const zone = timeZoneToSync(user, browserZone)
  if (!zone) return null
  syncedThisSession.add(user.id)
  try {
    const { data } = await updateMyTimeZone({ timeZone: zone })
    return data
  } catch {
    return null
  }
}

/** For tests: forget which accounts were synced. */
export function resetTimeZoneSyncForTests(): void {
  syncedThisSession.clear()
}

/**
 * Every IANA zone the browser knows, sorted, with `include` (the current value) added when the list lacks it — browsers
 * differ on aliases ("Asia/Saigon" vs "Asia/Ho_Chi_Minh"). A short fallback list for browsers without
 * `Intl.supportedValuesOf`.
 */
export function timeZoneOptions(include: readonly (string | null | undefined)[] = []): string[] {
  let zones: string[]
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf
    zones = supported ? [...supported("timeZone")] : []
  } catch {
    zones = []
  }
  if (zones.length === 0) {
    zones = [
      "UTC",
      "Asia/Ho_Chi_Minh",
      "Asia/Bangkok",
      "Asia/Singapore",
      "Asia/Tokyo",
      "Australia/Sydney",
      "Europe/London",
      "Europe/Paris",
      "America/New_York",
      "America/Chicago",
      "America/Los_Angeles",
    ]
  }
  const seen = new Set(zones.map(canonicalTimeZone))
  for (const zone of include) {
    if (isValidTimeZone(zone) && !zones.includes(zone) && !seen.has(canonicalTimeZone(zone))) {
      zones.push(zone)
      seen.add(canonicalTimeZone(zone))
    }
  }
  return zones.sort((a, b) => a.localeCompare(b))
}
