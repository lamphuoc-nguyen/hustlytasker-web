import { describe, expect, it } from "vitest"

import { formatAgencyTime, formatViewerTime, isReopenPending, reopenNoticeText } from "@/lib/client-review-time"

// 2026-10-08 10:00 in Vietnam (UTC+7, no daylight saving).
const NOW = new Date("2026-10-08T03:00:00Z")

describe("formatAgencyTime", () => {
  it("shows only the Vietnam time when it is today there", () => {
    expect(formatAgencyTime("2026-10-08T07:35:00Z", NOW)).toBe("14:35")
  })

  it("uses the 24-hour clock with two digits", () => {
    expect(formatAgencyTime("2026-10-08T02:05:00Z", NOW)).toBe("09:05")
  })

  it("adds the date when the time falls on another day in Vietnam", () => {
    // 2026-10-08 18:30 UTC is already 01:30 on 9 Oct in Vietnam.
    expect(formatAgencyTime("2026-10-08T18:30:00Z", NOW)).toBe("01:30 on 9 Oct")
  })

  it("judges 'today' by Vietnam's calendar, not UTC's", () => {
    // 23:30 UTC on 7 Oct is 06:30 on 8 Oct in Vietnam — today there.
    expect(formatAgencyTime("2026-10-07T23:30:00Z", NOW)).toBe("06:30")
  })

  it("adds the year when it isn't this year", () => {
    expect(formatAgencyTime("2027-01-09T07:35:00Z", NOW)).toBe("14:35 on 9 Jan 2027")
  })

  it("returns null for an unreadable value", () => {
    expect(formatAgencyTime("not a date", NOW)).toBeNull()
  })
})

describe("formatViewerTime", () => {
  it("shows the time on the viewer's own clock", () => {
    // 07:35 UTC = 08:35 in London (BST), 14:35 in Vietnam — both 8 Oct, today there at NOW.
    expect(formatViewerTime("2026-10-08T07:35:00Z", NOW, "Europe/London")).toBe("08:35")
    expect(formatViewerTime("2026-10-08T07:35:00Z", NOW, "Asia/Ho_Chi_Minh")).toBe("14:35")
    // New York (EDT): NOW is 23:00 on 7 Oct there, so 03:35 on 8 Oct is tomorrow for that viewer.
    expect(formatViewerTime("2026-10-08T07:35:00Z", NOW, "America/New_York")).toBe("03:35 on 8 Oct")
  })

  it("decides 'today' on the viewer's calendar, not Vietnam's", () => {
    // NOW is still 7 Oct in Los Angeles (20:00 PDT); 07:35 UTC on 8 Oct is 00:35 there — tomorrow for that viewer.
    expect(formatViewerTime("2026-10-08T07:35:00Z", NOW, "America/Los_Angeles")).toBe("00:35 on 8 Oct")
    // 22:30 UTC on 8 Oct is still 8 Oct in London (23:30 BST) but already 9 Oct in Vietnam (05:30).
    expect(formatViewerTime("2026-10-08T22:30:00Z", NOW, "Europe/London")).toBe("23:30")
    expect(formatViewerTime("2026-10-08T22:30:00Z", NOW, "Asia/Ho_Chi_Minh")).toBe("05:30 on 9 Oct")
  })

  it("adds the year when it is not this year", () => {
    expect(formatViewerTime("2027-01-09T07:35:00Z", NOW, "Europe/London")).toBe("07:35 on 9 Jan 2027")
  })

  it("uses the browser's zone when none is given", () => {
    const expected = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
      new Date("2026-10-08T03:30:00Z")
    )
    expect(formatViewerTime("2026-10-08T03:30:00Z", NOW)).toMatch(new RegExp(`^${expected}( on .+)?$`))
  })

  it("returns null for an unreadable value", () => {
    expect(formatViewerTime("not a date", NOW, "Europe/London")).toBeNull()
  })
})

describe("reopenNoticeText", () => {
  it("names the time on the client's own clock and how to send now", () => {
    expect(reopenNoticeText("2026-10-08T07:35:00Z", NOW, "Europe/London")).toBe(
      "Your notes will be sent to the team at 08:35 (your time). Press Request changes to send now."
    )
  })

  it("includes the date when it is not today for the client", () => {
    expect(reopenNoticeText("2026-10-09T07:35:00Z", NOW, "Europe/London")).toBe(
      "Your notes will be sent to the team at 08:35 on 9 Oct (your time). Press Request changes to send now."
    )
  })

  it("never claims Vietnam time on the client's page", () => {
    expect(reopenNoticeText("2026-10-08T07:35:00Z", NOW)).toMatch(/\(your time\)/)
    expect(reopenNoticeText("2026-10-08T07:35:00Z", NOW)).not.toMatch(/Vietnam/)
  })

  it("says nothing without a time", () => {
    expect(reopenNoticeText(null, NOW)).toBeNull()
    expect(reopenNoticeText(undefined, NOW)).toBeNull()
    expect(reopenNoticeText("", NOW)).toBeNull()
  })

  it("says nothing once the time has passed", () => {
    expect(reopenNoticeText("2026-10-08T02:59:00Z", NOW)).toBeNull()
    expect(reopenNoticeText(NOW.toISOString(), NOW)).toBeNull()
  })

  it("says nothing for an unreadable value", () => {
    expect(reopenNoticeText("soon", NOW)).toBeNull()
  })
})

describe("isReopenPending", () => {
  it("is true only while the time is still ahead", () => {
    expect(isReopenPending("2026-10-08T03:30:00Z", NOW)).toBe(true)
    expect(isReopenPending(NOW.toISOString(), NOW)).toBe(false)
    expect(isReopenPending("2026-10-08T02:59:00Z", NOW)).toBe(false)
  })

  it("is false without a readable time", () => {
    expect(isReopenPending(null, NOW)).toBe(false)
    expect(isReopenPending(undefined, NOW)).toBe(false)
    expect(isReopenPending("soon", NOW)).toBe(false)
  })
})
