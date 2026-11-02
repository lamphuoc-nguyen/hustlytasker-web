import { describe, expect, it } from "vitest"

import {
  FALLBACK_FRAME_MS,
  clampRangeToVersion,
  dragHandle,
  dragRange,
  formatRangeLabel,
  formatSmpte,
  formatTenths,
  frameMs,
  isPointRange,
  nudgeHandle,
} from "@/lib/review-range"

describe("dragHandle", () => {
  const range = { startMs: 6_100, endMs: 11_500 }

  it("moves one end and leaves the other", () => {
    expect(dragHandle(range, "end", 12_000, 20_000)).toEqual({ range: { startMs: 6_100, endMs: 12_000 }, handle: "end" })
    expect(dragHandle(range, "start", 5_000, 20_000)).toEqual({ range: { startMs: 5_000, endMs: 11_500 }, handle: "start" })
  })

  it("keeps 0 ≤ start ≤ end ≤ duration", () => {
    expect(dragHandle(range, "start", -500, 20_000).range).toEqual({ startMs: 0, endMs: 11_500 })
    expect(dragHandle(range, "end", 99_000, 20_000).range).toEqual({ startMs: 6_100, endMs: 20_000 })
  })

  it("swaps roles when the handles cross, so the range is never negative", () => {
    const crossedRight = dragHandle(range, "start", 14_000, 20_000)
    expect(crossedRight).toEqual({ range: { startMs: 11_500, endMs: 14_000 }, handle: "end" })
    const crossedLeft = dragHandle(range, "end", 2_000, 20_000)
    expect(crossedLeft).toEqual({ range: { startMs: 2_000, endMs: 6_100 }, handle: "start" })
  })

  it("equal handles are a point", () => {
    const point = dragHandle(range, "end", 6_100, 20_000).range
    expect(point).toEqual({ startMs: 6_100, endMs: 6_100 })
    expect(isPointRange(point)).toBe(true)
    expect(isPointRange(range)).toBe(false)
  })
})

describe("nudgeHandle", () => {
  it("steps one frame of the version (or one second with Shift)", () => {
    const at25 = frameMs(25, 1)
    expect(nudgeHandle({ startMs: 1_000, endMs: 2_000 }, "end", at25, 10_000).range.endMs).toBe(2_040)
    expect(nudgeHandle({ startMs: 1_000, endMs: 2_000 }, "start", -1_000, 10_000).range.startMs).toBe(0)
  })

  it("crosses over like a drag", () => {
    expect(nudgeHandle({ startMs: 1_000, endMs: 1_020 }, "start", 40, 10_000)).toEqual({
      range: { startMs: 1_020, endMs: 1_040 },
      handle: "end",
    })
  })
})

describe("frame rate", () => {
  it("uses the version's own rate, 1/30 s when unknown", () => {
    expect(frameMs(30000, 1001)).toBeCloseTo(33.3667, 3)
    expect(frameMs(null, null)).toBe(FALLBACK_FRAME_MS)
    expect(frameMs(0, 1)).toBe(FALLBACK_FRAME_MS)
  })
})

describe("labels", () => {
  it("writes the Frame.io-style range label with tenths", () => {
    expect(formatRangeLabel({ startMs: 6_100, endMs: 11_500 })).toBe("0:06.1 – 0:11.5 (5.4 s)")
    expect(formatRangeLabel({ startMs: 59_950, endMs: 125_000 })).toBe("0:59.9 – 2:05.0 (65.1 s)")
  })

  it("a point reads as one moment", () => {
    expect(formatRangeLabel({ startMs: 6_100, endMs: 6_100 })).toBe("0:06.1")
    expect(formatTenths(0)).toBe("0:00.0")
    expect(formatTenths(Number.NaN)).toBe("0:00.0")
  })

  it("HH:MM:SS:FF only when the frame rate is known", () => {
    expect(formatSmpte(3_723_500, 25, 1)).toBe("01:02:03:12")
    expect(formatSmpte(999, 30, 1)).toBe("00:00:00:29")
    expect(formatSmpte(1_000, null, null)).toBeNull()
  })
})

describe("clampRangeToVersion (guest and staff comments)", () => {
  it("pulls an end read from the player a few ms past the stored length back inside the version", () => {
    expect(clampRangeToVersion({ startMs: 6100.4, endMs: 12_003.7 }, 12_000)).toEqual({
      range: { startMs: 6100, endMs: 12_000 },
      pointMs: 6100,
    })
  })

  it("a range left with no length becomes a point at its start", () => {
    expect(clampRangeToVersion({ startMs: 12_001, endMs: 12_004 }, 12_000)).toEqual({ range: null, pointMs: 12_000 })
  })

  it("keeps the range as it is when the length is unknown or it already fits", () => {
    expect(clampRangeToVersion({ startMs: 1000, endMs: 5000 }, null)).toEqual({
      range: { startMs: 1000, endMs: 5000 },
      pointMs: 1000,
    })
    expect(clampRangeToVersion({ startMs: 1000, endMs: 5000 }, 9000).range).toEqual({ startMs: 1000, endMs: 5000 })
  })
})

describe("dragRange", () => {
  const RANGE = { startMs: 6_100, endMs: 11_500 }

  it("moves both ends together", () => {
    expect(dragRange(RANGE, 1_000, 20_000)).toEqual({ startMs: 7_100, endMs: 12_500 })
  })

  it("keeps the length exact to the ms, whatever the drag's fractions", () => {
    const moved = dragRange(RANGE, 333.337, 20_000)

    expect(moved.endMs - moved.startMs).toBe(5_400)
  })

  it("stops at the end of the video rather than shrinking", () => {
    expect(dragRange(RANGE, 50_000, 20_000)).toEqual({ startMs: 14_600, endMs: 20_000 })
  })

  it("stops at the start of the video rather than shrinking", () => {
    expect(dragRange(RANGE, -50_000, 20_000)).toEqual({ startMs: 0, endMs: 5_400 })
  })

  it("a range longer than a shorter media still starts inside it", () => {
    expect(dragRange({ startMs: 0, endMs: 30_000 }, 500, 20_000).startMs).toBe(0)
  })

  it("an unknown length only stops at the start", () => {
    expect(dragRange(RANGE, 50_000, 0)).toEqual({ startMs: 56_100, endMs: 61_500 })
  })
})
