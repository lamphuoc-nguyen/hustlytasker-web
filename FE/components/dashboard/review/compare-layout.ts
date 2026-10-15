/**
 * Video-review R6 (V13, spec §5.3) — how two versions share the compare stage. Before R6 both panes were fixed 16:9
 * boxes, so two portrait cuts sat tiny in the middle of a wide stage. Now each pane is sized for its own video:
 *
 * - side by side: one common height `h = min(H, (W − gap) / (a1 + a2))`, panes `a1·h × h` and `a2·h × h`;
 * - stacked: one common width `w = min(W, (H − gap) / (1/a1 + 1/a2))`, panes `w × w/a1` and `w × w/a2`;
 * - the arrangement whose SMALLER video is bigger wins; a tie goes to side by side.
 *
 * So two portraits on a desktop stage come out side by side at full height, and two landscapes on a narrow stage may
 * stack. `a` is width / height of the version (16:9 when unknown). Pure and unit tested (`compare-layout.test.ts`).
 */

export interface Box {
  width: number
  height: number
}

export type CompareArrangement = "side-by-side" | "stacked"

export interface CompareFit {
  arrangement: CompareArrangement
  /** Left / top pane first. Whole pixels, never negative. */
  panes: [Box, Box]
}

/** The 16:9 every review cut was assumed to be before R6 — the fallback while a version's size is unknown. */
export const DEFAULT_ASPECT = 16 / 9

/** width / height of a version, or 16:9 when either is missing or nonsense. */
export function aspectOf(width: number | null | undefined, height: number | null | undefined): number {
  return width && height && width > 0 && height > 0 && Number.isFinite(width / height) ? width / height : DEFAULT_ASPECT
}

function box(width: number, height: number): Box {
  return { width: Math.max(0, Math.floor(width)), height: Math.max(0, Math.floor(height)) }
}

function sane(aspect: number) {
  return Number.isFinite(aspect) && aspect > 0 ? aspect : DEFAULT_ASPECT
}

/** The two panes for an available stage of `width × height` and a `gap` between them. */
export function fitCompare(width: number, height: number, leftAspect: number, rightAspect: number, gap = 8): CompareFit {
  const a1 = sane(leftAspect)
  const a2 = sane(rightAspect)
  const W = Math.max(0, width)
  const H = Math.max(0, height)

  const h = Math.max(0, Math.min(H, (W - gap) / (a1 + a2)))
  const sideBySide: CompareFit = { arrangement: "side-by-side", panes: [box(a1 * h, h), box(a2 * h, h)] }

  const w = Math.max(0, Math.min(W, (H - gap) / (1 / a1 + 1 / a2)))
  const stacked: CompareFit = { arrangement: "stacked", panes: [box(w, w / a1), box(w, w / a2)] }

  const smaller = (fit: CompareFit) => Math.min(...fit.panes.map((p) => p.width * p.height))
  return smaller(stacked) > smaller(sideBySide) ? stacked : sideBySide
}

/** One video as large as it fits in the stage (Overlay: both versions in the left one's box). */
export function fitOne(width: number, height: number, aspect: number): Box {
  const a = sane(aspect)
  const W = Math.max(0, width)
  const H = Math.max(0, height)
  return W / H > a ? box(H * a, H) : box(W, W / a)
}
