import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import CalendarView from "./calendar-view"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the Calendar prints its title; what it shows sits behind the (?).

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
// The calendar grid itself is out of scope here.
vi.mock("@/components/reui/event-calendar/event-calendar", () => ({ EventCalendar: () => null }))

describe("Calendar — help tip", () => {
  it("what the calendar shows is the (?) after its title, not a printed subtitle", () => {
    render(<CalendarView />)
    const help = "Task deadlines within your access, colored by assignee."
    expect(screen.getByRole("heading", { name: "Calendar" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Calendar" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })
})
