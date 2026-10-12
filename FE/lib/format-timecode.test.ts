import { describe, expect, it } from "vitest"

import { formatClock, formatClockMs, formatPrecise, formatTimecode } from "@/lib/format-timecode"

describe("formatClock", () => {
  it("writes m:ss with a padded second", () => {
    expect(formatClock(0)).toBe("0:00")
    expect(formatClock(5)).toBe("0:05")
    expect(formatClock(65)).toBe("1:05")
    expect(formatClock(600)).toBe("10:00")
  })

  it("floors rather than rounds, so the clock never shows a second that has not happened", () => {
    expect(formatClock(59.9)).toBe("0:59")
  })

  it("treats nonsense as zero instead of printing NaN", () => {
    expect(formatClock(-3)).toBe("0:00")
    expect(formatClock(Number.NaN)).toBe("0:00")
    expect(formatClock(Number.POSITIVE_INFINITY)).toBe("0:00")
  })
})

describe("formatClockMs", () => {
  it("is formatClock in the unit the API returns", () => {
    expect(formatClockMs(0)).toBe("0:00")
    expect(formatClockMs(65_000)).toBe("1:05")
    expect(formatClockMs(65_999)).toBe("1:05")
  })
})

describe("formatTimecode", () => {
  it("pads the minute so a column of stamps lines up", () => {
    expect(formatTimecode(0)).toBe("00:00")
    expect(formatTimecode(65_000)).toBe("01:05")
    expect(formatTimecode(3_600_000)).toBe("60:00")
  })
})

describe("formatPrecise", () => {
  it("adds hundredths", () => {
    expect(formatPrecise(0)).toBe("00:00.00")
    expect(formatPrecise(18.25)).toBe("00:18.25")
    expect(formatPrecise(61.5)).toBe("01:01.50")
  })

  it("treats nonsense as zero", () => {
    expect(formatPrecise(-1)).toBe("00:00.00")
    expect(formatPrecise(Number.NaN)).toBe("00:00.00")
  })
})
