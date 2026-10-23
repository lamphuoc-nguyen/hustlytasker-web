import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { getMyAvailability, getTeamAvailability } from "@/lib/api"
import type { AvailabilityWeekResponse, ScheduleRuleResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import AvailabilityView from "./availability-view"

const workspace = vi.hoisted(() => ({ role: "MEMBER" }))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio" },
    workspaceId: "ws-1",
    workspaceRole: workspace.role,
    loading: false,
    error: null,
    reload: () => {},
  }),
}))

vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()
  return { ...actual, useWorkspaceMembers: () => ({ members: [], loading: false, error: null }) }
})

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getMyAvailability: vi.fn(), getTeamAvailability: vi.fn() }
})

const MONDAY: ScheduleRuleResponse = {
  id: "r-1",
  userId: "u-1",
  dayOfWeek: 1,
  startTime: "09:00",
  endTime: "17:00",
  timezone: "Asia/Ho_Chi_Minh",
  isActive: true,
}

function week(rules: ScheduleRuleResponse[] = []): AvailabilityWeekResponse {
  return { rules, exceptions: [], dailyRecords: [] }
}

beforeEach(() => {
  workspace.role = "MEMBER"
  vi.mocked(getMyAvailability).mockReset().mockResolvedValue(okResponse(week()))
  vi.mocked(getTeamAvailability).mockReset().mockResolvedValue(okResponse(week()))
})

describe("AvailabilityView — each card explains itself behind its own (?)", () => {
  it("tips the page and every card, and keeps the states printed", async () => {
    render(<AvailabilityView />)
    await screen.findByRole("heading", { name: "Working hours" })

    const page =
      "When tasks can be assigned to you. Assigning someone checks the task's deadline against their availability."
    expect(screen.getByRole("button", { name: "About Availability" })).toHaveAccessibleDescription(page)
    expect(screen.getByText(page)).not.toBeVisible()

    // No hours saved: the state stays printed, what saving does is the tip.
    expect(screen.getByText("You haven't set working hours, so tasks can be assigned to you at any time.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Working hours" })).toHaveAccessibleDescription(
      "Once you save hours, days you leave off count as unavailable."
    )

    const timeOff =
      "Time off makes you unavailable for tasks due in that window, even during working hours. Extra hours make you available outside them. Time off wins if the two overlap."
    expect(screen.getByRole("button", { name: "About Time off and extra hours" })).toHaveAccessibleDescription(timeOff)
    expect(screen.getByText(timeOff)).not.toBeVisible()

    const busy =
      "Mark hours on a day when you can't take work. Tasks due in a busy hour can't be assigned to you. “Maybe” is only a note for your team."
    expect(screen.getByRole("button", { name: "About Busy hours" })).toHaveAccessibleDescription(busy)
    expect(screen.getByText(busy)).not.toBeVisible()
    // The instruction under the grid stays.
    expect(screen.getByText("Click an hour to switch between free, busy and maybe.")).toBeVisible()
  })

  it("with hours saved, the Working hours rule is the tip and nothing is printed under the title", async () => {
    vi.mocked(getMyAvailability).mockResolvedValue(okResponse(week([MONDAY])))
    render(<AvailabilityView />)
    await screen.findByRole("heading", { name: "Working hours" })

    const rule =
      "Tasks can only be assigned to you when they're due inside these hours. Days that are off count as unavailable."
    expect(screen.getByRole("button", { name: "About Working hours" })).toHaveAccessibleDescription(rule)
    expect(screen.getByText(rule)).not.toBeVisible()
    expect(screen.queryByText(/You haven't set working hours/)).not.toBeInTheDocument()
  })

  it("tips the Team week card for workspace admins", async () => {
    workspace.role = "OWNER"
    render(<AvailabilityView />)
    fireEvent.click(await screen.findByRole("tab", { name: "Team" }))

    const team = "Everyone's working hours, time off and busy hours. Only each person can change their own."
    expect(await screen.findByRole("button", { name: "About Team week" })).toHaveAccessibleDescription(team)
    expect(screen.getByText(team)).not.toBeVisible()
  })
})
