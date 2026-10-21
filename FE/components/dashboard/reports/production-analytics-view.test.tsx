import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError, getProductionAnalytics, listPayrollPeriods } from "@/lib/api"
import type { MyAccessResponse, ProductionAnalytics, ReportPeriodScope } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import ProductionAnalyticsView from "./production-analytics-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getProductionAnalytics: vi.fn(), listPayrollPeriods: vi.fn() }
})

/** The caller's resolved access (WP3.E scope line); unknown unless a test sets it. */
const viewer = { access: null as MyAccessResponse | null }

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio" },
    workspaceId: "ws-1",
    workspaceRole: "OWNER",
    access: viewer.access,
  }),
}))

vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()
  return { ...actual, useWorkspaceMembers: () => ({ members: [], loading: false, error: null }) }
})

vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ roots: [], byId: new Map() }),
}))

vi.mock("@/lib/hooks/use-entitlements", () => ({
  useEntitlements: () => ({ hasFeature: () => true }),
}))

function analytics(scope: ReportPeriodScope): ProductionAnalytics {
  return {
    ...scope,
    from: null,
    to: null,
    tasks: 3,
    completed: 1,
    completedWithDueDate: 1,
    onTimeCompleted: 1,
    awaitingInternalReview: 0,
    awaitingClientReview: 0,
    overdue: 0,
    pipeline: { waiting: 1, assigned: 0, inProgress: 1, review: 0, clientReview: 0, overdue: 0, completed: 1 },
    team: [],
    unassignedOpen: 0,
  }
}

const OCT_SCOPE: ReportPeriodScope = {
  periodId: "pp-oct",
  periodName: "October 2026",
  periodStatus: "OPEN",
  periodDefaulted: true,
}

beforeEach(() => {
  viewer.access = null
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(getProductionAnalytics).mockReset()
})

async function pick(name: string | RegExp) {
  const trigger = screen.getByRole("combobox", { name: "Report period" })
  await waitFor(() => expect(trigger).toBeEnabled())
  fireEvent.click(trigger)
  const option = within(await screen.findByRole("listbox")).getByRole("option", { name })
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

describe("ProductionAnalyticsView — scope line (WP3.E, AUDIT 2.9)", () => {
  function analyticsAccess(role: MyAccessResponse["role"], mode: "OWN" | "PROJECTS" | "WORKSPACE", managed: number[] = []): MyAccessResponse {
    return {
      role,
      businessRole: role === "OWNER" ? "OWNER" : role === "ADMIN" ? "SUPERVISOR" : "EDITOR",
      permissions: {
        VIEW_ANALYTICS: { mode, clientIds: mode === "PROJECTS" ? [10] : [], source: "ROLE_DEFAULT" },
      } as MyAccessResponse["permissions"],
      managedProjectIds: managed,
      delegation: null,
    }
  }

  it("a Supervisor's empty analytics says why: own tasks, no managed projects set", async () => {
    viewer.access = analyticsAccess("ADMIN", "OWN")
    vi.mocked(getProductionAnalytics).mockResolvedValue(
      okResponse({ ...analytics(OCT_SCOPE), tasks: 0, completed: 0, completedWithDueDate: 0, onTimeCompleted: 0 })
    )
    render(<ProductionAnalyticsView />)
    expect(screen.getByText("Showing only your own tasks: no managed projects set")).toBeVisible()
    expect(await screen.findByText("No tasks match these filters.")).toBeInTheDocument()
  })

  it("names managed projects for a Supervisor who has them, and the whole folder for an Owner", async () => {
    vi.mocked(getProductionAnalytics).mockResolvedValue(okResponse(analytics(OCT_SCOPE)))
    viewer.access = analyticsAccess("ADMIN", "PROJECTS", [10])
    const { rerender } = render(<ProductionAnalyticsView />)
    expect(screen.getByText("Showing only your managed projects")).toBeInTheDocument()

    viewer.access = analyticsAccess("OWNER", "WORKSPACE")
    rerender(<ProductionAnalyticsView />)
    expect(screen.getByText("Your access covers the whole folder")).toBeInTheDocument()
    await screen.findByText("Showing October 2026 · Open (default)")
  })
})

describe("ProductionAnalyticsView — by payroll period (round C)", () => {
  it("asks for the server's default period and names the one it answered for", async () => {
    vi.mocked(getProductionAnalytics).mockResolvedValue(okResponse(analytics(OCT_SCOPE)))
    render(<ProductionAnalyticsView />)

    expect(await screen.findByText("Showing October 2026 · Open (default)")).toBeInTheDocument()
    expect(screen.getByText("Every task in October 2026.", { selector: "p" })).toBeVisible()
    expect(vi.mocked(getProductionAnalytics).mock.calls[0][1]).toMatchObject({ periodId: undefined })
  })

  it("All periods sends periodId=all and describes the current authorized scope", async () => {
    vi.mocked(getProductionAnalytics).mockImplementation(async (_ws, params) =>
      okResponse(
        analytics(
          params.periodId === "all"
            ? { periodId: null, periodName: null, periodStatus: null, periodDefaulted: false }
            : OCT_SCOPE
        )
      )
    )
    render(<ProductionAnalyticsView />)
    await screen.findByText("Showing October 2026 · Open (default)")

    await pick("All periods")
    expect(await screen.findByText("Showing All periods")).toBeInTheDocument()
    expect(vi.mocked(getProductionAnalytics).mock.lastCall?.[1]).toMatchObject({ periodId: "all" })
    expect(screen.getByText("Every task in your current scope.", { selector: "p" })).toBeVisible()
  })

  it("a picked period goes as its id", async () => {
    vi.mocked(getProductionAnalytics).mockImplementation(async (_ws, params) =>
      okResponse(
        analytics(
          params.periodId === "pp-sep"
            ? { periodId: "pp-sep", periodName: "September 2026", periodStatus: "LOCKED", periodDefaulted: false }
            : OCT_SCOPE
        )
      )
    )
    render(<ProductionAnalyticsView />)
    await screen.findByText("Showing October 2026 · Open (default)")
    await pick(/September 2026/)
    expect(await screen.findByText("Showing September 2026 · Locked")).toBeInTheDocument()
    expect(vi.mocked(getProductionAnalytics).mock.lastCall?.[1]).toMatchObject({ periodId: "pp-sep" })
  })

  it("says when the workspace has no period yet (the whole workspace is shown)", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    vi.mocked(getProductionAnalytics).mockResolvedValue(
      okResponse(analytics({ periodId: null, periodName: null, periodStatus: null, periodDefaulted: true }))
    )
    render(<ProductionAnalyticsView />)
    expect(await screen.findByText("Showing Whole workspace (no payroll period yet)")).toBeInTheDocument()
  })

  it("keeps how things are counted behind (?) tips: the scope line, each stat card and each section", async () => {
    vi.mocked(getProductionAnalytics).mockResolvedValue(
      okResponse({ ...analytics(OCT_SCOPE), completedWithDueDate: 0, onTimeCompleted: 0, timeZone: "Asia/Ho_Chi_Minh" })
    )
    render(<ProductionAnalyticsView />)
    await screen.findByText("Showing October 2026 · Open (default)")

    const counting = "Each task counts once; its outputs and versions aren't extra tasks. Cancelled tasks are left out."
    expect(screen.getByRole("button", { name: "About what's counted" })).toHaveAccessibleDescription(
      `Every task in October 2026. ${counting}`
    )
    // An array tip is one hidden description, its paragraphs joined.
    expect(screen.getByText(counting, { exact: false })).not.toBeVisible()

    // Stat cards: figures and states on the face, descriptions in each card's own (?).
    expect(screen.getByRole("button", { name: "About Tasks" })).toHaveAccessibleDescription(
      "Parents counted once, outputs aren't tasks."
    )
    expect(screen.getByText("1 completed · 2 open")).toBeVisible()
    expect(screen.getByText("Nothing to rate")).toBeVisible()
    expect(screen.getByRole("button", { name: "About On-time delivery" })).toHaveAccessibleDescription(
      "Nothing to rate: no completed task with a due date here — that's not a low score. On time = completed at or before the due date the task had when it was completed (times in Asia/Ho_Chi_Minh). Completed tasks without a due date then aren't counted either way."
    )
    expect(screen.getByRole("button", { name: "About Overdue" })).toHaveAccessibleDescription(
      "Open tasks past their due date."
    )
    expect(screen.getByText("Open tasks past their due date.")).not.toBeVisible()
    // A card without a description gets no (?).
    expect(screen.queryByRole("button", { name: "About Awaiting review" })).not.toBeInTheDocument()

    expect(screen.getByRole("button", { name: "About Open work per person" })).toHaveAccessibleDescription(
      "Team capacity isn't available — tasks carry no hour estimates. These are open task counts."
    )
    expect(screen.getByText("Task counts")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Review your production flow" })).toHaveAccessibleDescription(
      "Use the filters to find delayed work and deliverables waiting for a review — then open them from the project board."
    )
    expect(
      screen.getByText(
        "Use the filters to find delayed work and deliverables waiting for a review — then open them from the project board."
      )
    ).not.toBeVisible()
  })

  it("words a failure in English, never the server's text", async () => {
    vi.mocked(getProductionAnalytics).mockRejectedValue(new ApiError(404, "QA-backend-text", 1603))
    render(<ProductionAnalyticsView />)
    expect(
      await screen.findByText("This payroll period wasn't found in this workspace. Reload and pick another one.")
    ).toBeInTheDocument()
    expect(screen.queryByText("QA-backend-text")).not.toBeInTheDocument()
  })
})
