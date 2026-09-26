/**
 * Playback timestamps. Every review surface writes them, so they are written once here —
 * before this file the `m:ss` form existed four times over, in two different input units,
 * and had already drifted into padded and unpadded variants on screens sitting side by side.
 */

/** `m:ss` from seconds — the playhead and a comment's stamp. */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

/** `m:ss` from milliseconds, which is the unit the API returns. */
export function formatClockMs(ms: number): string {
  return formatClock(Number.isFinite(ms) ? ms / 1000 : 0)
}

/**
 * `mm:ss` from milliseconds. The padded minute is for columns of timestamps, where an
 * unpadded one makes the seconds jump a character left.
 */
export function formatTimecode(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}

/** `mm:ss.cc` — hundredths as well, so a small difference between two cuts is visible. */
export function formatPrecise(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const minutes = Math.floor(safe / 60)
  const secs = Math.floor(safe % 60)
  const centis = Math.floor((safe * 100) % 100)
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`
}
