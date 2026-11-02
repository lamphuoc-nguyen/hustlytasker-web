/**
 * The timeline range of a review comment (video-review R6, V12, spec §5.1): two handles on the player bar, kept inside
 * `0 ≤ start ≤ end ≤ duration`. The saved model is unchanged — `timecodeMs` = start, `durationMs` = end − start — and
 * equal handles are a point comment (no `durationMs`). Pure helpers, unit tested; the player bar only calls them.
 */

export interface TimeRange {
  startMs: number
  endMs: number
}

export type RangeHandle = "start" | "end"

/** What ← / → step by when the version's frame rate is unknown: one frame at the 30 fps most cuts are delivered at. */
export const FALLBACK_FRAME_MS = 1000 / 30

/** One frame in ms from the frame rate Mux reported (`fpsNumerator / fpsDenominator` frames a second). */
export function frameMs(fpsNumerator?: number | null, fpsDenominator?: number | null): number {
  if (!fpsNumerator || !fpsDenominator || fpsNumerator <= 0 || fpsDenominator <= 0) return FALLBACK_FRAME_MS
  return (1000 * fpsDenominator) / fpsNumerator
}

function clamp(ms: number, durationMs: number) {
  const max = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY
  return Math.round(Math.min(Math.max(ms, 0), max))
}

/**
 * Moves one handle to `toMs`, clamped into the video. If it crosses the other handle the two swap roles — the handle
 * being dragged becomes the other end — so the range never turns negative and the label always reads start → end.
 */
export function dragHandle(
  range: TimeRange,
  handle: RangeHandle,
  toMs: number,
  durationMs: number
): { range: TimeRange; handle: RangeHandle } {
  const to = clamp(toMs, durationMs)
  const other = handle === "start" ? range.endMs : range.startMs
  if (handle === "start" ? to <= other : to >= other) {
    return { range: handle === "start" ? { startMs: to, endMs: other } : { startMs: other, endMs: to }, handle }
  }
  // Crossed: the dragged handle is now the other end.
  const swapped: RangeHandle = handle === "start" ? "end" : "start"
  return { range: swapped === "start" ? { startMs: to, endMs: other } : { startMs: other, endMs: to }, handle: swapped }
}

/** ← / → on a focused handle: one frame (or one second with Shift), same clamping and crossing as a drag. */
export function nudgeHandle(range: TimeRange, handle: RangeHandle, deltaMs: number, durationMs: number) {
  return dragHandle(range, handle, (handle === "start" ? range.startMs : range.endMs) + deltaMs, durationMs)
}

/**
 * The whole range moved by `deltaMs`. Its length stays exact to the ms, so at an end of the video it stops rather than
 * shrinks.
 */
export function dragRange(range: TimeRange, deltaMs: number, durationMs: number): TimeRange {
  const length = range.endMs - range.startMs
  const max = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY
  const startMs = Math.max(Math.round(Math.min(range.startMs + deltaMs, max - length)), 0)
  return { startMs, endMs: startMs + length }
}

/** Equal handles (or a range shorter than a millisecond) are a point comment. */
export function isPointRange(range: TimeRange): boolean {
  return range.endMs - range.startMs < 1
}

/** `m:ss.t` — tenths, floored like the playhead clock so a label never shows a moment that hasn't happened. */
export function formatTenths(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0
  const tenths = Math.floor(safe / 100)
  const totalSeconds = Math.floor(tenths / 10)
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}.${tenths % 10}`
}

/** "0:06.1 – 0:11.5 (5.4 s)" — or just "0:06.1" for a point. */
export function formatRangeLabel(range: TimeRange): string {
  if (isPointRange(range)) return formatTenths(range.startMs)
  const seconds = Math.round((range.endMs - range.startMs) / 100) / 10
  return `${formatTenths(range.startMs)} – ${formatTenths(range.endMs)} (${seconds.toFixed(1)} s)`
}

/**
 * `HH:MM:SS:FF` at the version's own frame rate (the frame number floored). Shown as a tooltip only when the rate is
 * known — a display aid, not a frame-exact promise. Null when the rate is unknown.
 */
export function formatSmpte(ms: number, fpsNumerator?: number | null, fpsDenominator?: number | null): string | null {
  if (!fpsNumerator || !fpsDenominator || fpsNumerator <= 0 || fpsDenominator <= 0) return null
  const fps = fpsNumerator / fpsDenominator
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0
  const totalSeconds = Math.floor(safe / 1000)
  const frames = Math.min(Math.floor(((safe % 1000) / 1000) * fps + 1e-9), Math.max(Math.ceil(fps) - 1, 0))
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:${pad(totalSeconds % 60)}:${pad(frames)}`
}

/**
 * A range about to be saved, kept inside the version it is on: both ends are clamped to the version's stored length
 * (the server refuses a range that ends past it — 1295 — and the player's own media length can be a few ms longer than
 * the stored, rounded one). What is left of a range clamped to nothing is a point at its start. Unknown length: as is.
 */
export function clampRangeToVersion(
  range: TimeRange,
  versionDurationMs: number | null | undefined
): { range: TimeRange | null; pointMs: number } {
  const max =
    versionDurationMs != null && Number.isFinite(versionDurationMs) && versionDurationMs > 0
      ? versionDurationMs
      : Number.POSITIVE_INFINITY
  const startMs = Math.min(Math.max(Math.round(range.startMs), 0), max)
  const endMs = Math.min(Math.max(Math.round(range.endMs), startMs), max)
  const clamped = { startMs, endMs }
  return isPointRange(clamped) ? { range: null, pointMs: startMs } : { range: clamped, pointMs: startMs }
}
