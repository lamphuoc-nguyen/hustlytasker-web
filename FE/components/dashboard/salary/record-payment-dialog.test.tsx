import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { recordPayrollPayment, revertPayrollPayment } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { testEditor, testPayment } from "@/lib/test-fixtures/payroll-salary"
import { toast } from "@/components/ui/toast"
import RecordPaymentDialog from "./record-payment-dialog"
import RevertPaymentDialog from "./revert-payment-dialog"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, recordPayrollPayment: vi.fn(), revertPayrollPayment: vi.fn() }
})

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(recordPayrollPayment).mockReset()
  vi.mocked(revertPayrollPayment).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderRecord(row = testEditor()) {
  const onOpenChange = vi.fn()
  const onRecorded = vi.fn()
  render(
    <RecordPaymentDialog
      workspaceId="ws-1"
      periodId="pp-sep"
      periodName="September 2026"
      row={row}
      onOpenChange={onOpenChange}
      onRecorded={onRecorded}
    />
  )
  return { dialog: screen.getByRole("dialog"), onOpenChange, onRecorded }
}

describe("RecordPaymentDialog (VX-PAYROLL-CONFIRM)", () => {
  it("shows the server's base, the bonus and the total, and records the computed base", async () => {
    vi.mocked(recordPayrollPayment).mockResolvedValue(okResponse(testPayment()))
    const { dialog, onOpenChange, onRecorded } = renderRecord()

    expect(within(dialog).getByText("An Nguyen · September 2026")).toBeInTheDocument()
    expect(within(dialog).getByText("9.000.000 đ")).toBeInTheDocument()
    expect(within(dialog).getByText("Bonus (Rank 1)")).toBeInTheDocument()
    expect(within(dialog).getByText("9.900.000 đ")).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))

    await waitFor(() => expect(recordPayrollPayment).toHaveBeenCalledWith("ws-1", "pp-sep", { userId: "u-an" }))
    await waitFor(() => expect(onRecorded).toHaveBeenCalled())
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Payment recorded for An Nguyen" }))
  })

  it("needs a reason to record a different base, and sends both", async () => {
    vi.mocked(recordPayrollPayment).mockResolvedValue(okResponse(testPayment({ baseSalary: 8500000 })))
    const { dialog } = renderRecord()

    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Record a different base" }))
    const base = within(dialog).getByLabelText("Base to record (VND)")
    expect(base).toHaveValue("9.000.000")
    fireEvent.change(base, { target: { value: "8500000" } })
    expect(base).toHaveValue("8.500.000")
    // Both figures side by side.
    expect(within(dialog).getByText("8.500.000 đ")).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))
    expect(await within(dialog).findByText("Add a reason for recording a different base.")).toBeInTheDocument()
    expect(recordPayrollPayment).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText(/Reason for the change/), { target: { value: "One cut redone" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))
    await waitFor(() =>
      expect(recordPayrollPayment).toHaveBeenCalledWith("ws-1", "pp-sep", {
        userId: "u-an",
        baseOverride: 8500000,
        overrideReason: "One cut redone",
      })
    )
  })

  it("starts with the override open when the computed base is negative", () => {
    const { dialog } = renderRecord(testEditor({ base: -200000, total: 700000, unpaidReasons: ["NEGATIVE_BASE"] }))
    expect(within(dialog).getByText("The computed base is negative. Record a base of 0 or more, with a reason.")).toBeInTheDocument()
    expect(within(dialog).getByRole("checkbox", { name: "Record a different base" })).toHaveAttribute("aria-checked", "true")
    expect(within(dialog).getByLabelText("Base to record (VND)")).toHaveValue("0")
  })

  it("shows today's estimate and rate for a foreign-currency editor", () => {
    const { dialog } = renderRecord(testEditor({ payoutCurrency: "USD", payoutRate: 25000, payoutAmount: 396 }))
    expect(within(dialog).getByText("≈ $396 at 1 USD = 25.000 đ")).toBeInTheDocument()
    // What the editor gets stays printed; how the rate is kept is the tip.
    expect(within(dialog).getByText("Paid in USD at the rate of the payment date.")).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About the exchange rate" })).toHaveAccessibleDescription(
      "Paid in USD: the dong total is converted at the rate of the payment date, and the rate is saved with the payment. The figure above uses today's rate."
    )
    expect(within(dialog).getByText(/converted at the rate of the payment date/)).not.toBeVisible()
  })

  it("explains Record a different base behind its (?)", () => {
    const { dialog } = renderRecord(testEditor())
    const tip = within(dialog).getByRole("button", { name: "About Record a different base" })
    expect(tip).toHaveAccessibleDescription("Both the computed and the recorded base are kept.")
    // The checkbox keeps its name: the (?) sits next to its label, not inside it.
    expect(within(dialog).getByRole("checkbox", { name: "Record a different base" })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Record a different base" }))
    expect(within(dialog).getByText("Both the computed and the recorded base are kept.")).not.toBeVisible()
    // Paid in dong: no rate line and no rate tip.
    expect(within(dialog).queryByRole("button", { name: "About the exchange rate" })).not.toBeInTheDocument()
    expect(within(dialog).getByText("Record the payment after checking the amounts.")).toBeVisible()
  })

  it("shows the server's converted figure, and marks an override's figure as an estimate", () => {
    // The server rounds on its side (HALF_UP): its figure is shown as is, never worked out again here.
    const { dialog } = renderRecord(testEditor({ payoutCurrency: "USD", payoutRate: 25000, payoutAmount: 396.01 }))
    expect(within(dialog).getByText("≈ $396.01 at 1 USD = 25.000 đ")).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Record a different base" }))
    fireEvent.change(within(dialog).getByLabelText("Base to record (VND)"), { target: { value: "8500000" } })
    expect(within(dialog).getByText("9.400.000 đ")).toBeInTheDocument()
    expect(within(dialog).getByText("≈ $376 at 1 USD = 25.000 đ (estimate for the new base)")).toBeInTheDocument()
  })

  it("can't be closed by Escape while the payment is being recorded", async () => {
    let finish: (value: ReturnType<typeof okResponse>) => void = () => {}
    vi.mocked(recordPayrollPayment).mockImplementation(() => new Promise((resolve) => (finish = resolve as typeof finish)))
    const { dialog, onOpenChange } = renderRecord()
    const record = within(dialog).getByRole("button", { name: "Record payment" })
    fireEvent.click(record)
    await waitFor(() => expect(recordPayrollPayment).toHaveBeenCalled())

    fireEvent.keyDown(record, { key: "Escape" })
    expect(onOpenChange).not.toHaveBeenCalled()

    finish(okResponse(testPayment()))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("closes the stale form and reloads when the payment was already recorded (1594)", async () => {
    vi.mocked(recordPayrollPayment).mockRejectedValue(new ApiError(400, "Đã ghi trả", 1594))
    const { dialog, onOpenChange, onRecorded } = renderRecord()

    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onRecorded).toHaveBeenCalled()
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "error",
        title: "An Nguyen is already paid",
        description: "This payment is already recorded. Revert it first to record different amounts.",
      })
    )
  })

  it("keeps the form open with an English error for anything else", async () => {
    vi.mocked(recordPayrollPayment).mockRejectedValue(new ApiError(400, "Kỳ chưa khoá", 1355))
    const { dialog, onOpenChange } = renderRecord()

    fireEvent.click(within(dialog).getByRole("button", { name: "Record payment" }))

    expect(
      await within(dialog).findByText("Calculate bonuses first to lock the period, then record payments.")
    ).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.queryByText("Kỳ chưa khoá")).not.toBeInTheDocument()
  })

  it("says when the editor left the workspace but is still paid", () => {
    const { dialog } = renderRecord(testEditor({ member: false }))
    expect(within(dialog).getByText(/no longer a member of this workspace, but is still paid/)).toBeInTheDocument()
  })
})

describe("RevertPaymentDialog", () => {
  const paid = testEditor({ paymentStatus: "PAID", payment: testPayment(), payments: [testPayment()] })

  it("requires a reason and keeps the row as Reverted", async () => {
    vi.mocked(revertPayrollPayment).mockResolvedValue(okResponse(testPayment({ status: "REVERTED" })))
    const onReverted = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <RevertPaymentDialog workspaceId="ws-1" periodId="pp-sep" row={paid} onOpenChange={onOpenChange} onReverted={onReverted} />
    )
    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByText(/stays in the history marked Reverted/)).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole("button", { name: "Revert payment" }))
    expect(await within(dialog).findByText("Add a reason for reverting this payment.")).toBeInTheDocument()
    expect(revertPayrollPayment).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Wrong account" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Revert payment" }))

    await waitFor(() =>
      expect(revertPayrollPayment).toHaveBeenCalledWith("ws-1", "pp-sep", "u-an", { reason: "Wrong account" })
    )
    await waitFor(() => expect(onReverted).toHaveBeenCalled())
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("can't be closed by Escape while the revert runs", async () => {
    let finish: (value: ReturnType<typeof okResponse>) => void = () => {}
    vi.mocked(revertPayrollPayment).mockImplementation(() => new Promise((resolve) => (finish = resolve as typeof finish)))
    const onOpenChange = vi.fn()
    render(
      <RevertPaymentDialog workspaceId="ws-1" periodId="pp-sep" row={paid} onOpenChange={onOpenChange} onReverted={vi.fn()} />
    )
    const dialog = screen.getByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Wrong account" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Revert payment" }))
    await waitFor(() => expect(revertPayrollPayment).toHaveBeenCalled())

    fireEvent.keyDown(within(dialog).getByLabelText("Reason"), { key: "Escape" })
    expect(onOpenChange).not.toHaveBeenCalled()

    finish(okResponse(testPayment({ status: "REVERTED" })))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("closes and reloads when there was nothing to revert (1201)", async () => {
    vi.mocked(revertPayrollPayment).mockRejectedValue(new ApiError(400, "Không có", 1201))
    const onReverted = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <RevertPaymentDialog workspaceId="ws-1" periodId="pp-sep" row={paid} onOpenChange={onOpenChange} onReverted={onReverted} />
    )
    const dialog = screen.getByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Oops" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Revert payment" }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onReverted).toHaveBeenCalled()
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ type: "error", description: "There's no recorded payment to revert." })
    )
  })
})
