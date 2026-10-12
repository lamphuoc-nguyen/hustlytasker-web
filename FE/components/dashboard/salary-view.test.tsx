import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ApiResponse, PayrollDataResponse, PayrollEditorRow, PayrollResponse } from "@/lib/api"
import { ApiError, confirmPayrollPayment, getBonusConfig, getPayrollData } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import SalaryView from "./salary-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getPayrollData: vi.fn(), getBonusConfig: vi.fn(), confirmPayrollPayment: vi.fn() }
})

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio" },
    workspaceId: "ws-1",
    workspaceRole: "OWNER",
    workspaces: [],
    selectWorkspace: () => {},
    switchToWorkspace: async () => {},
    loading: false,
    error: null,
    reload: () => {},
  }),
}))

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function editor(overrides: Partial<PayrollEditorRow> = {}): PayrollEditorRow {
  return {
    userId: "u-ed1",
    username: "ed1",
    nickname: "Editor One",
    completedRevenue: 500000,
    pendingRevenue: 0,
    totalPenalty: 0,
    rank: null,
    bonus: null,
    paidBaseSalary: null,
    paidBonus: null,
    paidTotalAmount: null,
    paymentStatus: null,
    paidAt: null,
    payoutCurrency: "VND",
    payoutRate: 1,
    completedPayout: 500000,
    pendingPayout: 0,
    bonusPayout: null,
    paidPayoutCurrency: null,
    paidPayoutAmount: null,
    paidPayoutRate: null,
    ...overrides,
  }
}

function payroll(row: PayrollEditorRow): PayrollDataResponse {
  return {
    month: 8,
    year: 2026,
    lockStatus: { month: 8, year: 2026, isLocked: true, lockedAt: "2026-09-01T00:00:00", lockedBy: "u-owner" },
    editors: [row],
    ratesAsOf: null,
    ratesLive: null,
  }
}

const PAID_ELSEWHERE = editor({
  paidBaseSalary: 500000,
  paidBonus: 0,
  paidTotalAmount: 500000,
  paymentStatus: "PAID",
  paidAt: "2026-09-02T09:00:00",
  paidPayoutCurrency: "VND",
  paidPayoutAmount: 500000,
  paidPayoutRate: 1,
})

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(getPayrollData).mockReset()
  vi.mocked(getBonusConfig).mockReset().mockRejectedValue(new Error("not needed here"))
  vi.mocked(confirmPayrollPayment).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

async function openRecordPayment() {
  render(<SalaryView />)
  const rowButton = await screen.findByRole("button", { name: "Record payment" })
  fireEvent.click(rowButton)
  return screen.findByRole("dialog")
}

describe("SalaryView — Record payment (QA VQ-04)", () => {
  it("closes the stale form and reloads when the payment was already recorded (1594)", async () => {
    vi.mocked(getPayrollData)
      .mockResolvedValueOnce(ok(payroll(editor())))
      .mockResolvedValueOnce(ok(payroll(PAID_ELSEWHERE)))
    vi.mocked(confirmPayrollPayment).mockRejectedValue(
      new ApiError(400, "Lương kỳ này đã được ghi trả — hoàn tác thanh toán trước khi ghi lại số khác", 1594)
    )

    const dialog = await openRecordPayment()
    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    await waitFor(() => expect(getPayrollData).toHaveBeenCalledTimes(2))
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "error",
        title: "Editor One is already paid",
        description: "This payment is already recorded. Revert it first to record different amounts.",
      })
    )
    // The reloaded row offers Paid (with Revert), not Record payment.
    expect(await screen.findByRole("button", { name: "Paid" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Record payment" })).not.toBeInTheDocument()
  })

  it("keeps the form open for any other failure, in English", async () => {
    vi.mocked(getPayrollData).mockResolvedValue(ok(payroll(editor())))
    vi.mocked(confirmPayrollPayment).mockRejectedValue(new ApiError(400, "Tiền thưởng phải đúng bằng số đã tính", 4242))

    const dialog = await openRecordPayment()
    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ type: "error", title: "Couldn't record payment", description: "Please try again." })
      )
    )
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(getPayrollData).toHaveBeenCalledTimes(1)
  })

  it("records and reloads on success", async () => {
    vi.mocked(getPayrollData)
      .mockResolvedValueOnce(ok(payroll(editor())))
      .mockResolvedValueOnce(ok(payroll(PAID_ELSEWHERE)))
    vi.mocked(confirmPayrollPayment).mockResolvedValue(ok({} as PayrollResponse))

    const dialog = await openRecordPayment()
    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ type: "success", title: "Payment recorded for Editor One" })
      )
    )
    expect(confirmPayrollPayment).toHaveBeenCalledWith(
      "ws-1",
      expect.objectContaining({ userId: "u-ed1", baseSalary: 500000, bonus: 0, totalAmount: 500000 })
    )
  })
})
