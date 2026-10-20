/**
 * The paper's geometry at 100% zoom, read off the PDF renderer (1 pt = 4/3 CSS px). The PDF is US Letter
 * (612 × 792 pt, 54 pt margins — API-CONTRACT §7), so the paper is too. A switch to A4 is this constant only:
 * `{ width: 794, height: 1123 }`. The paper never uses the app's spacing scale (`--spacing` is 0.22rem): every
 * distance on it comes from here.
 */
export const PAPER = {
  width: 816,
  height: 1056,
  margin: 72,
  /** width − 2 × margin. */
  contentWidth: 672,
  /**
   * The PDF's face: Noto Sans, embedded in the PDF since 2026-10-19 (Vietnamese and "₫" print). Loaded by the root layout
   * (`next/font`, CSS variable --font-invoice-paper, fetched only when the paper renders); the fallbacks only show while it
   * loads, or in tests.
   */
  font: 'var(--font-invoice-paper, "Noto Sans"), "Helvetica Neue", Helvetica, Arial, sans-serif',
  /**
   * The PDF's line distance (owner decision 2026-10-20): Noto Sans's ascent + descent + line gap = (1069 + 293 + 0) / 1000,
   * the multiple of the size every line of the PDF is set at (OpenPdfInvoiceRenderer.LINE_HEIGHT_EM, read from the same
   * font's metrics). Every text on the paper inherits it — the title too — so a description, an address or a note wraps
   * into the same lines, the same distance apart, as in the PDF, with room for the Vietnamese marks.
   */
  lineHeight: 1.362,
  size: {
    /** Noto Sans Bold 22 pt. */
    h1: 29.33,
    /** Noto Sans Bold 9 pt. */
    label: 12,
    /** Noto Sans 10 pt. */
    body: 13.33,
    /** Noto Sans Bold 12 pt. */
    total: 16,
  },
  color: {
    text: "#000000",
    label: "rgb(110,110,110)",
    headerRule: "rgb(190,190,190)",
    rowRule: "rgb(235,235,235)",
    link: "rgb(20,90,200)",
  },
  /** Header table 1:1, spacingAfter 18 pt. */
  header: { columns: [336, 336] as const, gap: 24 },
  /** Bill-to table 1.2:1, spacingAfter 24 pt. */
  parties: { columns: [366, 306] as const, gap: 32 },
  /** Items table [5,1,1.6,1.6] or, with DISC., [4.4,1,1.6,1,1.6]; spacingAfter 10 pt; cells 6 pt top/bottom. */
  items: {
    plain: [365, 73, 117, 117] as const,
    withDiscount: [308, 70, 112, 70, 112] as const,
    gap: 13,
    headerPadBottom: 8,
    cellPad: 8,
    /** A heading row (groupLabel): Noto Sans Bold 10, padding 8 pt top / 4 pt bottom, the row rule under it. */
    groupPadTop: 10.67,
    groupPadBottom: 5.33,
  },
  /** Totals table [5,2,1.6], spacingAfter 26 pt, cell padding-bottom 3 pt. */
  totals: { columns: [391, 156, 125] as const, gap: 35, rowPad: 4 },
  /** NOTES / TERMS: spacingBefore 4 pt, spacingAfter 14 pt. */
  textBlock: { before: 5, after: 19 },
} as const

/** The zoom choices (the PDF review viewer's list): "fit" = as wide as the canvas allows. */
export type PaperZoom = "fit" | "0.5" | "0.75" | "1" | "1.25" | "1.5" | "2"

export const ZOOM_OPTIONS: { value: PaperZoom; label: string }[] = [
  { value: "fit", label: "Fit width" },
  { value: "0.5", label: "50%" },
  { value: "0.75", label: "75%" },
  { value: "1", label: "100%" },
  { value: "1.25", label: "125%" },
  { value: "1.5", label: "150%" },
  { value: "2", label: "200%" },
]

export const ZOOM_VALUES = ZOOM_OPTIONS.map((option) => option.value)

/** The smallest Fit width: a phone's preview (390 px wide) shows the whole page at about 40%. */
export const MIN_FIT_SCALE = 0.3

/**
 * Fit width: the canvas minus a 32 px gutter each side, up to 125%. It goes as low as a phone needs to show the whole
 * width (UX-SPEC §13: ≈0.43 at 390 px) — the 50% floor of the fixed zoom list would cut the page off there.
 */
export function fitScale(canvasWidth: number): number {
  if (!(canvasWidth > 0)) return 1
  return Math.min(1.25, Math.max(MIN_FIT_SCALE, (canvasWidth - 64) / PAPER.width))
}

/** The scale a zoom choice draws at. */
export function zoomScale(zoom: PaperZoom, canvasWidth: number): number {
  return zoom === "fit" ? fitScale(canvasWidth) : Number(zoom)
}

/** − / + step through the fixed list; from Fit width they start at the current fit scale. */
export function stepZoom(zoom: PaperZoom, canvasWidth: number, direction: 1 | -1): PaperZoom {
  const fixed = ZOOM_OPTIONS.filter((o) => o.value !== "fit").map((o) => Number(o.value))
  const current = zoomScale(zoom, canvasWidth)
  const next =
    direction > 0 ? fixed.find((v) => v > current + 0.001) : [...fixed].reverse().find((v) => v < current - 0.001)
  return next === undefined ? zoom : (String(next) as PaperZoom)
}
