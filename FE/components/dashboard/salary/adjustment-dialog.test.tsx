import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { createPayrollAdjustment, createPayrollPeriod, deletePayrollAdjustment, listPayrollPeriods } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { AUG_2026, OCT_2026, SEP_2026, okResponse, testPeriod, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { testAdjustment } from "@/lib/test-fixtures/payroll-salary"
import { toast } from "@/components/ui/toast"
import AdjustmentDialog, { reasonAudienceText, type AdjustmentTarget } from "./adjustment-dialog"
import RemoveAdjustmentDialog from "./remove-adjustment-dialog"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    listPayrollPeriods: vi.fn(),
    createPayrollAdjustment: vi.fn(),
    createPayrollPeriod: vi.fn(),
    deletePayrollAdjustment: vi.fn(),
  }
})

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(createPayrollAdjustment).mockReset()
  vi.mocked(createPayrollPeriod).mockReset()
  vi.mocked(deletePayrollAdjustment).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderDialog(target: AdjustmentTarget, defaultPeriodId: string | null = "pp-oct") {
  const onAdded = vi.fn()
  const onOpenChange = vi.fn()
  render(
    <AdjustmentDialog
      workspaceId="ws-1"
      target={target}
      defaultPeriodId={defaultPeriodId}
      onOpenChange={onOpenChange}
      onAdded={onAdded}
    />
  )
  return { dialog: screen.getByRole("dialog"), onAdded, onOpenChange }
}

describe("AdjustmentDialog", () => {
  it("keeps the period rule behind the Period label's (?) and opens on the period picker", async () => {
    const { dialog } = renderDialog({ userId: "u-an", name: "An Nguyen" })
    expect(within(dialog).getByRole("button", { name: "About the period" })).toHaveAccessibleDescription(
      "Adjustments go into an open period."
    )
    expect(within(dialog).getByText("Adjustments go into an open period.")).not.toBeVisible()
    // The money consequence stays printed as the dialog's description.
    expect(within(dialog).getByText("Adds to or takes from An Nguyen's base in an open period, with a reason.")).toBeVisible()
    // Focus starts on the picker, not on the (?) before it.
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Period" })).toHaveFocus())
    // The picker keeps the rule as its description (PeriodSelect passes aria-describedby to its trigger).
    expect(within(dialog).getByRole("combobox", { name: "Period" })).toHaveAccessibleDescription(
      "Adjustments go into an open period."
    )
  })

  it("deducts an amount with a reason in the open period", async () => {
    vi.mocked(createPayrollAdjustment).mockResolvedValue(okResponse(testAdjustment()))
    const { dialog, onAdded, onOpenChange } = renderDialog({ userId: "u-an", name: "An Nguyen" })

    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Period" })).toHaveTextContent("October 2026"))
    fireEvent.click(within(dialog).getByRole("radio", { name: "Deduct pay" }))
    fireEvent.change(within(dialog).getByLabelText("Amount in VND"), { target: { value: "150000" } })
    expect(within(dialog).getByText("An Nguyen's base changes by -150.000 đ.")).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "One cut redone for free" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Add adjustment" }))

    await waitFor(() =>
      expect(createPayrollAdjustment).toHaveBeenCalledWith("ws-1", "pp-oct", {
        userId: "u-an",
        amountVnd: -150000,
        reason: "One cut redone for free",
      })
    )
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith("pp-oct"))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("asks for an amount and a reason first", async () => {
    const { dialog } = renderDialog({ userId: "u-an", name: "An Nguyen" })
    fireEvent.click(within(dialog).getByRole("button", { name: "Add adjustment" }))
    expect(await within(dialog).findByText("Enter an amount greater than 0.")).toBeInTheDocument()
    expect(within(dialog).getByText("Add a reason for this adjustment.")).toBeInTheDocument()
    expect(createPayrollAdjustment).not.toHaveBeenCalled()
  })

  it("makes up for a change after lock: names the snapshot row and prefills the difference", async () => {
    vi.mocked(createPayrollAdjustment).mockResolvedValue(okResponse(testAdjustment({ valueVnd: 100000 })))
    const { dialog } = renderDialog({
      userId: "u-an",
      name: "An Nguyen",
      source: { itemId: "item-1", title: "Brand film", suggestedAmount: 100000, periodName: "September 2026" },
    })
    expect(within(dialog).getByText(/Makes up for a change to "Brand film" after September 2026 was locked/)).toBeInTheDocument()
    expect(within(dialog).getByRole("radio", { name: "Add pay" })).toBeChecked()
    expect(within(dialog).getByLabelText("Amount in VND")).toHaveValue("100.000")

    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Period" })).toHaveTextContent("October 2026"))
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Value raised after lock" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Add adjustment" }))
    await waitFor(() =>
      expect(createPayrollAdjustment).toHaveBeenCalledWith("ws-1", "pp-oct", {
        userId: "u-an",
        amountVnd: 100000,
        reason: "Value raised after lock",
        sourceItemId: "item-1",
      })
    )
  })

  it("round D: a free adjustment pre-filled from a change pays the new editor, with no snapshot row named", async () => {
    vi.mocked(createPayrollAdjustment).mockResolvedValue(okResponse(testAdjustment({ valueVnd: 400000 })))
    const { dialog } = renderDialog({
      userId: "u-bao",
      name: "Bao Le",
      prefill: {
        amount: 400000,
        reason: 'Completed "Brand film" after September 2026 was locked',
        description: `Pays Bao Le for "Brand film", which September 2026's snapshot pays to An Nguyen.`,
      },
    })
    expect(within(dialog).getByText(/Pays Bao Le for "Brand film"/)).toBeInTheDocument()
    expect(within(dialog).getByRole("radio", { name: "Add pay" })).toBeChecked()
    expect(within(dialog).getByLabelText("Amount in VND")).toHaveValue("400.000")
    expect(within(dialog).getByLabelText("Reason")).toHaveValue('Completed "Brand film" after September 2026 was locked')

    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Period" })).toHaveTextContent("October 2026"))
    fireEvent.click(within(dialog).getByRole("button", { name: "Add adjustment" }))
    await waitFor(() =>
      expect(createPayrollAdjustment).toHaveBeenCalledWith("ws-1", "pp-oct", {
        userId: "u-bao",
        amountVnd: 400000,
        reason: 'Completed "Brand film" after September 2026 was locked',
      })
    )
  })

  it("says in English when the change was already made up for (1594)", async () => {
    vi.mocked(createPayrollAdjustment).mockRejectedValue(new ApiError(400, "Đã bù", 1594))
    const { dialog } = renderDialog({
      userId: "u-an",
      name: "An Nguyen",
      source: { itemId: "item-1", title: "Brand film", suggestedAmount: -50000, periodName: "September 2026" },
    })
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Period" })).toHaveTextContent("October 2026"))
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "x" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Add adjustment" }))
    expect(
      await within(dialog).findByText("This change was already made up for. Remove that adjustment first.")
    ).toBeInTheDocument()
  })

  it("creating a period from the Period list never submits the adjustment underneath", async () => {
    const nov = testPeriod("pp-nov", "OPEN", "November 2026")
    vi.mocked(createPayrollPeriod).mockResolvedValue(okResponse(nov))
    const { dialog, onOpenChange } = renderDialog({ userId: "u-an", name: "An Nguyen" })
    const period = within(dialog).getByRole("combobox", { name: "Period" })
    await waitFor(() => expect(period).toHaveTextContent("October 2026"))
    fireEvent.change(within(dialog).getByLabelText("Amount in VND"), { target: { value: "150000" } })
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Redo" } })

    vi.mocked(listPayrollPeriods).mockResolvedValue(
      okResponse(testPeriodList({ periods: [nov, OCT_2026, SEP_2026, AUG_2026], defaultPeriodId: "pp-nov" }))
    )
    fireEvent.click(period)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: "Create period" })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
    const create = await screen.findByRole("dialog", { name: "Create period" })
    fireEvent.click(within(create).getByRole("button", { name: "Create period" }))

    await waitFor(() => expect(createPayrollPeriod).toHaveBeenCalledWith("ws-1", { name: "November 2026" }))
    await waitFor(() => expect(period).toHaveTextContent("November 2026"))
    expect(createPayrollAdjustment).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(within(dialog).getByLabelText("Reason")).toHaveValue("Redo")
  })

  it("can't be closed by Escape while the adjustment is being added", async () => {
    let finish: (value: ReturnType<typeof okResponse>) => void = () => {}
    vi.mocked(createPayrollAdjustment).mockImplementation(
      () => new Promise((resolve) => (finish = resolve as typeof finish))
    )
    const { dialog, onOpenChange } = renderDialog({ userId: "u-an", name: "An Nguyen" })
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Period" })).toHaveTextContent("October 2026"))
    fireEvent.change(within(dialog).getByLabelText("Amount in VND"), { target: { value: "150000" } })
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Redo" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Add adjustment" }))
    await waitFor(() => expect(createPayrollAdjustment).toHaveBeenCalled())

    fireEvent.keyDown(within(dialog).getByLabelText("Reason"), { key: "Escape" })
    expect(onOpenChange).not.toHaveBeenCalled()

    finish(okResponse(testAdjustment()))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("offers to create a period when none is open", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(testPeriodList({ periods: [SEP_2026], defaultPeriodId: null })))
    const { dialog } = renderDialog({ userId: "u-an", name: "An Nguyen" }, null)
    expect(await within(dialog).findByText("No open period")).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Create period" })).toBeInTheDocument()
  })
})

describe("AdjustmentDialog — who reads the reason (owner O4, CO-09)", () => {
  it("tells the manager, by the Reason field, that a member will see the reason with their pay", () => {
    const { dialog } = renderDialog({ userId: "u-an", name: "An Nguyen", member: true })
    const line = within(dialog).getByText("An Nguyen will see this reason with their pay.")
    expect(line).toBeVisible()
    // The Reason field keeps it as its description, so a screen reader hears it while typing.
    expect(within(dialog).getByLabelText("Reason")).toHaveAccessibleDescription("An Nguyen will see this reason with their pay.")
    // Never a promise about a channel that isn't used: no email, no notification.
    expect(line.textContent).not.toMatch(/email|notif|message/i)
  })

  it("keeps the line next to a missing-reason error, and the field described by both", async () => {
    const { dialog } = renderDialog({ userId: "u-an", name: "An Nguyen", member: true })
    fireEvent.click(within(dialog).getByRole("button", { name: "Add adjustment" }))
    expect(await within(dialog).findByText("Add a reason for this adjustment.")).toBeInTheDocument()
    expect(within(dialog).getByLabelText("Reason")).toHaveAccessibleDescription(
      "Add a reason for this adjustment. An Nguyen will see this reason with their pay."
    )
  })

  it("promises nothing for someone who left the folder, or when membership isn't known", () => {
    const { dialog } = renderDialog({ userId: "u-an", name: "An Nguyen", member: false })
    expect(within(dialog).queryByText(/will see this reason/)).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText("Reason")).not.toHaveAttribute("aria-describedby")
  })

  it("starts the sentence with a capital when the name is a fallback", () => {
    expect(reasonAudienceText("this editor")).toBe("This editor will see this reason with their pay.")
    expect(reasonAudienceText("Bao Le")).toBe("Bao Le will see this reason with their pay.")
  })
})

describe("AdjustmentDialog — one lime fill (WP3.F, D12)", () => {
  it("marks the picked direction in the NavLink look with an inset ring, never lime; Add adjustment is the one lime", () => {
    const { dialog } = renderDialog({ userId: "u-an", name: "An Nguyen", member: true })
    const add = within(dialog).getByRole("radio", { name: "Add pay" })
    const picked = add.closest("label")!
    const other = within(dialog).getByRole("radio", { name: "Deduct pay" }).closest("label")!
    expect(add).toBeChecked()
    expect(picked).toHaveClass("bg-primary/10", "text-primary-ink", "font-semibold", "inset-ring", "inset-ring-primary-ink")
    expect(picked).not.toHaveClass("bg-primary")
    expect(other).toHaveClass("text-muted-foreground")
    expect(other).not.toHaveClass("bg-primary/10")

    fireEvent.click(within(dialog).getByRole("radio", { name: "Deduct pay" }))
    expect(other).toHaveClass("bg-primary/10", "inset-ring")
    expect(picked).not.toHaveClass("bg-primary/10")

    const lime = [...dialog.querySelectorAll("button, label")].filter((el) => el.className.split(/\s+/).includes("bg-primary"))
    expect(lime.map((el) => el.textContent)).toEqual(["Add adjustment"])
  })
})

describe("RemoveAdjustmentDialog", () => {
  it("removes the adjustment from its period", async () => {
    vi.mocked(deletePayrollAdjustment).mockResolvedValue({ code: 200, message: "Success", data: null })
    const onRemoved = vi.fn()
    render(
      <RemoveAdjustmentDialog
        workspaceId="ws-1"
        target={{ item: testAdjustment(), editor: "An Nguyen" }}
        onOpenChange={vi.fn()}
        onRemoved={onRemoved}
      />
    )
    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByText("-150.000 đ for An Nguyen: One cut redone for free. Their base goes back without it.")).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove adjustment" }))
    await waitFor(() => expect(deletePayrollAdjustment).toHaveBeenCalledWith("ws-1", "pp-oct", "adj-1"))
    await waitFor(() => expect(onRemoved).toHaveBeenCalled())
  })

  it("explains a locked period in English (1604)", async () => {
    vi.mocked(deletePayrollAdjustment).mockRejectedValue(new ApiError(400, "Kỳ không mở", 1604))
    render(
      <RemoveAdjustmentDialog
        workspaceId="ws-1"
        target={{ item: testAdjustment(), editor: "An Nguyen" }}
        onOpenChange={vi.fn()}
        onRemoved={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "Remove adjustment" }))
    expect(await screen.findByText("Adjustments can only be removed while their period is open.")).toBeInTheDocument()
  })
})
