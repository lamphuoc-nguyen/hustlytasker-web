import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useEffect } from "react"
import { render, waitFor } from "@testing-library/react"

import type { CalendarTaskItem } from "@/lib/api/calendar"
import { getCalendarTasks } from "@/lib/api/calendar"
import CalendarView, { taskToEvent } from "./calendar-view"

// Deadline time zones (V103): the calendar draws in the browser's zone — a timed deadline at its local time, an all-day
// one as a whole-day bar on its own date — and asks the API for the window in that zone.

vi.mock("@/lib/api/calendar", () => ({ getCalendarTasks: vi.fn() }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar", role: "OWNER" },
    workspaceId: "ws-1",
    access: null,
    handleAccessError: vi.fn(),
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-workspace-members", () => ({
  useWorkspaceMembers: () => ({ members: [] }),
  memberDisplayName: () => "",
}))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))
// A stand-in grid that reports the visible month (1–31 Oct 2026, local days) once, like the real one on mount.
vi.mock("@/components/reui/event-calendar/event-calendar", () => ({
  EventCalendar: ({ onRangeChange }: { onRangeChange: (arg: { range: { start: Date; end: Date } }) => void }) => {
    useEffect(() => {
      onRangeChange({ range: { start: new Date(2026, 9, 1), end: new Date(2026, 10, 1) } })
    }, [onRangeChange])
    return null
  },
}))

const BASE: CalendarTaskItem = {
  id: "t1",
  title: "Teaser",
  kind: "MEDIA",
  status: "Nhận task",
  deadline: "2026-10-29T11:00:00Z",
  completedAt: null,
  assigneeId: null,
  assigneeName: null,
  clientId: null,
  projectFolderId: null,
  payrollPeriodId: null,
}

beforeEach(() => {
  vi.stubEnv("TZ", "Asia/Tokyo")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.mocked(getCalendarTasks).mockReset()
})

describe("taskToEvent — placing deadlines in the viewer's zone", () => {
  it("draws an all-day deadline on its own date as a whole day, even when that day starts at another time here", () => {
    // All of 29 Oct in London ends at 08:59:59 on the 30th in Tokyo — still drawn on the 29th.
    const event = taskToEvent(
      { ...BASE, deadline: "2026-10-29T23:59:59Z", deadlineAllDay: true, deadlineTimeZone: "Europe/London", deadlineDate: "2026-10-29" },
      undefined,
      "Asia/Tokyo"
    )!
    expect(event.allDay).toBe(true)
    // Tokyo midnights of the 29th and the 30th.
    expect(event.start.toISOString()).toBe("2026-10-28T15:00:00.000Z")
    expect(event.end.toISOString()).toBe("2026-10-29T15:00:00.000Z")
  })

  it("draws a timed deadline at its moment", () => {
    const event = taskToEvent({ ...BASE, deadlineAllDay: false, deadlineTimeZone: "Asia/Ho_Chi_Minh" }, "red", "Asia/Tokyo")!
    expect(event.allDay).toBe(false)
    expect(event.start.toISOString()).toBe("2026-10-29T11:00:00.000Z")
    expect(event.end.getTime() - event.start.getTime()).toBe(30 * 60 * 1000)
    expect(event.color).toBe("red")
  })

  it("still places a legacy Vietnam wall time: 00:00 as the whole day", () => {
    const event = taskToEvent({ ...BASE, deadline: "2026-10-29T00:00:00" }, undefined, "Asia/Tokyo")!
    expect(event.allDay).toBe(true)
    expect(event.start.toISOString()).toBe("2026-10-28T15:00:00.000Z")
  })

  it("skips a task without a deadline it can read", () => {
    expect(taskToEvent({ ...BASE, deadline: "" }, undefined)).toBeNull()
  })
})

describe("CalendarView — the window's zone", () => {
  it("sends the browser's zone with from/to", async () => {
    vi.mocked(getCalendarTasks).mockResolvedValue({ code: 200, message: "ok", data: { items: [], truncated: false, limit: 1000 } })
    render(<CalendarView />)
    await waitFor(() =>
      expect(getCalendarTasks).toHaveBeenCalledWith("ws-1", {
        clientId: undefined,
        projectFolderId: undefined,
        from: "2026-10-01",
        to: "2026-10-31",
        timeZone: "Asia/Tokyo",
      })
    )
  })
})
