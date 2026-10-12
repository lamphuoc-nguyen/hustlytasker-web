import { addDays, format } from "date-fns"

/**
 * Query values for the availability reads (`GET …/availability/me` and `…/availability/admin`). The backend binds
 * `start` and `end` as `@DateTimeFormat(iso = DATE_TIME) LocalDateTime`, so each must be a local date-time without an
 * offset — `2026-10-08T00:00:00`. A bare date (`2026-10-08`) fails that binding with a 400.
 */

/** A local calendar day, `YYYY-MM-DD`. Not `toISOString()`, which gives the UTC day — yesterday, east of UTC. */
export function dateKey(date: Date): string {
  return format(date, "yyyy-MM-dd")
}

/** The first moment of a `YYYY-MM-DD` day, as the availability API takes it. */
export function dayStart(key: string): string {
  return `${key}T00:00:00`
}

/** The last second of a `YYYY-MM-DD` day, as the availability API takes it. */
export function dayEnd(key: string): string {
  return `${key}T23:59:59`
}

/** `days` whole local days starting on `from`'s day: from its first moment to the last day's last second. */
export function availabilityRange(from: Date, days: number): { start: string; end: string } {
  return { start: dayStart(dateKey(from)), end: dayEnd(dateKey(addDays(from, Math.max(1, days) - 1))) }
}
