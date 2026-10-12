/**
 * Spec v2 §7.2 T2 step 4 / §12 — when a client's comments reach the team by themselves (T2 "Reopen after new feedback"),
 * from the server's own `reopensAt`:
 * - the client review page (`/r/{slug}`) says it in the VIEWER'S own time zone: "Your notes will be sent to the team at
 *   08:35 (your time). Press Request changes to send now." A client abroad reads their own clock, not the agency's.
 * - staff pages say it in Vietnam time ("(Vietnam time)"), like every staff message — and the client emails, which the
 *   backend writes in Vietnam time too.
 * The date is added only when it isn't today in the zone shown.
 */
export const AGENCY_TIME_ZONE = "Asia/Ho_Chi_Minh"

function parse(value: string | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "2026-10-08" — the calendar day in `timeZone` (undefined = the browser's own), for "is it today there". */
function dayIn(date: Date, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

/**
 * "14:35" when `at` is today in `timeZone`, "14:35 on 9 Oct" on another day this year, "14:35 on 9 Jan 2027" in another
 * year. `timeZone` undefined = the browser's own zone. Null for an unreadable value.
 */
function formatTimeIn(at: string | Date, now: Date, timeZone: string | undefined): string | null {
  const date = parse(at)
  if (!date) return null
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)
  const day = dayIn(date, timeZone)
  const today = dayIn(now, timeZone)
  if (day === today) return time
  const sameYear = day.slice(0, 4) === today.slice(0, 4)
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date)
  return `${time} on ${dateLabel}`
}

/** A moment in Vietnam time, for staff: "14:35" today there, else "14:35 on 9 Oct" / "14:35 on 9 Jan 2027". */
export function formatAgencyTime(at: string | Date, now: Date = new Date()): string | null {
  return formatTimeIn(at, now, AGENCY_TIME_ZONE)
}

/**
 * A moment in the viewer's own time zone, for a client: "08:35" today on their clock, else "08:35 on 9 Oct" /
 * "08:35 on 9 Jan 2027". `timeZone` is for tests; the page leaves it out (the browser's zone).
 */
export function formatViewerTime(at: string | Date, now: Date = new Date(), timeZone?: string): string | null {
  return formatTimeIn(at, now, timeZone)
}

/**
 * The line under the client's review header while T2 holds their notes, in their own time zone — or null when there is
 * nothing to say: no time (T2 off, nothing waiting, or they already decided), an unreadable one, or one already passed.
 */
export function reopenNoticeText(
  reopensAt: string | null | undefined,
  now: Date = new Date(),
  timeZone?: string
): string | null {
  if (!isReopenPending(reopensAt, now) || !reopensAt) return null
  const when = formatViewerTime(reopensAt, now, timeZone)
  return when ? `Your notes will be sent to the team at ${when} (your time). Press Request changes to send now.` : null
}

/** T2 — is the time the client's notes go to the team still ahead? False for none, an unreadable time or a past one. */
export function isReopenPending(reopensAt: string | Date | null | undefined, now: Date = new Date()): boolean {
  if (!reopensAt) return false
  const date = parse(reopensAt)
  return !!date && date.getTime() > now.getTime()
}
