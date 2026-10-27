import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { MyAccessResponse } from "@/lib/api"
import CalendarView from "./calendar-view"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the Calendar prints its title; what it shows sits behind the (?).

/** The caller's resolved access (WP3.E scope line); unknown unless a test sets it. */
const viewer = { access: null as MyAccessResponse | null }

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar", role: "OWNER" },
    workspaceId: "ws-1",
    access: viewer.access,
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
// The calendar grid itself is out of scope here.
vi.mock("@/components/reui/event-calendar/event-calendar", () => ({ EventCalendar: () => null }))

beforeEach(() => {
  viewer.access = null
})

describe("Calendar — scope line (WP3.E, AUDIT 2.9)", () => {
  function calendarAccess(view: MyAccessResponse["permissions"]["VIEW_CALENDAR"], role: MyAccessResponse["role"] = "MEMBER"): MyAccessResponse {
    return {
      role,
      businessRole: role === "OWNER" ? "OWNER" : role === "ADMIN" ? "SUPERVISOR" : "EDITOR",
      permissions: { VIEW_CALENDAR: view } as MyAccessResponse["permissions"],
      managedProjectIds: [],
      delegation: null,
    }
  }

  it("says whose deadlines it shows, under the title", () => {
    viewer.access = calendarAccess({ mode: "OWN", clientIds: [], source: "ROLE_DEFAULT" })
    const { rerender } = render(<CalendarView />)
    expect(screen.getByText("Showing only your own tasks")).toBeVisible()

    viewer.access = calendarAccess({ mode: "PROJECTS", clientIds: [4], source: "OWNER" }, "ADMIN")
    rerender(<CalendarView />)
    expect(screen.getByText("Showing only your selected projects")).toBeVisible()

    viewer.access = calendarAccess({ mode: "OWN", clientIds: [], source: "ROLE_DEFAULT" }, "ADMIN")
    rerender(<CalendarView />)
    expect(screen.getByText("Showing only your own tasks: no managed projects set")).toBeVisible()
  })

  it("prints no scope while the access isn't known", () => {
    render(<CalendarView />)
    expect(screen.queryByText(/^Showing only|^Your access covers/)).not.toBeInTheDocument()
  })
})

describe("Calendar — help tip", () => {
  it("what the calendar shows is the (?) after its title, not a printed subtitle", () => {
    render(<CalendarView />)
    const help = "Task deadlines within your access, colored by assignee."
    expect(screen.getByRole("heading", { name: "Calendar" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Calendar" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })
})
