import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ApiResponse, AvailabilityWeekResponse } from "@/lib/api"
import { ApiError, getTeamAvailability } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import WorkloadCapacityPanel from "./workload-capacity-panel"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getTeamAvailability: vi.fn() }
})

const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/

const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "u-owner", role: "OWNER", username: "owner", displayName: "Owner", avatarUrl: null },
  { userId: "u-ed1", role: "MEMBER", username: "ed1", displayName: "Editor One", avatarUrl: null },
  { userId: "u-ed2", role: "MEMBER", username: "ed2", displayName: "Editor Two", avatarUrl: null },
]

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function rule(userId: string, dayOfWeek: number) {
  return {
    id: `${userId}-${dayOfWeek}`,
    userId,
    dayOfWeek,
    startTime: "09:00:00",
    endTime: "17:00:00",
    timezone: "Asia/Ho_Chi_Minh",
    isActive: true,
  }
}

function renderPanel() {
  render(<WorkloadCapacityPanel workspaceId="ws-1" members={MEMBERS} canReadTeam available={false} />)
}

beforeEach(() => {
  vi.mocked(getTeamAvailability).mockReset()
})

describe("WorkloadCapacityPanel", () => {
  it("asks for the week as local date-times, the format the availability endpoint binds", async () => {
    const week: AvailabilityWeekResponse = {
      rules: [1, 2, 3, 4, 5].flatMap((d) => [rule("u-ed1", d), rule("u-ed2", d)]),
      exceptions: [],
      dailyRecords: [],
    }
    vi.mocked(getTeamAvailability).mockResolvedValue(ok(week))
    renderPanel()

    expect(await screen.findByText(/Monday – Friday — 2 of 2 editors/)).toBeInTheDocument()
    expect(screen.getByText("About 40 h per editor per week · 80 h in total")).toBeInTheDocument()

    expect(getTeamAvailability).toHaveBeenCalledTimes(1)
    const [workspaceId, start, end] = vi.mocked(getTeamAvailability).mock.calls[0]
    expect(workspaceId).toBe("ws-1")
    expect(start).toMatch(LOCAL_DATE_TIME)
    expect(end).toMatch(LOCAL_DATE_TIME)
    expect(start.endsWith("T00:00:00")).toBe(true)
    expect(end.endsWith("T23:59:59")).toBe(true)
  })

  it("shows English when the read fails, never the backend's Vietnamese message", async () => {
    vi.mocked(getTeamAvailability).mockRejectedValue(new ApiError(400, "Tham số 'start' không đúng định dạng.", 400))
    renderPanel()

    // Working days and Weekly capacity both fall back to the error.
    expect(await screen.findAllByText("Couldn't read the team's working hours.")).toHaveLength(2)
    expect(screen.queryByText(/Tham số|không đúng định dạng/)).not.toBeInTheDocument()
  })
})
