import { afterEach, describe, expect, it, vi } from "vitest"

import {
  canonicalTimeZone,
  compareDeadlines,
  deadlineDay,
  deadlineInputs,
  deadlineLabel,
  deadlinePayload,
  deadlineTime,
  desiredDeadlineFields,
  desiredDeadlinePayload,
  formatDeadline,
  formatDeadlineWith,
  isDeadlinePast,
  isForeignZone,
  isFutureDeadline,
  noteDeadlineApiCurrent,
  offsetLabel,
  readDeadline,
  sameTimeZone,
  setDeadlineWriteMode,
  startOfDayInZone,
  suggestedNewDeadline,
  todayInZone,
  viewerTimeZone,
  writesCurrentDeadlineForm,
  zonedWallTimeToInstant,
} from "@/lib/deadline"

const VN = "Asia/Ho_Chi_Minh"
const LONDON = "Europe/London"
const TOKYO = "Asia/Tokyo"
const LA = "America/Los_Angeles"

/** A London all-day deadline on 29 Oct 2026 (GMT, after the clocks went back on the 25th). */
const LONDON_ALL_DAY = {
  deadline: "2026-10-29T23:59:59Z",
  deadlineAllDay: true,
  deadlineTimeZone: LONDON,
  deadlineDate: "2026-10-29",
}

/** 18:00 in Vietnam on 29 Oct 2026, set by someone in Vietnam. */
const VN_TIMED = {
  deadline: "2026-10-29T11:00:00Z",
  deadlineAllDay: false,
  deadlineTimeZone: VN,
  deadlineDate: "2026-10-29",
}

afterEach(() => {
  // The suite's default (vitest.setup.ts): the new API is live.
  setDeadlineWriteMode("current")
  vi.unstubAllEnvs()
})

describe("readDeadline", () => {
  it("reads the V103 shape: a timed instant", () => {
    const d = readDeadline(VN_TIMED)!
    expect(d.instant.toISOString()).toBe("2026-10-29T11:00:00.000Z")
    expect(d).toMatchObject({ allDay: false, timeZone: VN, date: "2026-10-29", legacy: false })
  })

  it("reads the V103 shape: all day keeps the date picked in the setter's zone", () => {
    const d = readDeadline(LONDON_ALL_DAY)!
    expect(d).toMatchObject({ allDay: true, timeZone: LONDON, date: "2026-10-29", legacy: false })
    expect(d.instant.toISOString()).toBe("2026-10-29T23:59:59.000Z")
  })

  it("works out the date in the setter's zone when deadlineDate is missing", () => {
    // 16:59:59Z is 23:59:59 in Vietnam, still the 29th there.
    expect(readDeadline({ deadline: "2026-10-29T16:59:59Z", deadlineAllDay: true, deadlineTimeZone: VN })!.date).toBe("2026-10-29")
  })

  it("reads an offset instant too", () => {
    expect(readDeadline({ deadline: "2026-10-29T18:00:00+07:00", deadlineTimeZone: VN })!.instant.toISOString()).toBe(
      "2026-10-29T11:00:00.000Z"
    )
  })

  it("reads the legacy zone-less Vietnam wall time: a time is that moment in Vietnam", () => {
    const d = readDeadline("2026-10-29T18:00:00")!
    expect(d.instant.toISOString()).toBe("2026-10-29T11:00:00.000Z")
    expect(d).toMatchObject({ allDay: false, timeZone: VN, date: "2026-10-29", legacy: true })
    expect(readDeadline({ deadline: "2026-10-29T18:00" })!.instant.toISOString()).toBe("2026-10-29T11:00:00.000Z")
  })

  it("reads the legacy T00:00:00 (and a bare date) as the whole day in Vietnam", () => {
    for (const raw of ["2026-10-29T00:00:00", "2026-10-29T00:00", "2026-10-29"]) {
      const d = readDeadline(raw)!
      expect(d).toMatchObject({ allDay: true, timeZone: VN, date: "2026-10-29", legacy: true })
      expect(d.instant.toISOString()).toBe("2026-10-29T16:59:59.000Z")
    }
  })

  it("lets deadlineAllDay:false make a legacy midnight a real midnight", () => {
    const d = readDeadline({ deadline: "2026-10-29T00:00:00", deadlineAllDay: false })!
    expect(d.allDay).toBe(false)
    expect(d.instant.toISOString()).toBe("2026-10-28T17:00:00.000Z")
  })

  it("is null for no deadline or one it can't read", () => {
    expect(readDeadline(null)).toBeNull()
    expect(readDeadline(undefined)).toBeNull()
    expect(readDeadline({ deadline: null })).toBeNull()
    // No deadline means none, even with the other fields left over.
    expect(readDeadline({ deadline: null, deadlineDate: "2026-10-29", deadlineAllDay: true })).toBeNull()
    expect(readDeadline("tomorrow")).toBeNull()
  })

  it("falls back to Vietnam for an unknown zone name", () => {
    expect(readDeadline({ ...VN_TIMED, deadlineTimeZone: "Mars/Olympus" })!.timeZone).toBe(VN)
  })
})

describe("all-day deadlines across zones", () => {
  it("shows a London all-day deadline as its date everywhere, never shifted", () => {
    for (const zone of [VN, TOKYO, LA, LONDON]) {
      expect(deadlineLabel(LONDON_ALL_DAY, zone)).toBe("Oct 29")
      expect(formatDeadline(LONDON_ALL_DAY, { zone })).toBe("29 Oct 2026")
      expect(deadlineDay(LONDON_ALL_DAY, zone)).toBe("2026-10-29")
    }
  })

  it("is due at the end of that day in its own zone (contract §1)", () => {
    // 23:30 London on the 29th — already 06:30 on the 30th in Vietnam — not overdue yet.
    expect(isDeadlinePast(LONDON_ALL_DAY, new Date("2026-10-29T23:30:00Z"))).toBe(false)
    // 00:01 London on the 30th: overdue.
    expect(isDeadlinePast(LONDON_ALL_DAY, new Date("2026-10-30T00:01:00Z"))).toBe(true)
  })

  it("names the setter's zone only when it differs from the viewer's", () => {
    expect(formatDeadline(LONDON_ALL_DAY, { zone: VN, zoneHint: true })).toBe("29 Oct 2026 (Europe/London)")
    expect(formatDeadline(LONDON_ALL_DAY, { zone: LONDON, zoneHint: true })).toBe("29 Oct 2026")
    // UTC has London's offset in late October: no hint.
    expect(isForeignZone(readDeadline(LONDON_ALL_DAY)!, "UTC")).toBe(false)
    expect(isForeignZone(readDeadline(LONDON_ALL_DAY)!, VN)).toBe(true)
  })

  it("puts the picker on the date with no time", () => {
    expect(deadlineInputs(LONDON_ALL_DAY, TOKYO)).toEqual({ date: "2026-10-29", time: "" })
  })
})

describe("formatting a timed deadline in the viewer's zone", () => {
  it("converts to each viewer's zone", () => {
    expect(deadlineLabel(VN_TIMED, VN)).toBe("Oct 29, 18:00")
    expect(deadlineLabel(VN_TIMED, LONDON)).toBe("Oct 29, 11:00")
    expect(deadlineLabel(VN_TIMED, LA)).toBe("Oct 29, 04:00")
    expect(deadlineLabel(VN_TIMED, TOKYO)).toBe("Oct 29, 20:00")
    expect(formatDeadline(VN_TIMED, { zone: VN })).toBe("29 Oct 2026, 18:00")
    expect(formatDeadline(null)).toBe("No deadline")
  })

  it("adds the viewer's offset when it was set in another zone", () => {
    expect(formatDeadline(VN_TIMED, { zone: LONDON, zoneHint: true })).toBe("29 Oct 2026, 11:00 GMT")
    expect(formatDeadline(VN_TIMED, { zone: TOKYO, zoneHint: true })).toBe("29 Oct 2026, 20:00 GMT+9")
    expect(formatDeadline(VN_TIMED, { zone: VN, zoneHint: true })).toBe("29 Oct 2026, 18:00")
  })

  it("moves to the viewer's day when the zone crosses midnight", () => {
    const late = { ...VN_TIMED, deadline: "2026-10-29T16:30:00Z" } // 23:30 Vietnam
    expect(deadlineDay(late, VN)).toBe("2026-10-29")
    expect(deadlineDay(late, TOKYO)).toBe("2026-10-30")
    expect(deadlineInputs(late, TOKYO)).toEqual({ date: "2026-10-30", time: "01:30" })
  })

  it("formats through a surface's own Intl style, all day as its date", () => {
    const style: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }
    expect(formatDeadlineWith(VN_TIMED, "en-US", style, VN)).toBe("Oct 29, 2026")
    expect(formatDeadlineWith(LONDON_ALL_DAY, "en-US", style, TOKYO)).toBe("Oct 29, 2026")
    expect(formatDeadlineWith(LONDON_ALL_DAY, "en-US", { ...style, hour: "numeric", minute: "2-digit" }, VN)).toBe("Oct 29, 2026")
    expect(formatDeadlineWith(null, "en-US", style)).toBeNull()
  })

  it("defaults to the browser's zone (TZ)", () => {
    vi.stubEnv("TZ", LONDON)
    expect(viewerTimeZone()).toBe(LONDON)
    expect(deadlineLabel(VN_TIMED)).toBe("Oct 29, 11:00")
  })

  it("labels offsets the way the server's notices do", () => {
    const at = new Date("2026-10-29T12:00:00Z")
    expect(offsetLabel(VN, at)).toBe("GMT+7")
    expect(offsetLabel(LONDON, at)).toBe("GMT")
    expect(offsetLabel(LONDON, new Date("2026-07-01T12:00:00Z"))).toBe("GMT+1")
    expect(offsetLabel("Asia/Kolkata", at)).toBe("GMT+5:30")
    expect(offsetLabel(LA, at)).toBe("GMT-7")
  })
})

describe("comparing with now and sorting", () => {
  it("sorts by the moment across shapes, no deadline last", () => {
    // Legacy 19:00 Vietnam (12:00Z) is after the V103 11:00Z.
    expect(compareDeadlines("2026-10-29T19:00:00", VN_TIMED)).toBeGreaterThan(0)
    expect(compareDeadlines(VN_TIMED, null)).toBeLessThan(0)
    expect(compareDeadlines(null, VN_TIMED)).toBeGreaterThan(0)
    expect(compareDeadlines(null, null)).toBe(0)
    expect(deadlineTime(VN_TIMED)).toBe(Date.parse("2026-10-29T11:00:00Z"))
  })

  it("tells a picked future deadline from a past one, in the viewer's zone; all day today still counts", () => {
    // 2026-10-08 17:30 UTC = 00:30 on the 9th in Vietnam, 18:30 on the 8th in London (BST).
    const now = new Date("2026-10-08T17:30:00Z")
    expect(isFutureDeadline("2026-10-09", "09:00", now, VN)).toBe(true)
    expect(isFutureDeadline("2026-10-09", "00:15", now, VN)).toBe(false)
    expect(isFutureDeadline("2026-10-09", "", now, VN)).toBe(true)
    expect(isFutureDeadline("2026-10-08", "", now, VN)).toBe(false)
    expect(isFutureDeadline("2026-10-08", "", now, LONDON)).toBe(true)
    expect(isFutureDeadline("2026-10-08", "19:00", now, LONDON)).toBe(true)
    expect(isFutureDeadline("2026-10-08", "18:00", now, LONDON)).toBe(false)
    expect(isFutureDeadline("", "10:00", now, VN)).toBe(false)
    expect(todayInZone(VN, now)).toBe("2026-10-09")
    expect(todayInZone(LONDON, now)).toBe("2026-10-08")
  })

  it("suggests tomorrow in the viewer's zone at the old time of day there, 18:00 after an all-day one", () => {
    const now = new Date("2026-10-08T17:30:00Z")
    expect(suggestedNewDeadline("2026-10-01T15:30:00", now, VN)).toEqual({ date: "2026-10-10", time: "15:30" })
    expect(suggestedNewDeadline("2026-10-01T15:30:00", now, LONDON)).toEqual({ date: "2026-10-09", time: "09:30" })
    expect(suggestedNewDeadline(LONDON_ALL_DAY, now, VN)).toEqual({ date: "2026-10-10", time: "18:00" })
    expect(suggestedNewDeadline(null, new Date("2026-12-31T05:00:00Z"), VN)).toEqual({ date: "2027-01-01", time: "18:00" })
  })
})

describe("zone arithmetic", () => {
  it("turns a wall time in a zone into the moment, daylight saving included", () => {
    expect(zonedWallTimeToInstant("2026-10-29", "18:00", VN).toISOString()).toBe("2026-10-29T11:00:00.000Z")
    expect(zonedWallTimeToInstant("2026-07-01", "18:00", LONDON).toISOString()).toBe("2026-07-01T17:00:00.000Z")
    expect(zonedWallTimeToInstant("2026-12-01", "18:00", LONDON).toISOString()).toBe("2026-12-01T18:00:00.000Z")
    expect(startOfDayInZone("2026-10-29", TOKYO).toISOString()).toBe("2026-10-28T15:00:00.000Z")
  })

  it("treats aliases as the same zone", () => {
    expect(sameTimeZone("Asia/Saigon", VN)).toBe(true)
    expect(sameTimeZone(LONDON, VN)).toBe(false)
    expect(canonicalTimeZone("Asia/Saigon")).toBe(canonicalTimeZone(VN))
  })
})

describe("building the save payload", () => {
  it("writes the V103 forms once the new API is live: all day by date + zone", () => {
    setDeadlineWriteMode("current")
    expect(deadlinePayload("2026-10-29", "", LONDON)).toEqual({
      deadlineDate: "2026-10-29",
      deadlineAllDay: true,
      deadlineTimeZone: LONDON,
    })
  })

  it("writes a timed deadline as the instant with the zone's offset", () => {
    setDeadlineWriteMode("current")
    expect(deadlinePayload("2026-10-29", "18:00", VN)).toEqual({
      deadline: "2026-10-29T18:00:00+07:00",
      deadlineAllDay: false,
      deadlineTimeZone: VN,
    })
    expect(deadlinePayload("2026-07-01", "09:30", LONDON)).toEqual({
      deadline: "2026-07-01T09:30:00+01:00",
      deadlineAllDay: false,
      deadlineTimeZone: LONDON,
    })
    expect(deadlinePayload("2026-10-29", "18:00", LA)!.deadline).toBe("2026-10-29T18:00:00-07:00")
  })

  it("round-trips: what was saved reads back as the picked day and time", () => {
    setDeadlineWriteMode("current")
    const write = deadlinePayload("2026-10-29", "18:00", TOKYO)!
    expect(deadlineInputs({ deadline: write.deadline, deadlineTimeZone: write.deadlineTimeZone }, TOKYO)).toEqual({
      date: "2026-10-29",
      time: "18:00",
    })
  })

  it("keeps writing the legacy Vietnam wall time until a response shows the new API (contract §6)", () => {
    setDeadlineWriteMode("auto")
    expect(writesCurrentDeadlineForm()).toBe(false)
    // 18:00 London (GMT) = 01:00 next day in Vietnam.
    expect(deadlinePayload("2026-10-29", "18:00", LONDON)).toEqual({ deadline: "2026-10-30T01:00:00" })
    expect(deadlinePayload("2026-10-29", "", LONDON)).toEqual({ deadline: "2026-10-29T00:00:00" })
    noteDeadlineApiCurrent()
    expect(writesCurrentDeadlineForm()).toBe(true)
    expect(deadlinePayload("2026-10-29", "", LONDON)).toEqual({
      deadlineDate: "2026-10-29",
      deadlineAllDay: true,
      deadlineTimeZone: LONDON,
    })
  })

  it("refuses what isn't a date or a time", () => {
    expect(deadlinePayload("", "", VN)).toBeNull()
    expect(deadlinePayload("2026-10-29", "6pm", VN)).toBeNull()
  })

  it("prefixes a portal request's fields with desired", () => {
    setDeadlineWriteMode("current")
    expect(desiredDeadlinePayload("2026-10-29", "", VN)).toEqual({
      desiredDeadlineDate: "2026-10-29",
      desiredDeadlineAllDay: true,
      desiredDeadlineTimeZone: VN,
    })
    expect(
      readDeadline(
        desiredDeadlineFields({ desiredDeadline: "2026-10-29T16:59:59Z", desiredDeadlineAllDay: true, desiredDeadlineTimeZone: VN })
      )
    ).toMatchObject({ allDay: true, date: "2026-10-29" })
  })
})
