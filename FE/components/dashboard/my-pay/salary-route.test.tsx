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
import { testDetail, testDiscrepancy, testPeriodInfo, testTaskWithoutPeriod } from "@/lib/test-fixtures/payroll-salary"
import SalaryRoute, { READ_ONLY_SALARY_TIP } from "./salary-route"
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
    expect(screen.queryByRole("note", { name: "This folder's payroll is read-only for you" })).not.toBeInTheDocument()
    await screen.findByText("October 2026 · Payroll period")
    expect(getPayrollPeriodDetail).toHaveBeenCalledWith("ws-1", "pp-oct")
    expect(getMyPayItems).not.toHaveBeenCalled()
  })

  describe("CO-40 B: a payroll reader opens Salary whatever their folder role; writes follow requireWriter", () => {
    /** The write controls SalaryView shows to a writer on an OPEN period with a member row (An Nguyen). */
    async function expectWriteControls(shown: boolean) {
      await screen.findByText("October 2026 · Payroll period")
      await screen.findByText("An Nguyen")
      const lock = screen.queryByRole("button", { name: "Calculate bonuses" })
      const periodOptions = screen.queryByRole("button", { name: "Period options" })
      const currency = screen.queryByRole("combobox", { name: "An Nguyen's payout currency" })
      if (shown) {
        expect(lock).toBeInTheDocument()
        expect(periodOptions).toBeInTheDocument()
        expect(currency).toBeInTheDocument()
      } else {
        expect(lock).not.toBeInTheDocument()
        expect(periodOptions).not.toBeInTheDocument()
        expect(currency).not.toBeInTheDocument()
      }
    }

    it.each(["ADMIN", "OWNER"])(
      "agency %s with Money who is only an Editor in the folder: the full Salary page, read-only, and says why",
      async (profileRole) => {
        state.profileRole = profileRole
        state.workspaceRole = "MEMBER"
        state.money = "WORKSPACE"
        render(<SalaryPage />)

        expect(screen.getByRole("heading", { level: 1, name: "Salary" })).toBeInTheDocument()
        expect(screen.queryByText("This page isn't available on your account")).not.toBeInTheDocument()
        expect(screen.queryByRole("heading", { name: "My pay" })).not.toBeInTheDocument()

        const note = screen.getByRole("note", { name: "This folder's payroll is read-only for you" })
        expect(note).toHaveTextContent("Read-only")
        expect(note).toHaveTextContent(
          "You're an Editor in October board. Changing this folder's periods, payments and adjustments needs a Supervisor or Owner role in it."
        )
        expect(screen.getByRole("button", { name: "About read-only Salary" })).toHaveAccessibleDescription(
          READ_ONLY_SALARY_TIP.join(" ")
        )

        // Everyone's pay is read (the server's requirePayrollReader allows it) …
        await expectWriteControls(false)
        expect(getPayrollPeriodDetail).toHaveBeenCalledWith("ws-1", "pp-oct")
        expect(screen.getByText("Thu Tran")).toBeInTheDocument()
        // … but no write control, and no Record payment on any row.
        expect(screen.queryByRole("button", { name: /^Record payment/ })).not.toBeInTheDocument()
        expect(getMyPayItems).not.toHaveBeenCalled()
      }
    )

    it("agency Admin with Money who is a Supervisor in the folder: the full Salary page with its write controls, as before", async () => {
      state.profileRole = "ADMIN"
      state.workspaceRole = "ADMIN"
      state.money = "WORKSPACE"
      render(<SalaryRoute />)
      expect(screen.getByRole("heading", { level: 1, name: "Salary" })).toBeInTheDocument()
      expect(screen.queryByRole("note", { name: "This folder's payroll is read-only for you" })).not.toBeInTheDocument()
      await expectWriteControls(true)
    })

    it("the folder's Owner who is an agency Owner with Money: write controls, no read-only line", async () => {
      state.profileRole = "OWNER"
      state.workspaceRole = "OWNER"
      state.money = "WORKSPACE"
      render(<SalaryRoute />)
      expect(screen.queryByRole("note", { name: "This folder's payroll is read-only for you" })).not.toBeInTheDocument()
      await expectWriteControls(true)
    })

    /**
     * A LOCKED period with an unpaid row (An), a paid row (Thu), a change after lock and a task without a period: every
     * write a writer gets there — Revert bonuses, Close period, Record payment, the paid row's Revert menu, row selection,
     * Add adjustment (row breakdown and change after lock), Assign period.
     */
    async function renderLockedPeriod() {
      vi.mocked(getPayrollPeriodDetail).mockResolvedValue(
        okResponse(
          testDetail({
            period: testPeriodInfo({ id: "pp-oct", name: "October 2026", status: "LOCKED" }),
            discrepancyCount: 1,
            tasksWithoutPeriodCount: 1,
            tasksWithoutPeriod: [testTaskWithoutPeriod()],
          })
        )
      )
      vi.mocked(getPayrollDiscrepancies).mockResolvedValue(
        okResponse({
          payrollPeriodId: "pp-oct",
          periodName: "October 2026",
          periodStatus: "LOCKED",
          count: 1,
          discrepancies: [testDiscrepancy()],
        })
      )
      render(<SalaryRoute />)
      await screen.findByText("October 2026 · Payroll period")
      await screen.findByText("Thu Tran")
      await screen.findByText("Brand film")
      // "Tasks without a period" opens by default; the row breakdown holds "Add adjustment".
      fireEvent.click(screen.getByRole("button", { name: "Show An Nguyen's breakdown" }))
    }

    function lockedPeriodWrites() {
      return [
        screen.queryByRole("button", { name: "Revert bonuses" }),
        screen.queryByRole("button", { name: "Close period" }),
        screen.queryByRole("button", { name: "Record payment for An Nguyen" }),
        screen.queryByRole("button", { name: "Paid: options for Thu Tran" }),
        screen.queryByRole("button", { name: "Add adjustment" }),
        screen.queryByRole("button", { name: "Add adjustment for Brand film" }),
        screen.queryByRole("button", { name: "Assign period" }),
        screen.queryByRole("checkbox", { name: "Select Imported reel" }),
      ]
    }

    it("on a locked period, a reader who is only an Editor gets no write control at all", async () => {
      state.profileRole = "ADMIN"
      state.workspaceRole = "MEMBER"
      state.money = "WORKSPACE"
      await renderLockedPeriod()
      expect(screen.getByRole("note", { name: "This folder's payroll is read-only for you" })).toBeInTheDocument()
      // The figures are read …
      expect(screen.getByText("An Nguyen")).toBeInTheDocument()
      expect(screen.getByText("Imported reel")).toBeInTheDocument()
      // … and nothing that writes is on the page.
      for (const control of lockedPeriodWrites()) expect(control).toBeNull()
      expect(screen.queryAllByRole("checkbox")).toHaveLength(0)
    })

    it("on the same locked period, a reader who is a Supervisor gets those write controls (the selectors are real)", async () => {
      state.profileRole = "ADMIN"
      state.workspaceRole = "ADMIN"
      state.money = "WORKSPACE"
      await renderLockedPeriod()
      expect(screen.queryByRole("note", { name: "This folder's payroll is read-only for you" })).not.toBeInTheDocument()
      for (const control of lockedPeriodWrites()) expect(control).toBeInTheDocument()
    })

    it("a non-reader Editor still gets My pay, never the read-only Salary page", async () => {
      state.profileRole = "USER"
      state.workspaceRole = "MEMBER"
      state.money = "WORKSPACE"
      render(<SalaryRoute />)
      expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
      expect(screen.queryByRole("note", { name: "This folder's payroll is read-only for you" })).not.toBeInTheDocument()
      await screen.findByText("No tasks of yours in this period yet.")
      expectNoAgencyWideRead()
    })

    it("an agency Admin who is an Editor without Money on the whole folder gets My pay (no widening)", async () => {
      state.profileRole = "ADMIN"
      state.workspaceRole = "MEMBER"
      state.money = "PROJECTS"
      render(<SalaryRoute />)
      expect(screen.getByRole("heading", { level: 1, name: "My pay" })).toBeInTheDocument()
      await screen.findByText("No tasks of yours in this period yet.")
      expectNoAgencyWideRead()
    })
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
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't check what you can see in this folder.")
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
    expect(screen.getByText("Couldn't load your agency")).toBeInTheDocument()

    state.error = null
    state.workspaceId = null
    rerender(<SalaryRoute />)
    expect(
      screen.getByText("You don't have a folder in Velox Studio yet. A folder appears here when a task in it is assigned to you.")
    ).toBeInTheDocument()
    expectNoAgencyWideRead()
    expect(getMyPendingPay).not.toHaveBeenCalled()
  })
})
