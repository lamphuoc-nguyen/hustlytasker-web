import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { MyPendingPayResponse, PayrollPeriodListResponse, PayrollResponse } from "@/lib/api"
import type { MyPayItemsResponse } from "@/lib/api/my-pay"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { testPayment } from "@/lib/test-fixtures/payroll-salary"
import MyPayView from "./my-pay-view"

// No `@/lib/api` mock here: the real clients run against a stubbed fetch, so every URL the screen asks for is checked.

const plan = { payroll: true, loading: false }
vi.mock("@/lib/hooks/use-entitlements", () => ({
  useEntitlements: () => ({ hasFeature: () => plan.payroll, loading: plan.loading, entitlements: null }),
}))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio", role: "USER" },
    workspaceId: "ws-1",
    workspaces: [{ id: "ws-1", name: "October board" }],
  }),
}))

vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))

function pay(overrides: Partial<MyPendingPayResponse> = {}): MyPendingPayResponse {
  return {
    workspaceId: "ws-1",
    userId: "u-me",
    payrollPeriodId: "pp-oct",
    periodName: "October 2026",
    periodStatus: "OPEN",
    payoutCurrency: "VND",
    payoutRate: 1,
    pendingTaskCount: 1,
    pendingRevenue: 1000000,
    pendingPayout: 1000000,
    overdueExcludedCount: 0,
    overdueExcludedRevenue: 0,
    overdueExcludedPayout: 0,
    approvedTaskCount: 1,
    approvedRevenue: 2000000,
    approvedBonus: 0,
    approvedPayout: 2000000,
    approvedByBrand: [{ brandName: "Brand A", taskCount: 1, revenue: 2000000 }],
    paid: false,
    ratesAsOf: null,
    ratesLive: true,
    ...overrides,
  }
}

function items(periodId: string | null, overrides: Partial<MyPayItemsResponse> = {}): MyPayItemsResponse {
  return {
    workspaceId: "ws-1",
    payrollPeriodId: periodId,
    periodName: periodId === "pp-sep" ? "September 2026" : "October 2026",
    periodStatus: periodId === "pp-sep" ? "LOCKED" : "OPEN",
    source: periodId === "pp-sep" ? "SNAPSHOT" : "LIVE",
    paid: false,
    payoutCurrency: "VND",
    items: [
      {
        kind: "TASK",
        taskId: periodId === "pp-sep" ? "t-sep" : "t-oct",
        title: periodId === "pp-sep" ? "September reel" : "October teaser",
        status: "Đang thực hiện",
        bucket: "IN_PROGRESS",
        brandName: "Brand A",
        projectName: "Campaign",
        valueVnd: 1000000,
        reason: null,
        deadline: null,
      },
    ],
    ...overrides,
  }
}

const server = {
  periods: testPeriodList() as PayrollPeriodListResponse,
  pending: (periodId: string | null) => pay(periodId === "pp-sep" ? { payrollPeriodId: "pp-sep", periodName: "September 2026", periodStatus: "LOCKED" } : {}),
  items: (periodId: string | null) => items(periodId ?? "pp-oct"),
  history: [
    testPayment({ id: "pay-mine", periodName: "September 2026" }),
    testPayment({ id: "pay-elsewhere", workspaceId: "ws-2", periodName: "Another board's period" }),
  ] as PayrollResponse[],
}

/** Every path (with query) the screen asked for. */
let requested: string[] = []

/** The only routes My pay may call (plan §8.4): own pay, own lines, own payments, and the period list. */
const OWN_SCOPE = [
  /^\/api\/v1\/workspaces\/ws-1\/payroll\/me\/pending(\?periodId=[\w-]+)?$/,
  /^\/api\/v1\/workspaces\/ws-1\/payroll\/me\/items(\?periodId=[\w-]+)?$/,
  /^\/api\/v1\/users\/me\/payroll$/,
  /^\/api\/v1\/workspaces\/ws-1\/payroll\/periods$/,
]

function ok(data: unknown): Response {
  const text = JSON.stringify({ code: 200, message: "Success", data })
  return { status: 200, ok: true, statusText: "OK", text: async () => text } as unknown as Response
}

const fetchMock = vi.fn(async (input: string) => {
  const url = new URL(input)
  const path = url.pathname + url.search
  requested.push(path)
  const periodId = url.searchParams.get("periodId")
  if (url.pathname === "/api/v1/workspaces/ws-1/payroll/periods") return ok(server.periods)
  if (url.pathname === "/api/v1/workspaces/ws-1/payroll/me/pending") return ok(server.pending(periodId))
  if (url.pathname === "/api/v1/workspaces/ws-1/payroll/me/items") return ok(server.items(periodId))
  if (url.pathname === "/api/v1/users/me/payroll") return ok(server.history)
  const text = JSON.stringify({ code: 404, message: "Not found", data: null })
  return { status: 404, ok: false, statusText: "Not Found", text: async () => text } as unknown as Response
})

function expectOnlyOwnScope() {
  expect(requested.length).toBeGreaterThan(0)
  for (const path of requested) {
    expect(OWN_SCOPE.some((rule) => rule.test(path)), `unexpected request ${path}`).toBe(true)
    expect(path).not.toMatch(/u-|userId=|\/members\/|\/periods\/[^/?]+/)
  }
}

beforeEach(() => {
  plan.payroll = true
  plan.loading = false
  requested = []
  resetPayrollPeriodsCache()
  server.periods = testPeriodList()
  server.pending = (periodId) =>
    pay(periodId === "pp-sep" ? { payrollPeriodId: "pp-sep", periodName: "September 2026", periodStatus: "LOCKED" } : {})
  server.items = (periodId) => items(periodId ?? "pp-oct")
  fetchMock.mockClear()
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("MyPayView (D2)", () => {
  it("shows the caller's own period, its tasks and their payments on this board — through own-scope routes only", async () => {
    render(<MyPayView />)

    expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
    expect(screen.getByText("October board")).toBeVisible()
    expect(screen.getByRole("button", { name: "About My pay" })).toHaveAccessibleDescription(
      "Your own pay in October board, by payroll period. Other people's pay isn't shown here."
    )

    const period = screen.getByRole("region", { name: "This period" })
    const progress = (await within(period).findByRole("heading", { name: "In progress" })).closest("section")!
    expect(within(progress).getByText("1.000.000 đ")).toBeInTheDocument()
    expect(within(period).getByText("October 2026 · Open")).toBeInTheDocument()

    const tasks = screen.getByRole("region", { name: "Tasks in this period" })
    expect(await within(tasks).findByRole("button", { name: "October teaser" })).toBeInTheDocument()

    const payments = screen.getByRole("region", { name: "Your payments" })
    expect(await within(payments).findByText("September 2026")).toBeInTheDocument()
    expect(within(payments).queryByText("Another board's period")).not.toBeInTheDocument()

    await waitFor(() => expect(requested).toEqual(expect.arrayContaining([
      "/api/v1/workspaces/ws-1/payroll/me/pending",
      "/api/v1/workspaces/ws-1/payroll/me/items",
      "/api/v1/users/me/payroll",
      "/api/v1/workspaces/ws-1/payroll/periods",
    ])))
    expectOnlyOwnScope()
    // Nothing lime-filled on this page: it holds no action the viewer must take (plan §2.5, one lime button at most).
    expect(document.querySelectorAll(".bg-primary")).toHaveLength(0)
  })

  it("reads the figures and the tasks of the period picked", async () => {
    render(<MyPayView />)
    const picker = await screen.findByRole("combobox", { name: "Period" })
    await waitFor(() => expect(picker).toHaveTextContent("October 2026"))

    fireEvent.click(picker)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: /September 2026/ })
    fireEvent.pointerDown(option)
    fireEvent.click(option)

    const tasks = screen.getByRole("region", { name: "Tasks in this period" })
    expect(await within(tasks).findByRole("button", { name: "September reel" })).toBeInTheDocument()
    expect(await screen.findByText("September 2026 · Locked")).toBeInTheDocument()
    expect(requested).toEqual(
      expect.arrayContaining([
        "/api/v1/workspaces/ws-1/payroll/me/pending?periodId=pp-sep",
        "/api/v1/workspaces/ws-1/payroll/me/items?periodId=pp-sep",
      ])
    )
    expectOnlyOwnScope()
  })

  it("says the plan has no payroll, and reads nothing", () => {
    plan.payroll = false
    render(<MyPayView />)
    expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
    expect(screen.getByText("Your agency's plan doesn't include payroll.")).toBeVisible()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("waits for the plan before reading anything", () => {
    plan.loading = true
    render(<MyPayView />)
    expect(screen.getByLabelText("Loading your pay")).toHaveAttribute("aria-busy", "true")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("never assumes a period exists: the card's copy, no picker and no task list", async () => {
    server.periods = emptyPeriodList()
    server.pending = () => pay({ payrollPeriodId: null, periodName: null, periodStatus: null, pendingTaskCount: 0 })
    server.items = () => items(null, { periodName: null, periodStatus: null, items: [] })
    render(<MyPayView />)

    expect(await screen.findByText("This workspace has no payroll period yet.")).toBeVisible()
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "Period" })).not.toBeInTheDocument())
    expect(screen.queryByRole("region", { name: "Tasks in this period" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About My pay" })).toHaveAccessibleDescription(
      "Your own pay in October board, by payroll period. Other people's pay isn't shown here. Your pay shows here once an admin creates a payroll period."
    )
    expectOnlyOwnScope()
  })

  it("hides the task list while no period is open and none is picked", async () => {
    server.pending = () => pay({ payrollPeriodId: null, periodName: null, periodStatus: null })
    server.items = () => items(null, { items: [] })
    render(<MyPayView />)
    expect(
      await screen.findByText("No payroll period is open right now. Pick a period to see your pay in it.")
    ).toBeVisible()
    expect(screen.queryByRole("region", { name: "Tasks in this period" })).not.toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Period" })).toBeInTheDocument()
  })

  it("renders the same when browser storage throws — and never touches it", async () => {
    const touched: string[] = []
    const blocked = {
      get() {
        touched.push("storage")
        throw new Error("Storage is disabled")
      },
      configurable: true,
    }
    const local = Object.getOwnPropertyDescriptor(window, "localStorage")
    const session = Object.getOwnPropertyDescriptor(window, "sessionStorage")
    Object.defineProperty(window, "localStorage", blocked)
    Object.defineProperty(window, "sessionStorage", blocked)
    try {
      render(<MyPayView />)
      expect(await screen.findByRole("button", { name: "October teaser" })).toBeInTheDocument()
      expect(await screen.findByText("September 2026")).toBeInTheDocument()
      expect(touched).toEqual([])
    } finally {
      if (local) Object.defineProperty(window, "localStorage", local)
      if (session) Object.defineProperty(window, "sessionStorage", session)
    }
  })
})
