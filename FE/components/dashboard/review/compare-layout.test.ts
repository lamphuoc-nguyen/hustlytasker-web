import { describe, expect, it } from "vitest"

import { DEFAULT_ASPECT, aspectOf, fitCompare, fitOne } from "@/components/dashboard/review/compare-layout"

const PORTRAIT = 1080 / 1920
const LANDSCAPE = 320 / 180

/**
 * The compare stage on a 1440×900 screen in the task view: the window minus the review panel (300 or 640 px wide), the
 * 6 px drag handle, the 16 px padding on each side, and minus the header, the compare toolbar and the 56 px controls.
 */
function stageAt1440x900(panelWidth: number) {
  return { width: 1440 - panelWidth - 6 - 32, height: 900 - 56 - 32 - 32 - 56 - 16 }
}

const area = (b: { width: number; height: number }) => b.width * b.height

describe("aspectOf", () => {
  it("is width / height, 16:9 while the size is unknown", () => {
    expect(aspectOf(1080, 1920)).toBeCloseTo(0.5625)
    expect(aspectOf(null, 1080)).toBe(DEFAULT_ASPECT)
    expect(aspectOf(0, 0)).toBe(DEFAULT_ASPECT)
  })
})

describe("fitCompare", () => {
  it("two portrait cuts on a desktop stage: side by side at full height", () => {
    for (const panel of [300, 640]) {
      const { width, height } = stageAt1440x900(panel)
      const fit = fitCompare(width, height, PORTRAIT, PORTRAIT)
      expect(fit.arrangement).toBe("side-by-side")
      // As tall as the stage allows: the full height, unless the two together would be wider than the stage.
      expect(fit.panes[0].height).toBe(Math.floor(Math.min(height, (width - 8) / (2 * PORTRAIT))))
      if (panel === 300) expect(fit.panes[0].height).toBe(Math.floor(height))
      expect(fit.panes[0]).toEqual(fit.panes[1])
      // Before R6 each portrait sat inside half the stage as a 16:9 box: that picture was this tall at most.
      const oldPortraitHeight = Math.min(height, (width - 8) / 2 / DEFAULT_ASPECT)
      expect(fit.panes[0].height).toBeGreaterThan(oldPortraitHeight * 1.5)
    }
  })

  it("two landscape cuts on a narrow stage may stack, with each one bigger than side by side", () => {
    const { width, height } = stageAt1440x900(640)
    const fit = fitCompare(width, height, LANDSCAPE, LANDSCAPE)
    expect(fit.arrangement).toBe("stacked")
    const sideBySideHeight = (width - 8) / (2 * LANDSCAPE)
    expect(fit.panes[0].height).toBeGreaterThan(sideBySideHeight)
    expect(fit.panes[0].width).toBeLessThanOrEqual(width)
    expect(fit.panes[0].height + 8 + fit.panes[1].height).toBeLessThanOrEqual(height)
  })

  it("two landscape cuts on a wide, short stage sit side by side", () => {
    const fit = fitCompare(1800, 400, LANDSCAPE, LANDSCAPE)
    expect(fit.arrangement).toBe("side-by-side")
    expect(fit.panes[0]).toEqual({ width: Math.floor(400 * LANDSCAPE), height: 400 })
  })

  it("a portrait next to a landscape: each pane has its own shape, both the same height", () => {
    const { width, height } = stageAt1440x900(300)
    const fit = fitCompare(width, height, PORTRAIT, LANDSCAPE)
    expect(fit.arrangement).toBe("side-by-side")
    expect(fit.panes[0].height).toBe(fit.panes[1].height)
    expect(fit.panes[0].width / fit.panes[0].height).toBeCloseTo(PORTRAIT, 1)
    expect(fit.panes[1].width / fit.panes[1].height).toBeCloseTo(LANDSCAPE, 1)
    expect(fit.panes[0].width + 8 + fit.panes[1].width).toBeLessThanOrEqual(width)
  })

  it("never overflows the stage, whatever the panel width", () => {
    for (const panel of [300, 400, 520, 640]) {
      const { width, height } = stageAt1440x900(panel)
      for (const [a1, a2] of [
        [PORTRAIT, PORTRAIT],
        [LANDSCAPE, LANDSCAPE],
        [PORTRAIT, LANDSCAPE],
        [LANDSCAPE, PORTRAIT],
      ]) {
        const fit = fitCompare(width, height, a1, a2)
        if (fit.arrangement === "side-by-side") {
          expect(fit.panes[0].width + 8 + fit.panes[1].width).toBeLessThanOrEqual(width)
          expect(Math.max(fit.panes[0].height, fit.panes[1].height)).toBeLessThanOrEqual(height)
        } else {
          expect(fit.panes[0].height + 8 + fit.panes[1].height).toBeLessThanOrEqual(height)
          expect(Math.max(fit.panes[0].width, fit.panes[1].width)).toBeLessThanOrEqual(width)
        }
      }
    }
  })

  it("a wider panel (smaller stage) shrinks the panes but keeps their shapes — nothing else changes", () => {
    const wide = stageAt1440x900(300)
    const narrow = stageAt1440x900(640)
    const a = fitCompare(wide.width, wide.height, PORTRAIT, LANDSCAPE)
    const b = fitCompare(narrow.width, narrow.height, PORTRAIT, LANDSCAPE)
    expect(area(b.panes[1])).toBeLessThan(area(a.panes[1]))
    expect(b.panes[1].width / b.panes[1].height).toBeCloseTo(LANDSCAPE, 1)
  })

  it("an empty stage (not measured yet) gives empty panes, not negative ones", () => {
    const fit = fitCompare(0, 0, PORTRAIT, LANDSCAPE)
    expect(fit.panes).toEqual([
      { width: 0, height: 0 },
      { width: 0, height: 0 },
    ])
  })
})

describe("fitOne (Overlay)", () => {
  it("contains the left version's shape in the stage", () => {
    expect(fitOne(1000, 700, PORTRAIT)).toEqual({ width: Math.floor(700 * PORTRAIT), height: 700 })
    expect(fitOne(1000, 700, LANDSCAPE)).toEqual({ width: 1000, height: Math.floor(1000 / LANDSCAPE) })
  })
})
