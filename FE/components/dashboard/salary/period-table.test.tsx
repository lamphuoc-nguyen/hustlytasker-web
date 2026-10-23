import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { setPayoutCurrency } from "@/lib/api"
import type { PayrollPeriodEditorRow } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { testAdjustment, testDetail, testEditor, testPayment } from "@/lib/test-fixtures/payroll-salary"
import { toast } from "@/components/ui/toast"
import { OVERDUE_PAY_NOTE } from "@/components/dashboard/pending-pay-format"
import PeriodTable, { isBulkPayable, PENDING_COLUMN_HELP, type PeriodTableProps } from "./period-table"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, setPayoutCurrency: vi.fn() }
})

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(setPayoutCurrency).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderTable(overrides: Partial<PeriodTableProps> = {}) {
  const props: PeriodTableProps = {
    workspaceId: "ws-1",
    periodName: "September 2026",
    periodStatus: "LOCKED",
    rows: testDetail().editors,
    loading: false,
    canWrite: true,
    nameOf: (id) => (id === "u-owner" ? "Owner Olivia" : "an admin"),
    onRecord: vi.fn(),
    onRevert: vi.fn(),
    onRecordMany: vi.fn(async (rows: PayrollPeriodEditorRow[]) => rows.length),
    onAddAdjustment: vi.fn(),
    onRemoveAdjustment: vi.fn(),
    onChanged: vi.fn(),
    ...overrides,
  }
  render(<PeriodTable {...props} />)
  return props
}

function rowOf(name: string): HTMLElement {
  return screen.getByText(name).closest("tr")!
}

/** Buttons painted with the lime fill (`bg-primary` is the Button default variant's fill). */
function limeButtons(root: ParentNode = document): HTMLButtonElement[] {
  return [...root.querySelectorAll("button")].filter((button) => button.className.split(/\s+/).includes("bg-primary"))
}

describe("isBulkPayable", () => {
  it("leaves out paid rows and rows that need an override or have nothing to pay", () => {
    expect(isBulkPayable(testEditor())).toBe(true)
    expect(isBulkPayable(testEditor({ paymentStatus: "PAID" }))).toBe(false)
    expect(isBulkPayable(testEditor({ unpaidReasons: ["NEGATIVE_BASE"] }))).toBe(false)
    expect(isBulkPayable(testEditor({ unpaidReasons: ["NOTHING_TO_PAY"] }))).toBe(false)
    expect(isBulkPayable(testEditor({ total: 0 }))).toBe(false)
  })
})

describe("PeriodTable", () => {
  it("shows each editor's server figures, bonus tier and payment state", () => {
    renderTable()
    const an = rowOf("An Nguyen")
    expect(within(an).getByText("9.000.000 đ")).toBeInTheDocument()
    expect(within(an).getByText("Rank 1 · 10%")).toBeInTheDocument()
    expect(within(an).getByText("9.900.000 đ")).toBeInTheDocument()
    expect(within(an).getByText("Unpaid")).toBeInTheDocument()
    // The status badge and the row's Paid button.
    expect(within(rowOf("Thu Tran")).getAllByText("Paid")).toHaveLength(2)
    // No penalty or grade column any more.
    expect(screen.queryByText("Penalty")).not.toBeInTheDocument()
    expect(screen.queryByText("Unranked")).not.toBeInTheDocument()
  })

  it("records and reverts through the row's own button", async () => {
    const props = renderTable()
    fireEvent.click(screen.getByRole("button", { name: "Record payment for An Nguyen" }))
    expect(props.onRecord).toHaveBeenCalledWith(expect.objectContaining({ userId: "u-an" }))

    fireEvent.click(screen.getByRole("button", { name: "Paid: options for Thu Tran" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Revert payment" }))
    expect(props.onRevert).toHaveBeenCalledWith(expect.objectContaining({ userId: "u-thu" }))
  })

  it("can't record a payment while the period is open", () => {
    renderTable({ periodStatus: "OPEN" })
    const record = screen.getByRole("button", { name: "Record payment for An Nguyen" })
    expect(record).toBeDisabled()
    expect(record).toHaveAttribute("title", "Calculate bonuses to lock this period first")
    // No bulk payments on an open period either.
    expect(screen.queryByRole("checkbox", { name: "Select all" })).not.toBeInTheDocument()
  })

  it("opens a row to its pay by folder, adjustments and payment history", () => {
    const reverted = testPayment({
      id: "pay-old",
      status: "REVERTED",
      revertedAt: "2026-10-03T09:00:00",
      revertedById: "u-owner",
      revertReason: "Paid to the wrong account",
    })
    const props = renderTable({
      periodStatus: "OPEN",
      rows: [
        testEditor({
          adjustmentTotal: -150000,
          adjustments: [testAdjustment()],
          paymentStatus: "REVERTED",
          unpaidReasons: ["PAYMENT_REVERTED"],
          payments: [reverted],
        }),
      ],
    })
    expect(screen.getByText("incl. -150.000 đ adjusted")).toBeInTheDocument()
    expect(screen.getByText("Reverted")).toBeInTheDocument()
    expect(screen.getByText("Payment reverted")).toBeInTheDocument()

    const toggle = screen.getByRole("button", { name: "Show An Nguyen's breakdown" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(toggle)
    expect(screen.getByRole("button", { name: "Hide An Nguyen's breakdown" })).toHaveAttribute("aria-expanded", "true")

    expect(screen.getByText("Ronda › October launch › Edit")).toBeInTheDocument()
    expect(screen.getByText("6.000.000 đ")).toBeInTheDocument()
    expect(screen.getByText("Leo Nieto")).toBeInTheDocument()
    expect(screen.getByText("One cut redone for free")).toBeInTheDocument()
    expect(screen.getByText(/Reverted by Owner Olivia on 3 Oct 2026/)).toBeInTheDocument()
    expect(screen.getByText("Paid to the wrong account")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Add adjustment" }))
    expect(props.onAddAdjustment).toHaveBeenCalledWith(expect.objectContaining({ userId: "u-an" }))
    fireEvent.click(screen.getByRole("button", { name: "Remove adjustment: One cut redone for free" }))
    expect(props.onRemoveAdjustment).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u-an" }),
      expect.objectContaining({ id: "adj-1" })
    )
  })

  it("shows a base change and a foreign payout in the history", () => {
    const paid = testPayment({
      computedBase: 9000000,
      baseSalary: 8500000,
      baseOverrideReason: "One cut redone",
      totalAmount: 9400000,
      payoutCurrency: "USD",
      payoutAmount: 376,
      payoutRate: 25000,
    })
    renderTable({ rows: [testEditor({ paymentStatus: "PAID", payment: paid, payments: [paid], payoutCurrency: "USD" })] })
    expect(screen.getByText("Paid $376 at 1 USD = 25.000 đ")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Show An Nguyen's breakdown" }))
    expect(screen.getByText(/Base changed from 9.000.000 đ to 8.500.000 đ/)).toBeInTheDocument()
    expect(screen.getByText("One cut redone")).toBeInTheDocument()
  })

  it("filters by name and by payment state", async () => {
    renderTable()
    fireEvent.change(screen.getByRole("textbox", { name: "Search editors" }), { target: { value: "thu" } })
    expect(screen.queryByText("An Nguyen")).not.toBeInTheDocument()
    expect(screen.getByText("Thu Tran")).toBeInTheDocument()

    fireEvent.change(screen.getByRole("textbox", { name: "Search editors" }), { target: { value: "" } })
    fireEvent.click(screen.getByRole("button", { name: "All statuses" }))
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Unpaid" }))
    await waitFor(() => expect(screen.queryByText("Thu Tran")).not.toBeInTheDocument())
    expect(screen.getByText("An Nguyen")).toBeInTheDocument()
  })

  it("records the computed pay of the selected unpaid editors in one go, after showing the amounts", async () => {
    const props = renderTable()
    fireEvent.click(within(rowOf("An Nguyen")).getByRole("checkbox"))
    fireEvent.click(within(rowOf("Thu Tran")).getByRole("checkbox"))
    expect(screen.getByText("2 editors selected")).toBeInTheDocument()
    // What one click records stays printed; how it works is the (?) after the count.
    expect(screen.getByText("1 unpaid editor: 9.900.000 đ in all")).toBeVisible()
    expect(screen.getByRole("button", { name: "About paying the selected editors" })).toHaveAccessibleDescription(
      "Record the computed base and bonus for 1 unpaid editor: 9.900.000 đ in all. To change a base, use Record payment on its row."
    )
    expect(screen.getByText(/To change a base, use Record payment on its row\./)).not.toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "Record 1 payment" }))

    const dialog = await screen.findByRole("dialog", { name: "Record 1 payment?" })
    const line = within(dialog).getByText("An Nguyen").closest("li")!
    expect(line).toHaveTextContent("9.000.000 đ + 900.000 đ = 9.900.000 đ")
    expect(within(dialog).queryByText("Thu Tran")).not.toBeInTheDocument()
    expect(props.onRecordMany).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole("button", { name: "Record 1 payment" }))
    await waitFor(() => expect(props.onRecordMany).toHaveBeenCalledWith([expect.objectContaining({ userId: "u-an" })]))
    await waitFor(() => expect(screen.queryByText("2 editors selected")).not.toBeInTheDocument())
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  })

  it("records nothing when the bulk confirmation is cancelled, and gives focus back to its button", async () => {
    const props = renderTable({
      rows: [testEditor(), testEditor({ userId: "u-mai", nickname: "Mai Le", payoutCurrency: "USD" })],
    })
    fireEvent.click(within(rowOf("An Nguyen")).getByRole("checkbox"))
    fireEvent.click(within(rowOf("Mai Le")).getByRole("checkbox"))
    const bulk = screen.getByRole("button", { name: "Record 2 payments" })
    bulk.focus()
    fireEvent.click(bulk)

    const dialog = await screen.findByRole("dialog", { name: "Record 2 payments?" })
    expect(within(dialog).getByText("19.800.000 đ")).toBeInTheDocument()
    // A money consequence of this confirmation: it stays printed in the dialog.
    expect(within(dialog).getByText(/converted at the rate of the payment date/)).toBeVisible()
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    await waitFor(() => expect(bulk).toHaveFocus())
    expect(props.onRecordMany).not.toHaveBeenCalled()
  })

  it("shows the recorded base of a payment made with another base, and the computed one under it", () => {
    const paid = testPayment({
      computedBase: 9000000,
      baseSalary: 8500000,
      baseOverrideReason: "One cut redone",
      totalAmount: 9400000,
    })
    renderTable({ rows: [testEditor({ paymentStatus: "PAID", payment: paid, payments: [paid] })] })
    const an = rowOf("An Nguyen")
    // Base + Bonus adds up to the Total.
    expect(within(an).getByText("8.500.000 đ")).toBeInTheDocument()
    expect(within(an).getByText("recorded · computed 9.000.000 đ")).toBeInTheDocument()
    expect(within(an).getByText("9.400.000 đ")).toBeInTheDocument()
    expect(within(an).getByText("8.500.000 đ").parentElement).toHaveAttribute("title", "Recorded base: One cut redone")
  })

  it("is read-only for someone who can't write payroll", () => {
    renderTable({ canWrite: false })
    expect(screen.queryByRole("button", { name: /Record payment/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    expect(screen.queryByRole("combobox", { name: /payout currency/ })).not.toBeInTheDocument()
  })

  it("changes an editor's payout currency and reloads", async () => {
    vi.mocked(setPayoutCurrency).mockResolvedValue(okResponse({ userId: "u-an", currency: "USD" }))
    const props = renderTable()
    fireEvent.click(screen.getByRole("combobox", { name: "An Nguyen's payout currency" }))
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: /USD/ })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
    await waitFor(() => expect(setPayoutCurrency).toHaveBeenCalledWith("ws-1", "u-an", "USD"))
    await waitFor(() => expect(props.onChanged).toHaveBeenCalled())
  })

  it("exports the shown rows as CSV", () => {
    const createObjectURL = vi.fn(() => "blob:payroll")
    const revokeObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
    renderTable()
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }))
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
    expect(click).toHaveBeenCalled()
    click.mockRestore()
  })
})

describe("PeriodTable — one lime fill per view (WP3.F, E8)", () => {
  it("open period: the disabled Record payment buttons are outline, not lime", () => {
    renderTable({ periodStatus: "OPEN" })
    const record = screen.getByRole("button", { name: "Record payment for An Nguyen" })
    expect(record).toBeDisabled()
    expect(record).toHaveClass("border-border", "bg-background")
    expect(limeButtons()).toHaveLength(0)
  })

  it("locked period: every row's Record payment and the bulk button are outline; the page's lime stays the period step", () => {
    renderTable({
      rows: [testEditor(), testEditor({ userId: "u-mai", nickname: "Mai Le" })],
    })
    expect(screen.getByRole("button", { name: "Record payment for An Nguyen" })).toBeEnabled()
    expect(screen.getByRole("button", { name: "Record payment for Mai Le" })).not.toHaveClass("bg-primary")
    fireEvent.click(within(rowOf("An Nguyen")).getByRole("checkbox"))
    fireEvent.click(within(rowOf("Mai Le")).getByRole("checkbox"))
    expect(screen.getByRole("button", { name: "Record 2 payments" })).toHaveClass("border-border")
    expect(limeButtons()).toHaveLength(0)
  })

  it("the bulk confirmation, a view of its own, holds exactly one lime button: its confirm", async () => {
    renderTable({ rows: [testEditor(), testEditor({ userId: "u-mai", nickname: "Mai Le" })] })
    fireEvent.click(within(rowOf("An Nguyen")).getByRole("checkbox"))
    fireEvent.click(screen.getByRole("button", { name: "Record 1 payment" }))
    const dialog = await screen.findByRole("dialog", { name: "Record 1 payment?" })
    expect(limeButtons(dialog).map((button) => button.textContent)).toEqual(["Record 1 payment"])
  })
})

describe("PeriodTable — Pending explains itself behind its header's (?) (CO-10)", () => {
  it("says what Pending counts, truly, in the header's tip and nowhere as a title", () => {
    renderTable()
    const tip = screen.getByRole("button", { name: "About Pending" })
    expect(tip).toHaveAccessibleDescription(PENDING_COLUMN_HELP.join(" "))
    // Not yet completed (Waiting to assign and Assigned count too), never "in progress or in review" only.
    expect(PENDING_COLUMN_HELP[0]).toBe(
      "Value of this editor's tasks in this period that aren't completed yet. Cancelled tasks aren't counted."
    )
    expect(PENDING_COLUMN_HELP).toContain(OVERDUE_PAY_NOTE)
    expect(document.querySelector('[title*="in progress or in review"]')).toBeNull()
    // The tip sits beside the header's menu button, not inside it.
    expect(tip.closest("button")).toBe(tip)
    expect(tip.parentElement?.closest("button")).toBeNull()
  })

  it("keeps the Pending figure printed in each row", () => {
    renderTable({ rows: [testEditor({ pendingRevenue: 1500000 })] })
    expect(within(rowOf("An Nguyen")).getByText("1.500.000 đ")).toBeVisible()
  })
})
