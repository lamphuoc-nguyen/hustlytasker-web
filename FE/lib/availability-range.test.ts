import { describe, expect, it } from "vitest"

import { availabilityRange, dateKey, dayEnd, dayStart } from "./availability-range"

// What `@DateTimeFormat(iso = DATE_TIME) LocalDateTime` accepts: a local date-time, no offset, no fraction.
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/

describe("availability range", () => {
  it("names the local day, not the UTC one", () => {
    // Local constructors, so these hold in any time zone — including just after midnight east of UTC, where
    // toISOString() would already say the day before.
    expect(dateKey(new Date(2026, 9, 8, 0, 30))).toBe("2026-10-08")
    expect(dateKey(new Date(2026, 9, 8, 23, 59))).toBe("2026-10-08")
  })

  it("brackets a day as local date-times", () => {
    expect(dayStart("2026-10-08")).toBe("2026-10-08T00:00:00")
    expect(dayEnd("2026-10-08")).toBe("2026-10-08T23:59:59")
  })

  it("sends date-times, never a bare date — a bare date is a 400 on the availability reads", () => {
    const { start, end } = availabilityRange(new Date(2026, 9, 8, 15, 45), 7)
    expect(start).toMatch(LOCAL_DATE_TIME)
    expect(end).toMatch(LOCAL_DATE_TIME)
  })

  it("covers whole days, from the first one's start to the last one's end", () => {
    expect(availabilityRange(new Date(2026, 9, 8, 15, 45), 7)).toEqual({
      start: "2026-10-08T00:00:00",
      end: "2026-10-14T23:59:59",
    })
    // Across a month (and a DST change in many zones).
    expect(availabilityRange(new Date(2026, 9, 28, 9, 0), 7)).toEqual({
      start: "2026-10-28T00:00:00",
      end: "2026-11-03T23:59:59",
    })
  })

  it("is at least the one day it starts on", () => {
    expect(availabilityRange(new Date(2026, 9, 8), 1)).toEqual({ start: "2026-10-08T00:00:00", end: "2026-10-08T23:59:59" })
    expect(availabilityRange(new Date(2026, 9, 8), 0)).toEqual({ start: "2026-10-08T00:00:00", end: "2026-10-08T23:59:59" })
  })
})
