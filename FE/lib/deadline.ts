/**
 * Task deadlines in each person's own time zone (owner decision 2026-10-28, API contract V103).
 *
 * A deadline is an absolute moment. Whoever sets it picks a day (and maybe a time) in their own browser zone; everyone
 * reads it converted to theirs. "All day" is the end of that day in the setter's zone, and is always shown as that date,
 * never shifted into the viewer's zone.
 *
 * The API sends a deadline as `deadline` (ISO instant with `Z`) + `deadlineAllDay` + `deadlineTimeZone` (+ `deadlineDate`,
 * the date in that zone). Servers before V103 — and data cached from them — send a zone-less Vietnam wall time where
 * `T00:00:00` means the whole day; `readDeadline` understands both.
 *
 * Writes use the new forms (`deadlineDate` + `deadlineAllDay` + `deadlineTimeZone`, or an instant with its offset +
 * `deadlineTimeZone`) once a response showed the new API is live (contract §6, rollout step 3); until then the legacy
 * zone-less Vietnam wall time, which both API versions read the same way.
 *
 * Every zone argument defaults to the viewer's browser zone, so tests and callers can pin one explicitly.
 */

/** The zone every deadline was stored in before V103, and the one a zone-less (legacy) value is read in. */
export const LEGACY_DEADLINE_ZONE = "Asia/Ho_Chi_Minh"

/** The deadline fields a task, calendar item, portal task or pay item may carry. Only `deadline` exists before V103. */
export interface DeadlineFields {
  deadline?: string | null
  deadlineAllDay?: boolean | null
  deadlineTimeZone?: string | null
  deadlineDate?: string | null
}

/** A deadline as an object with its fields, or just the `deadline` string (legacy callers, request desired dates). */
export type DeadlineSource = DeadlineFields | string | null | undefined

/** A deadline read from the API, in any shape. */
export interface Deadline {
  /** The due moment. All day: 23:59:59 of `date` in `timeZone`. */
  instant: Date
  allDay: boolean
  /** The IANA zone it was set in. */
  timeZone: string
  /** Its calendar date in `timeZone` — for an all-day deadline, THE date the person picked. */
  date: string
  /** Read from a zone-less (pre-V103) value. */
  legacy: boolean
}

/** What a deadline input holds: "yyyy-MM-dd" and "HH:mm", the time "" meaning all day. */
export interface DeadlineInputs {
  date: string
  time: string
}

/** The deadline part of a create / update / bulk request (contract §2). */
export interface DeadlineWrite {
  deadline?: string
  deadlineDate?: string
  deadlineAllDay?: boolean
  deadlineTimeZone?: string
}

/* ---- Zones ---- */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

const partsFormatters = new Map<string, Intl.DateTimeFormat>()

function partsFormatter(zone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
    partsFormatters.set(zone, formatter)
  }
  return formatter
}

/** Is this an IANA zone the browser knows? */
export function isValidTimeZone(zone: string | null | undefined): zone is string {
  if (!zone) return false
  try {
    partsFormatter(zone)
    return true
  } catch {
    return false
  }
}

/** The viewer's browser time zone ("Europe/London"); "UTC" when the browser won't say. */
export function viewerTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return isValidTimeZone(zone) ? zone : "UTC"
  } catch {
    return "UTC"
  }
}

/** The browser's own name for a zone, so aliases compare equal ("Asia/Saigon" and "Asia/Ho_Chi_Minh"). */
export function canonicalTimeZone(zone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone
  } catch {
    return zone
  }
}

/** Same zone, aliases included. */
export function sameTimeZone(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false
  return a === b || canonicalTimeZone(a) === canonicalTimeZone(b)
}

interface WallTime {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function wallTime(instant: Date, zone: string): WallTime {
  const out: Record<string, number> = {}
  for (const part of partsFormatter(zone).formatToParts(instant)) {
    if (part.type !== "literal") out[part.type] = Number(part.value)
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    // Some engines write midnight as 24 even with h23.
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second,
  }
}

function pad(n: number): string {
  return String(n).padStart(2, "0")
}

/** Minutes the zone is ahead of UTC at that moment (+420 for Vietnam, +60 for London in summer). */
export function zoneOffsetMinutes(instant: Date, zone: string): number {
  const w = wallTime(instant, zone)
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second)
  const whole = Math.floor(instant.getTime() / 1000) * 1000
  return Math.round((asUtc - whole) / 60000)
}

/** "GMT+7", "GMT+5:30", "GMT-4", "GMT" — the short label the API's notices use too. */
export function offsetLabel(zone: string, at: Date = new Date()): string {
  const minutes = zoneOffsetMinutes(at, zone)
  if (minutes === 0) return "GMT"
  const sign = minutes > 0 ? "+" : "-"
  const abs = Math.abs(minutes)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return `GMT${sign}${h}${m ? `:${pad(m)}` : ""}`
}

/** "Asia/Ho_Chi_Minh, GMT+7" — a zone named for people to recognise. */
export function describeTimeZone(zone: string, at: Date = new Date()): string {
  return `${zone}, ${offsetLabel(zone, at)}`
}

function isoOffset(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+"
  const abs = Math.abs(minutes)
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** "yyyy-MM-dd" of that moment in the zone. */
export function dateInZone(instant: Date, zone: string = viewerTimeZone()): string {
  const w = wallTime(instant, zone)
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`
}

/** "HH:mm" of that moment in the zone. */
export function timeInZone(instant: Date, zone: string = viewerTimeZone()): string {
  const w = wallTime(instant, zone)
  return `${pad(w.hour)}:${pad(w.minute)}`
}

/**
 * The moment a wall time names in a zone ("2026-10-29", "18:00", "Europe/London" → 17:00Z). A time skipped by a
 * daylight-saving jump lands just after it, as most calendars do.
 */
export function zonedWallTimeToInstant(date: string, time: string, zone: string): Date {
  const [y, mo, d] = date.split("-").map(Number)
  const [h, mi, s] = time.split(":").map(Number)
  const asUtc = Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0)
  const first = zoneOffsetMinutes(new Date(asUtc), zone)
  let instant = asUtc - first * 60000
  const second = zoneOffsetMinutes(new Date(instant), zone)
  if (second !== first) instant = asUtc - second * 60000
  return new Date(instant)
}

/** Today's date in the zone. */
export function todayInZone(zone: string = viewerTimeZone(), now: Date = new Date()): string {
  return dateInZone(now, zone)
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const next = new Date(Date.UTC(y, m - 1, d + days))
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`
}

/** The last second of a day in a zone — when an all-day deadline is due. */
function endOfDay(date: string, zone: string): Date {
  return zonedWallTimeToInstant(date, "23:59:59", zone)
}

/** The first moment of a day in a zone (its local midnight). */
export function startOfDayInZone(date: string, zone: string = viewerTimeZone()): Date {
  return zonedWallTimeToInstant(date, "00:00", zone)
}

/** The first moment of the following day in a zone. */
export function startOfNextDayInZone(date: string, zone: string = viewerTimeZone()): Date {
  return zonedWallTimeToInstant(addDays(date, 1), "00:00", zone)
}

/* ---- Reading ---- */

/** yyyy-MM-dd, optional THH:mm[:ss[.fff]], optional Z / ±HH:mm. */
const DEADLINE_RE = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/i

function fieldsOf(source: DeadlineSource): DeadlineFields {
  if (!source) return {}
  return typeof source === "string" ? { deadline: source } : source
}

/**
 * A deadline from the API in either shape, or null for none (or one this can't read).
 * - New (V103): `deadline` is an instant with `Z`/offset; `deadlineAllDay` and `deadlineDate`/`deadlineTimeZone` say
 *   how it was set.
 * - Legacy: a zone-less Vietnam wall time; `T00:00:00` (or a bare date) is the whole day in Vietnam.
 */
export function readDeadline(source: DeadlineSource): Deadline | null {
  const fields = fieldsOf(source)
  const raw = fields.deadline?.trim()
  const zoneField = isValidTimeZone(fields.deadlineTimeZone) ? fields.deadlineTimeZone : null

  // `deadline: null` is no deadline (contract §1), whatever the other fields say.
  if (!raw) return null

  const match = DEADLINE_RE.exec(raw)
  if (!match) return null
  const [, date, hh, mm, ss, zonePart] = match

  if (zonePart) {
    const instant = new Date(raw)
    if (Number.isNaN(instant.getTime())) return null
    const zone = zoneField ?? LEGACY_DEADLINE_ZONE
    const allDay = fields.deadlineAllDay === true
    const ownDate = fields.deadlineDate && DATE_RE.test(fields.deadlineDate) ? fields.deadlineDate : dateInZone(instant, zone)
    return { instant, allDay, timeZone: zone, date: ownDate, legacy: false }
  }

  // Legacy zone-less value: Vietnam wall time (or the zone named beside it), T00:00:00 = the whole day.
  const zone = zoneField ?? LEGACY_DEADLINE_ZONE
  const midnight = !hh || (hh === "00" && mm === "00" && (!ss || ss === "00"))
  const allDay = fields.deadlineAllDay === false ? false : fields.deadlineAllDay === true || midnight
  if (allDay) return { instant: endOfDay(date, zone), allDay: true, timeZone: zone, date, legacy: true }
  const instant = zonedWallTimeToInstant(date, `${hh}:${mm}:${ss ?? "00"}`, zone)
  if (Number.isNaN(instant.getTime())) return null
  return { instant, allDay: false, timeZone: zone, date, legacy: true }
}

/** Does it have a deadline at all (in a shape this reads)? */
export function hasDeadline(source: DeadlineSource): boolean {
  return readDeadline(source) !== null
}

/** The due moment in milliseconds — for sorting; null without a deadline. */
export function deadlineTime(source: DeadlineSource): number | null {
  return readDeadline(source)?.instant.getTime() ?? null
}

/** Sorts by the due moment, a task without a deadline last either way. Negative / zero / positive like `localeCompare`. */
export function compareDeadlines(a: DeadlineSource, b: DeadlineSource): number {
  const ta = deadlineTime(a)
  const tb = deadlineTime(b)
  if (ta === null) return tb === null ? 0 : 1
  if (tb === null) return -1
  return ta - tb
}

/** Has the due moment gone? (All day: past the end of that day in its own zone.) */
export function isDeadlinePast(source: DeadlineSource, now: Date = new Date()): boolean {
  const d = readDeadline(source)
  return !!d && d.instant.getTime() < now.getTime()
}

/** Was it set in a zone whose clock differs from the viewer's at that moment? */
export function isForeignZone(deadline: Deadline, zone: string = viewerTimeZone()): boolean {
  if (sameTimeZone(deadline.timeZone, zone)) return false
  return zoneOffsetMinutes(deadline.instant, deadline.timeZone) !== zoneOffsetMinutes(deadline.instant, zone)
}

/**
 * The calendar day a deadline belongs to for the viewer: an all-day deadline's own date (never shifted), a timed one's
 * date in the viewer's zone.
 */
export function deadlineDay(source: DeadlineSource, zone: string = viewerTimeZone()): string | null {
  const d = readDeadline(source)
  if (!d) return null
  return d.allDay ? d.date : dateInZone(d.instant, zone)
}

/** What the picker opens on: the all-day date with no time, or the moment in the viewer's zone. */
export function deadlineInputs(source: DeadlineSource, zone: string = viewerTimeZone()): DeadlineInputs | null {
  const d = readDeadline(source)
  if (!d) return null
  return d.allDay ? { date: d.date, time: "" } : { date: dateInZone(d.instant, zone), time: timeInZone(d.instant, zone) }
}

/* ---- Formatting ---- */

function dayParts(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number)
  return { y, m, d }
}

export interface FormatDeadlineOptions {
  /** Zone to show it in — the viewer's by default. */
  zone?: string
  /** Name the zone when it helps: the viewer's offset on a deadline set elsewhere, the setter's zone on an all-day one. */
  zoneHint?: boolean
}

/**
 * "9 Oct 2026, 18:00" in the viewer's zone, or "9 Oct 2026" for an all-day deadline (its own date). With `zoneHint`,
 * a deadline set in another zone reads "9 Oct 2026, 18:00 GMT+7" / "9 Oct 2026 (Europe/London)" — the server's notices
 * write them the same way.
 */
export function formatDeadline(source: DeadlineSource, options: FormatDeadlineOptions = {}): string {
  const d = readDeadline(source)
  if (!d) return "No deadline"
  const zone = options.zone ?? viewerTimeZone()
  const foreign = options.zoneHint && isForeignZone(d, zone)
  if (d.allDay) {
    const { y, m, d: day } = dayParts(d.date)
    const text = `${day} ${MONTHS[m - 1] ?? ""} ${y}`
    return foreign ? `${text} (${d.timeZone})` : text
  }
  const w = wallTime(d.instant, zone)
  const text = `${w.day} ${MONTHS[w.month - 1] ?? ""} ${w.year}, ${pad(w.hour)}:${pad(w.minute)}`
  return foreign ? `${text} ${offsetLabel(zone, d.instant)}` : text
}

/**
 * The short label the task list, the board and the phone line use: "Oct 29" for an all-day deadline, "Oct 29, 18:00"
 * for a timed one in the viewer's zone. Null without a deadline.
 */
export function deadlineLabel(source: DeadlineSource, zone: string = viewerTimeZone()): string | null {
  const d = readDeadline(source)
  if (!d) return null
  if (d.allDay) {
    const { m, d: day } = dayParts(d.date)
    return `${MONTHS[m - 1] ?? ""} ${day}`
  }
  const w = wallTime(d.instant, zone)
  return `${MONTHS[w.month - 1] ?? ""} ${w.day}, ${pad(w.hour)}:${pad(w.minute)}`
}

/**
 * The deadline through a surface's own `Intl` date style ("Sep 22, 2026", "22 Sep"…): an all-day deadline as its own
 * date, a timed one in the viewer's zone. Time fields in `options` are dropped for an all-day deadline. Null without one.
 */
export function formatDeadlineWith(
  source: DeadlineSource,
  locale: string,
  options: Intl.DateTimeFormatOptions,
  zone: string = viewerTimeZone()
): string | null {
  const d = readDeadline(source)
  if (!d) return null
  if (d.allDay) {
    const { y, m, d: day } = dayParts(d.date)
    const dateOnly: Intl.DateTimeFormatOptions = { ...options, timeZone: "UTC" }
    delete dateOnly.hour
    delete dateOnly.minute
    delete dateOnly.second
    delete dateOnly.hour12
    delete dateOnly.hourCycle
    delete dateOnly.timeZoneName
    delete dateOnly.timeStyle
    return new Intl.DateTimeFormat(locale, dateOnly).format(new Date(Date.UTC(y, m - 1, day, 12)))
  }
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }).format(d.instant)
}

/* ---- Picking ---- */

/** Is this picked day (and time — "" for all day) still ahead, in the viewer's zone? All day today still counts. */
export function isFutureDeadline(date: string, time: string, now: Date = new Date(), zone: string = viewerTimeZone()): boolean {
  if (!DATE_RE.test(date)) return false
  if (!time) return date >= todayInZone(zone, now)
  if (!TIME_RE.test(time)) return false
  return zonedWallTimeToInstant(date, time, zone).getTime() > now.getTime()
}

/**
 * Where the "Set a new deadline?" prompt starts: tomorrow in the viewer's zone, at the old deadline's time of day there,
 * or 18:00 for an all-day one.
 */
export function suggestedNewDeadline(source: DeadlineSource, now: Date = new Date(), zone: string = viewerTimeZone()): DeadlineInputs {
  const date = addDays(todayInZone(zone, now), 1)
  const old = deadlineInputs(source, zone)
  return { date, time: old && old.time ? old.time : "18:00" }
}

/* ---- Writing ---- */

export type DeadlineWriteMode = "auto" | "current" | "legacy"

let writeMode: DeadlineWriteMode = "auto"
let currentApiSeen = false

/**
 * A response carried a V103 field (`deadlineTimeZone`, `deadlineAllDay`…): the API reads the new write forms. Called by
 * the API client's JSON reader (lib/api/client.ts).
 */
export function noteDeadlineApiCurrent(): void {
  currentApiSeen = true
}

/** For tests and emergencies: force the write form ("auto" = follow what the API showed). */
export function setDeadlineWriteMode(mode: DeadlineWriteMode): void {
  writeMode = mode
  if (mode === "auto") currentApiSeen = false
}

/** Will a write use the V103 forms? */
export function writesCurrentDeadlineForm(): boolean {
  return writeMode === "current" || (writeMode === "auto" && currentApiSeen)
}

/**
 * The request fields for a picked deadline, in the viewer's zone ("" time = all day):
 * - all day → `{ deadlineDate, deadlineAllDay: true, deadlineTimeZone }`
 * - timed → `{ deadline: "2026-10-29T18:00:00+07:00", deadlineAllDay: false, deadlineTimeZone }`
 * Before the new API is live: the legacy zone-less Vietnam wall time of the same moment (`T00:00:00` = all day in Vietnam).
 * Null when the date (or time) isn't one.
 */
export function deadlinePayload(date: string, time: string, zone: string = viewerTimeZone()): DeadlineWrite | null {
  if (!DATE_RE.test(date)) return null
  if (time && !TIME_RE.test(time)) return null
  const legacy = !writesCurrentDeadlineForm()
  if (!time) {
    return legacy
      ? { deadline: `${date}T00:00:00` }
      : { deadlineDate: date, deadlineAllDay: true, deadlineTimeZone: zone }
  }
  const instant = zonedWallTimeToInstant(date, time, zone)
  if (legacy) {
    const w = wallTime(instant, LEGACY_DEADLINE_ZONE)
    return { deadline: `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}:00` }
  }
  const w = wallTime(instant, zone)
  const offset = isoOffset(zoneOffsetMinutes(instant, zone))
  return {
    deadline: `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}:00${offset}`,
    deadlineAllDay: false,
    deadlineTimeZone: zone,
  }
}

/** The same for a client portal request: its `desired…` fields (contract §2). */
export function desiredDeadlinePayload(
  date: string,
  time: string,
  zone: string = viewerTimeZone()
): { desiredDeadline?: string; desiredDeadlineDate?: string; desiredDeadlineAllDay?: boolean; desiredDeadlineTimeZone?: string } | null {
  const write = deadlinePayload(date, time, zone)
  if (!write) return null
  const out: { desiredDeadline?: string; desiredDeadlineDate?: string; desiredDeadlineAllDay?: boolean; desiredDeadlineTimeZone?: string } = {}
  if (write.deadline !== undefined) out.desiredDeadline = write.deadline
  if (write.deadlineDate !== undefined) out.desiredDeadlineDate = write.deadlineDate
  if (write.deadlineAllDay !== undefined) out.desiredDeadlineAllDay = write.deadlineAllDay
  if (write.deadlineTimeZone !== undefined) out.desiredDeadlineTimeZone = write.deadlineTimeZone
  return out
}

/** A request's `desired…` fields as deadline fields, for `readDeadline` and the formatters. */
export function desiredDeadlineFields(request: {
  desiredDeadline?: string | null
  desiredDeadlineAllDay?: boolean | null
  desiredDeadlineTimeZone?: string | null
}): DeadlineFields {
  return {
    deadline: request.desiredDeadline ?? null,
    deadlineAllDay: request.desiredDeadlineAllDay ?? null,
    deadlineTimeZone: request.desiredDeadlineTimeZone ?? null,
  }
}

/**
 * The deadline fields of a task-like object, for handing on (e.g. to the "Set a new deadline?" prompt). Fields an older
 * server didn't send stay absent.
 */
export function pickDeadlineFields(task: DeadlineFields): DeadlineFields {
  const out: DeadlineFields = { deadline: task.deadline ?? null }
  if (task.deadlineAllDay !== undefined) out.deadlineAllDay = task.deadlineAllDay
  if (task.deadlineTimeZone !== undefined) out.deadlineTimeZone = task.deadlineTimeZone
  if (task.deadlineDate !== undefined) out.deadlineDate = task.deadlineDate
  return out
}
