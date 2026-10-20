import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError, getProfileMembers, getTasks, listPayrollPeriods } from "@/lib/api"
import type { PageResponse, TaskListItemResponse } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import FinanceReportView from "./finance-report-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getTasks: vi.fn(), getProfileMembers: vi.fn(), listPayrollPeriods: vi.fn() }
})

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio" },
    workspaceId: "ws-1",
    workspaceRole: "OWNER",
    loading: false,
    error: null,
    reload: () => {},
  }),
}))

vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: { id: "u-1" }, loading: false, error: null, unauthorized: false }),
}))

function page(content: TaskListItemResponse[]): PageResponse<TaskListItemResponse> {
  return {
    content,
    totalElements: content.length,
    totalPages: 1,
    number: 0,
    size: 200,
    first: true,
    last: true,
    empty: content.length === 0,
  }
}

function task(id: string, title: string, periodId: string | null): TaskListItemResponse {
  return {
    id,
    title,
    status: "Hoàn tất",
    assigneeId: null,
    deadline: null,
    jobPriceUSD: 100,
    payrollPeriodId: periodId,
    payrollPeriodName: periodId ? "October 2026" : null,
  } as TaskListItemResponse
}

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getTasks)
    .mockReset()
    .mockImplementation(async (_ws, params) =>
      okResponse(
        page(
          params?.periodId === "pp-oct"
            ? [task("t-1", "October cut", "pp-oct")]
            : [task("t-1", "October cut", "pp-oct"), task("t-2", "Loose cut", null)]
        )
      )
    )
})

describe("FinanceReportView — by payroll period (round C)", () => {
  it("reads the newest open period's tasks by default, and says so", async () => {
    render(<FinanceReportView />)

    expect(await screen.findByText("October cut")).toBeInTheDocument()
    expect(screen.queryByText("Loose cut")).not.toBeInTheDocument()
    expect(screen.getByText("Showing October 2026 · Open (default)")).toBeInTheDocument()
    // The period list is read first: no request for every task goes out before the default is known.
    expect(vi.mocked(getTasks).mock.calls.every(([, params]) => params?.periodId === "pp-oct")).toBe(true)
  })

  it("All periods reads every task of the workspace", async () => {
    render(<FinanceReportView />)
    await screen.findByText("October cut")

    const trigger = screen.getByRole("combobox", { name: "Report period" })
    fireEvent.click(trigger)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: "All periods" })
    fireEvent.pointerDown(option)
    fireEvent.click(option)

    expect(await screen.findByText("Loose cut")).toBeInTheDocument()
    expect(screen.getByText("Showing All periods")).toBeInTheDocument()
    expect(vi.mocked(getTasks).mock.lastCall?.[1]?.periodId).toBeUndefined()
  })

  it("covers the whole workspace while there is no period", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    render(<FinanceReportView />)
    expect(await screen.findByText("Loose cut")).toBeInTheDocument()
    expect(screen.getByText("Showing Whole workspace (no payroll period yet)")).toBeInTheDocument()
  })

  it("explains revenue behind the title's (?) and prints only what the figures leave out", async () => {
    vi.mocked(getTasks).mockResolvedValue(
      okResponse(page([task("t-1", "October cut", "pp-oct"), { ...task("t-3", "Unpriced cut", "pp-oct"), jobPriceUSD: null }]))
    )
    render(<FinanceReportView />)
    await screen.findByText("October cut")

    const about =
      "Revenue is each task's job price in USD. Wages, profit and trends over time aren't available in reports yet."
    expect(screen.getByRole("button", { name: "About Financial Report" })).toHaveAccessibleDescription(about)
    expect(screen.getByText(about)).not.toBeVisible()
    // A gap in the figures is a state: it stays printed.
    expect(screen.getByText("1 task has no price yet.")).toBeVisible()
  })

  it("prints no note when every task has a price", async () => {
    render(<FinanceReportView />)
    await screen.findByText("October cut")
    expect(screen.queryByText(/no price yet/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Only the first 5,000 tasks/)).not.toBeInTheDocument()
  })

  it("still shows the report (every task) when the period list can't be read", async () => {
    vi.mocked(listPayrollPeriods).mockRejectedValue(new ApiError(500, "QA-backend-text", 9999))
    render(<FinanceReportView />)
    expect(await screen.findByText("Loose cut")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument())
    expect(screen.queryByText("QA-backend-text")).not.toBeInTheDocument()
  })
})
