import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { AccessPermissionView, AnalyticsEntryResponse, ApiResponse, MyAccessResponse } from "@/lib/api"
import { ApiError, BILLING_FEATURE_NOT_IN_PLAN, getTeamAnalytics, listPayrollPeriods } from "@/lib/api"
import * as analyticsClient from "@/lib/api/analytics"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import TeamPerformanceView from "./team-performance-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getTeamAnalytics: vi.fn(), listPayrollPeriods: vi.fn() }
})

/** The caller's resolved access (WP3.E scope line); unknown unless a test sets it. */
const viewer = { access: null as MyAccessResponse | null }

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio" },
    workspaceId: "ws-1",
    workspaceRole: "OWNER",
    workspaces: [],
    access: viewer.access,
    selectWorkspace: () => {},
    switchToWorkspace: async () => {},
    loading: false,
    error: null,
    reload: () => {},
  }),
}))

function workloadAccess(role: MyAccessResponse["role"], workload: AccessPermissionView): MyAccessResponse {
  return {
    role,
    businessRole: role === "OWNER" ? "OWNER" : role === "ADMIN" ? "SUPERVISOR" : "EDITOR",
    permissions: { VIEW_WORKLOAD: workload } as MyAccessResponse["permissions"],
    managedProjectIds: [],
    delegation: null,
  }
}

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

beforeEach(() => {
  viewer.access = null
  vi.mocked(getTeamAnalytics).mockReset()
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
})

describe("TeamPerformanceView — round A2 (penalty points, error logs and grades removed)", () => {
  it("lists completed tasks per person in the server's order, with no penalty, error log or grade", async () => {
    const rows: AnalyticsEntryResponse[] = [
      { id: "u-1", username: "Ana", completedTasks: 5 },
      { id: "u-2", username: "Binh", completedTasks: 1 },
    ]
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok(rows))

    render(<TeamPerformanceView />)

    const list = await screen.findByRole("list")
    const items = within(list).getAllByRole("listitem")
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent("Ana")
    expect(items[0]).toHaveTextContent("5 completed tasks")
    expect(items[1]).toHaveTextContent("Binh")
    expect(items[1]).toHaveTextContent("1 completed task")
    expect(screen.getByText(/6 completed tasks across 2 people/)).toBeInTheDocument()
    expect(getTeamAnalytics).toHaveBeenCalledWith("ws-1", undefined, { clientId: undefined, projectFolderId: undefined })

    // Nothing to expand any more: the rows are not buttons and nothing mentions penalties, errors or ranks. The one
    // button is the title's (?).
    expect(within(list).queryByRole("button")).not.toBeInTheDocument()
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["About Workload"])
    expect(document.body.textContent ?? "").not.toMatch(/penalt|error|rank|grade/i)
  })

  it("explains the page behind the title's (?)", async () => {
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok([]))
    render(<TeamPerformanceView />)

    const tip = await screen.findByRole("button", { name: "About Workload" })
    expect(tip).toHaveAccessibleDescription("Completed tasks within your access and the selected project or subfolder.")
    expect(screen.getByText("Completed tasks within your access and the selected project or subfolder.")).not.toBeVisible()
  })

  it("shows the empty state when nobody has completed a task", async () => {
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok([]))

    render(<TeamPerformanceView />)

    // Round C: the default scope is the newest open period.
    expect(await screen.findByText("No completed tasks in this period yet.")).toBeInTheDocument()
  })

  it("WP3.E: a Supervisor with no managed project reads why the list is short (one visible scope line)", async () => {
    viewer.access = workloadAccess("ADMIN", { mode: "OWN", clientIds: [], source: "ROLE_DEFAULT" })
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok([]))
    render(<TeamPerformanceView />)
    expect(screen.getByText("Showing only your own tasks: no managed projects set")).toBeVisible()
    expect(await screen.findByText("No completed tasks in this period yet.")).toBeInTheDocument()
  })

  it("WP3.E: the scope line follows the caller's Workload scope, and is absent while it isn't known", async () => {
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok([]))
    viewer.access = workloadAccess("OWNER", { mode: "WORKSPACE", clientIds: [], source: "ROLE_DEFAULT" })
    const { rerender } = render(<TeamPerformanceView />)
    expect(screen.getByText("Your access covers the whole folder")).toBeInTheDocument()

    viewer.access = workloadAccess("ADMIN", { mode: "PROJECTS", clientIds: [10], source: "ROLE_DEFAULT" })
    rerender(<TeamPerformanceView />)
    expect(screen.getByText("Showing only your managed projects")).toBeInTheDocument()

    viewer.access = null
    rerender(<TeamPerformanceView />)
    expect(screen.queryByText(/^Showing only|^Your access covers/)).not.toBeInTheDocument()
    await screen.findByText("No completed tasks in this period yet.")
  })

  it("points to the plans when team analytics are not in the plan", async () => {
    vi.mocked(getTeamAnalytics).mockRejectedValue(new ApiError(403, "x", BILLING_FEATURE_NOT_IN_PLAN))

    render(<TeamPerformanceView />)

    expect(await screen.findByRole("link", { name: "See plans" })).toHaveAttribute(
      "href",
      "/dashboard/settings/billing",
    )
  })

  it("has no client for the removed error-log routes", () => {
    expect(Object.keys(analyticsClient).sort()).toEqual([
      "getLeaderboard",
      "getTeamAnalytics",
      "getUserPerformance",
      "refreshLeaderboard",
    ])
  })
})

describe("TeamPerformanceView — by payroll period (round C)", () => {
  const ROWS: AnalyticsEntryResponse[] = [{ id: "u-1", username: "Ana", completedTasks: 2 }]

  async function pick(name: string | RegExp) {
    const trigger = screen.getByRole("combobox", { name: "Report period" })
    await waitFor(() => expect(trigger).toBeEnabled())
    fireEvent.click(trigger)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
  }

  it("starts on the server's default period and says which one it is", async () => {
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok(ROWS))
    render(<TeamPerformanceView />)

    expect(await screen.findByText("Showing October 2026 · Open (default)")).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Report period" })).toHaveTextContent("October 2026")
    expect(getTeamAnalytics).toHaveBeenCalledWith("ws-1", undefined, { clientId: undefined, projectFolderId: undefined })
    expect(await screen.findByRole("heading", { name: "October 2026" })).toBeInTheDocument()
  })

  it("reads one period, or all of them, when picked", async () => {
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok(ROWS))
    render(<TeamPerformanceView />)
    await screen.findByText("Showing October 2026 · Open (default)")

    await pick(/September 2026/)
    await waitFor(() => expect(getTeamAnalytics).toHaveBeenLastCalledWith("ws-1", "pp-sep", { clientId: undefined, projectFolderId: undefined }))
    expect(await screen.findByText("Showing September 2026 · Locked")).toBeInTheDocument()

    await pick("All periods")
    await waitFor(() => expect(getTeamAnalytics).toHaveBeenLastCalledWith("ws-1", "all", { clientId: undefined, projectFolderId: undefined }))
    expect(await screen.findByText("Showing All periods")).toBeInTheDocument()
    expect(await screen.findByRole("heading", { name: "This workspace" })).toBeInTheDocument()
  })

  it("covers the whole workspace while there is no period, and says so", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    vi.mocked(getTeamAnalytics).mockResolvedValue(ok([]))
    render(<TeamPerformanceView />)
    expect(await screen.findByText("Showing Whole workspace (no payroll period yet)")).toBeInTheDocument()
    expect(await screen.findByText("No completed tasks in this workspace yet.")).toBeInTheDocument()
  })

  it("words a refused period (1603) in English", async () => {
    vi.mocked(getTeamAnalytics).mockImplementation(async (_ws, periodId) => {
      if (periodId === "pp-aug") throw new ApiError(404, "QA-backend-text", 1603)
      return ok(ROWS)
    })
    render(<TeamPerformanceView />)
    await screen.findByText("Showing October 2026 · Open (default)")
    await pick(/August 2026/)
    expect(
      await screen.findByText("This payroll period wasn't found in this workspace. Reload and pick another one.")
    ).toBeInTheDocument()
    expect(screen.queryByText("QA-backend-text")).not.toBeInTheDocument()
  })
})
