import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import {
  getBonusConfig,
  getMyPayrollHistory,
  getMyPendingPay,
  getPayrollDiscrepancies,
  getPayrollPeriodDetail,
  getPayrollPeriodRanking,
  getProfileMembers,
  getWorkspaceMembers,
  listPayrollPeriods,
} from "@/lib/api"
import type { AccessMode } from "@/lib/api"
import { getMyPayItems } from "@/lib/api/my-pay"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { testDetail, testPeriodInfo } from "@/lib/test-fixtures/payroll-salary"
import SalaryRoute from "./salary-route"
import SalaryPage from "@/app/(dashboard)/dashboard/salary/page"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    listPayrollPeriods: vi.fn(),
    getPayrollPeriodDetail: vi.fn(),
    getPayrollPeriodRanking: vi.fn(),
    getPayrollDiscrepancies: vi.fn(),
    getBonusConfig: vi.fn(),
    getWorkspaceMembers: vi.fn(),
    getProfileMembers: vi.fn(),
    getMyPendingPay: vi.fn(),
    getMyPayrollHistory: vi.fn(),
  }
})
vi.mock("@/lib/api/my-pay", () => ({ getMyPayItems: vi.fn() }))

vi.mock("@/lib/hooks/use-entitlements", () => ({
  useEntitlements: () => ({ hasFeature: () => true, loading: false, entitlements: null }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: { id: "u-me", role: "USER" }, loading: false, error: null, unauthorized: false }),
}))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))

const refreshAccess = vi.fn()
const reloadWorkspace = vi.fn()

const state = {
  loading: false,
  error: null as string | null,
  hasProfile: true,
  profileRole: "USER" as string | null,
  workspaceId: "ws-1" as string | null,
  workspaceRole: "MEMBER" as string,
  money: "OFF" as AccessMode | null,
  accessLoading: false,
}

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: state.hasProfile ? { id: "p-1", name: "Velox Studio", role: state.profileRole } : null,
    workspaceId: state.workspaceId,
    workspaceRole: state.workspaceRole,
    workspaces: [{ id: "ws-1", name: "October board" }],
    access:
      state.money === null
        ? null
        : { role: state.workspaceRole, permissions: { VIEW_MONEY: { mode: state.money, clientIds: [], source: "OWNER" } } },
    accessLoading: state.accessLoading,
    refreshAccess,
    loading: state.loading,
    error: state.error,
    reload: reloadWorkspace,
  }),
}))

/** Every agency-wide payroll read the Salary page makes — none may run for a non-reader. */
const AGENCY_WIDE = [
  getPayrollPeriodDetail,
  getPayrollPeriodRanking,
  getPayrollDiscrepancies,
  getBonusConfig,
  getWorkspaceMembers,
  getProfileMembers,
]

function expectNoAgencyWideRead() {
  for (const call of AGENCY_WIDE) expect(vi.mocked(call)).not.toHaveBeenCalled()
}

beforeEach(() => {
  Object.assign(state, {
    loading: false,
    error: null,
    hasProfile: true,
    profileRole: "USER",
    workspaceId: "ws-1",
    workspaceRole: "MEMBER",
    money: "OFF",
    accessLoading: false,
  })
  refreshAccess.mockReset()
  reloadWorkspace.mockReset()
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(getPayrollPeriodDetail)
    .mockReset()
    .mockResolvedValue(okResponse(testDetail({ period: testPeriodInfo({ id: "pp-oct", name: "October 2026", status: "OPEN", lockedAt: null }) })))
  vi.mocked(getPayrollPeriodRanking).mockReset()
  vi.mocked(getPayrollDiscrepancies).mockReset()
  vi.mocked(getBonusConfig).mockReset().mockResolvedValue(okResponse({ profileId: "p-1", maxTiers: 10, tiers: [] }))
  vi.mocked(getWorkspaceMembers).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getMyPendingPay).mockReset().mockResolvedValue(
    okResponse({
      workspaceId: "ws-1",
      userId: "u-me",
      payrollPeriodId: "pp-oct",
      periodName: "October 2026",
      periodStatus: "OPEN",
      payoutCurrency: "VND",
      payoutRate: 1,
      pendingTaskCount: 0,
      pendingRevenue: 0,
      pendingPayout: 0,
      overdueExcludedCount: 0,
      overdueExcludedRevenue: 0,
      overdueExcludedPayout: 0,
      approvedTaskCount: 0,
      approvedRevenue: 0,
      approvedBonus: 0,
      approvedPayout: 0,
      approvedByBrand: [],
      paid: false,
      ratesAsOf: null,
      ratesLive: true,
    })
  )
  vi.mocked(getMyPayrollHistory).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getMyPayItems).mockReset().mockResolvedValue(
    okResponse({
      workspaceId: "ws-1",
      payrollPeriodId: "pp-oct",
      periodName: "October 2026",
      periodStatus: "OPEN",
      source: "LIVE",
      paid: false,
      payoutCurrency: "VND",
      items: [],
    })
  )
})

describe("Salary route (D2)", () => {
  it("gives an Editor My pay and never mounts the Salary page", async () => {
    render(<SalaryPage />)
    expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
    expect(await screen.findByText("No tasks of yours in this period yet.")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Salary" })).not.toBeInTheDocument()
    expect(screen.queryByText("This page isn't available on your account")).not.toBeInTheDocument()
    expectNoAgencyWideRead()
  })

  it("decides at once for a team USER, even before the board access has arrived", async () => {
    state.money = null
    state.accessLoading = true
    render(<SalaryRoute />)
    expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
    await screen.findByText("No tasks of yours in this period yet.")
    expectNoAgencyWideRead()
  })

  it("gives a team-USER Supervisor My pay even with Money on the whole board (Salary needs an agency admin)", async () => {
    state.workspaceRole = "ADMIN"
    state.money = "WORKSPACE"
    render(<SalaryRoute />)
    expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
    await screen.findByText("No tasks of yours in this period yet.")
    expectNoAgencyWideRead()
  })

  it.each(["OFF", "OWN", "PROJECTS"] as AccessMode[])(
    "gives an agency ADMIN without Money on the whole board (%s) My pay, not a refusal",
    async (money) => {
      state.profileRole = "ADMIN"
      state.workspaceRole = "ADMIN"
      state.money = money
      render(<SalaryRoute />)
      expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
      await screen.findByText("No tasks of yours in this period yet.")
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
      expectNoAgencyWideRead()
    }
  )

  it("gives a payroll reader the full Salary page, unchanged", async () => {
    state.profileRole = "OWNER"
    state.workspaceRole = "OWNER"
    state.money = "WORKSPACE"
    render(<SalaryRoute />)
    expect(screen.getByRole("heading", { level: 1, name: "Salary" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "My pay" })).not.toBeInTheDocument()
    await screen.findByText("October 2026 · Payroll period")
    expect(getPayrollPeriodDetail).toHaveBeenCalledWith("ws-1", "pp-oct")
    expect(getMyPayItems).not.toHaveBeenCalled()
  })

  it("keeps the Salary page's own gate for a reader who doesn't manage the board", () => {
    state.profileRole = "ADMIN"
    state.workspaceRole = "MEMBER"
    state.money = "WORKSPACE"
    render(<SalaryRoute />)
    expect(screen.getByText("This page isn't available on your account")).toBeInTheDocument()
    expectNoAgencyWideRead()
  })

  it("shows neither view while an agency admin's access is loading", () => {
    state.profileRole = "ADMIN"
    state.money = null
    state.accessLoading = true
    const { container } = render(<SalaryRoute />)
    expect(container.querySelector("[aria-busy=true]")).not.toBeNull()
    expect(screen.queryByRole("heading", { name: "Salary" })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "My pay" })).not.toBeInTheDocument()
    expectNoAgencyWideRead()
    expect(getMyPendingPay).not.toHaveBeenCalled()
  })

  it("asks to retry when an agency admin's access couldn't be read, and shows neither view", () => {
    state.profileRole = "OWNER"
    state.money = null
    state.accessLoading = false
    render(<SalaryRoute />)
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't check what you can see on this board.")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(refreshAccess).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole("heading", { name: "Salary" })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "My pay" })).not.toBeInTheDocument()
    expectNoAgencyWideRead()
  })

  it("waits for the workspace, and says when it failed or there's no board", () => {
    state.loading = true
    const { container, rerender } = render(<SalaryRoute />)
    expect(container.querySelector("[aria-busy=true]")).not.toBeNull()

    state.loading = false
    state.error = "Network down"
    rerender(<SalaryRoute />)
    expect(screen.getByText("Couldn't load your workspace")).toBeInTheDocument()

    state.error = null
    state.workspaceId = null
    rerender(<SalaryRoute />)
    expect(screen.getByText("No workspace found in Velox Studio yet.")).toBeInTheDocument()
    expectNoAgencyWideRead()
    expect(getMyPendingPay).not.toHaveBeenCalled()
  })
})
