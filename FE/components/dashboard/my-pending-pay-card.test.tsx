import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { getMyPayrollHistory, getMyPendingPay, listPayrollPeriods } from "@/lib/api"
import type { MyPendingPayResponse } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { testPayment } from "@/lib/test-fixtures/payroll-salary"
import MyPendingPayCard from "./my-pending-pay-card"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getMyPendingPay: vi.fn(), getMyPayrollHistory: vi.fn(), listPayrollPeriods: vi.fn() }
})

const plan = { payroll: true }

vi.mock("@/lib/hooks/use-entitlements", () => ({
  useEntitlements: () => ({ hasFeature: () => plan.payroll, loading: false, entitlements: null }),
}))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio" },
    workspaceId: "ws-1",
    workspaces: [{ id: "ws-1", name: "Velox Studio" }],
  }),
}))

function pay(overrides: Partial<MyPendingPayResponse> = {}): MyPendingPayResponse {
  return {
    workspaceId: "ws-1",
    userId: "u-an",
    payrollPeriodId: "pp-oct",
    periodName: "October 2026",
    periodStatus: "OPEN",
    payoutCurrency: "VND",
    payoutRate: 1,
    pendingTaskCount: 2,
    pendingRevenue: 1500000,
    pendingPayout: 1500000,
    overdueExcludedCount: 1,
    overdueExcludedRevenue: 300000,
    overdueExcludedPayout: 300000,
    approvedTaskCount: 3,
    approvedRevenue: 4500000,
    approvedBonus: 0,
    approvedPayout: 4500000,
    approvedByBrand: [
      { brandName: "Ronda", taskCount: 2, revenue: 3000000 },
      { brandName: null, taskCount: 1, revenue: 1500000 },
    ],
    paid: false,
    ratesAsOf: null,
    ratesLive: true,
    ...overrides,
  }
}

beforeEach(() => {
  plan.payroll = true
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(getMyPendingPay).mockReset().mockResolvedValue(okResponse(pay()))
  vi.mocked(getMyPayrollHistory)
    .mockReset()
    .mockResolvedValue(
      okResponse([
        testPayment({ id: "p-new", periodName: "September 2026" }),
        testPayment({
          id: "p-old",
          periodName: "August 2026",
          status: "REVERTED",
          revertedAt: "2026-09-05T10:00:00",
          revertReason: "Paid to the wrong account",
        }),
        testPayment({ id: "p-other", workspaceId: "ws-2", periodName: "Other agency period" }),
      ])
    )
})

describe("MyPendingPayCard (My pay)", () => {
  it("shows in progress, approved by brand and the payments of this workspace", async () => {
    render(<MyPendingPayCard />)

    expect(screen.getByText("My pay")).toBeInTheDocument()
    const progress = (await screen.findByRole("heading", { name: "In progress" })).closest("section")!
    expect(within(progress).getByText("1.500.000 đ")).toBeInTheDocument()
    expect(within(progress).getByText("2 tasks")).toBeInTheDocument()
    expect(within(progress).getByText("1 overdue task (300.000 đ) not counted.")).toBeInTheDocument()

    const approved = screen.getByRole("heading", { name: "Approved, not yet paid" }).closest("section")!
    expect(within(approved).getByText("4.500.000 đ")).toBeInTheDocument()
    expect(within(approved).getByText("Ronda")).toBeInTheDocument()
    expect(within(approved).getByText("No brand")).toBeInTheDocument()

    expect(await screen.findByText("September 2026")).toBeInTheDocument()
    expect(screen.getByText("August 2026")).toBeInTheDocument()
    expect(screen.getByText("Reverted")).toBeInTheDocument()
    expect(screen.getByText("Reverted on 5 Sept 2026: Paid to the wrong account")).toBeInTheDocument()
    expect(screen.queryByText("Other agency period")).not.toBeInTheDocument()
    expect(getMyPendingPay).toHaveBeenCalledWith("ws-1", undefined)
  })

  it("keeps the explanations behind (?) tips and the states in view", async () => {
    render(<MyPendingPayCard />)
    await screen.findByRole("heading", { name: "In progress" })

    // The card's subtitle is now its tip; the workspace name stays as the one visible line.
    const cardTip = screen.getByRole("button", { name: "About My pay" })
    expect(cardTip).toHaveAccessibleDescription(
      "Your own pay in Velox Studio, by payroll period. Only you see these figures."
    )
    expect(screen.getByText("Your own pay in Velox Studio, by payroll period. Only you see these figures.")).not.toBeVisible()
    expect(screen.getByText("Velox Studio", { selector: "[data-slot=card-description]" })).toBeVisible()

    // Each block explains itself behind its own (?).
    expect(screen.getByRole("button", { name: "About In progress" })).toHaveAccessibleDescription(
      "Your tasks still in progress or in review."
    )
    expect(screen.getByText("Your tasks still in progress or in review.")).not.toBeVisible()
    expect(screen.getByRole("button", { name: "About Approved, not yet paid" })).toHaveAccessibleDescription(
      "Completed work of this period, paid once the period is locked and your payment is recorded."
    )
    expect(
      screen.getByText("Completed work of this period, paid once the period is locked and your payment is recorded.")
    ).not.toBeVisible()
    // The overdue warning is a state: it stays printed.
    expect(screen.getByText("1 overdue task (300.000 đ) not counted.")).toBeVisible()
  })

  it("prints the locked state and the rate, and tips how a payment converts", async () => {
    vi.mocked(getMyPendingPay).mockResolvedValue(okResponse(pay({ periodStatus: "LOCKED", payoutCurrency: "USD" })))
    render(<MyPendingPayCard />)

    expect(await screen.findByText("Locked in for this period, waiting for your payment to be recorded.")).toBeVisible()
    expect(screen.getByText(/In USD at today's rate/)).toBeVisible()
    expect(screen.getByRole("button", { name: "About the exchange rate" })).toHaveAccessibleDescription(
      "A payment converts at the rate of its own day."
    )
    expect(screen.getByText("A payment converts at the rate of its own day.")).not.toBeVisible()
  })

  it("reads another period when one is picked", async () => {
    vi.mocked(getMyPendingPay).mockImplementation(async (_ws, periodId) =>
      okResponse(
        periodId === "pp-sep"
          ? pay({ payrollPeriodId: "pp-sep", periodName: "September 2026", periodStatus: "LOCKED", approvedPayout: 9900000, approvedBonus: 900000 })
          : pay()
      )
    )
    render(<MyPendingPayCard />)
    const picker = await screen.findByRole("combobox", { name: "Period" })
    await waitFor(() => expect(picker).toHaveTextContent("October 2026"))

    fireEvent.click(picker)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: /September 2026/ })
    fireEvent.pointerDown(option)
    fireEvent.click(option)

    await waitFor(() => expect(getMyPendingPay).toHaveBeenLastCalledWith("ws-1", "pp-sep"))
    expect(await screen.findByText("Includes a 900.000 đ bonus.")).toBeInTheDocument()
    const approved = screen.getByRole("heading", { name: "Approved, not yet paid" }).closest("section")!
    expect(within(approved).getByText("9.900.000 đ")).toBeInTheDocument()
  })

  it("says so when the period is paid", async () => {
    vi.mocked(getMyPendingPay).mockResolvedValue(
      okResponse(pay({ periodStatus: "CLOSED", paid: true, approvedTaskCount: 0, approvedPayout: 0, approvedByBrand: [] }))
    )
    render(<MyPendingPayCard />)
    expect(await screen.findByText("Paid for this period")).toBeInTheDocument()
  })

  it("never assumes a period exists", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    vi.mocked(getMyPendingPay).mockResolvedValue(
      okResponse(pay({ payrollPeriodId: null, periodName: null, periodStatus: null, pendingTaskCount: 0 }))
    )
    vi.mocked(getMyPayrollHistory).mockResolvedValue(okResponse([]))
    render(<MyPendingPayCard />)
    expect(await screen.findByText("This workspace has no payroll period yet.")).toBeVisible()
    // What happens next waits behind the card's (?).
    expect(screen.getByRole("button", { name: "About My pay" })).toHaveAccessibleDescription(
      "Your own pay in Velox Studio, by payroll period. Only you see these figures. Your pay shows here once an admin creates a payroll period."
    )
    expect(screen.queryByRole("combobox", { name: "Period" })).not.toBeInTheDocument()
    expect(await screen.findByText("No payment recorded for you in this workspace yet.")).toBeInTheDocument()
  })

  it("shows a failed read in English with Retry", async () => {
    vi.mocked(getMyPendingPay)
      .mockRejectedValueOnce(new ApiError(403, "Không có quyền", 1103))
      .mockResolvedValue(okResponse(pay()))
    render(<MyPendingPayCard />)
    expect(await screen.findByText("You don't have access to this workspace.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(await screen.findByRole("heading", { name: "In progress" })).toBeInTheDocument()
  })

  it("retries a failed payment history on its own, without reading the pay again", async () => {
    vi.mocked(getMyPayrollHistory)
      .mockRejectedValueOnce(new ApiError(500, "Lỗi", 9999))
      .mockResolvedValue(okResponse([testPayment({ id: "p-new", periodName: "September 2026" })]))
    render(<MyPendingPayCard />)
    expect(await screen.findByRole("heading", { name: "In progress" })).toBeInTheDocument()
    expect(await screen.findByText("Couldn't load your payments.")).toBeInTheDocument()
    const payReads = vi.mocked(getMyPendingPay).mock.calls.length

    fireEvent.click(screen.getByRole("button", { name: "Retry loading your payments" }))
    expect(await screen.findByText("September 2026")).toBeInTheDocument()
    expect(getMyPayrollHistory).toHaveBeenCalledTimes(2)
    expect(getMyPendingPay).toHaveBeenCalledTimes(payReads)
  })

  it("is not shown on a plan without payroll", () => {
    plan.payroll = false
    const { container } = render(<MyPendingPayCard />)
    expect(container).toBeEmptyDOMElement()
    expect(getMyPendingPay).not.toHaveBeenCalled()
  })
})
