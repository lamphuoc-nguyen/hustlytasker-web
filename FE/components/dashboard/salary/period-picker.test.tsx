import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { deletePayrollPeriod, listPayrollPeriods, renamePayrollPeriod } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { OCT_2026, SEP_2026, okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import PeriodPicker from "./period-picker"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    listPayrollPeriods: vi.fn(),
    renamePayrollPeriod: vi.fn(),
    deletePayrollPeriod: vi.fn(),
  }
})

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(renamePayrollPeriod).mockReset()
  vi.mocked(deletePayrollPeriod).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

async function openMenuItem(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Period options" }))
  const item = await screen.findByRole("menuitem", { name })
  fireEvent.click(item)
  return screen.findByRole("dialog")
}

describe("PeriodPicker", () => {
  it("shows the period with its status and lets an admin pick another", async () => {
    const onValueChange = vi.fn()
    render(<PeriodPicker workspaceId="ws-1" value="pp-oct" onValueChange={onValueChange} canWrite />)
    const trigger = screen.getByRole("combobox", { name: "Payroll period" })
    await waitFor(() => expect(trigger).toHaveTextContent("October 2026, Open"))

    fireEvent.click(trigger)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: /September 2026/ })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
    expect(onValueChange).toHaveBeenCalledWith("pp-sep")
  })

  it("has no period menu for someone who can't write payroll", async () => {
    render(<PeriodPicker workspaceId="ws-1" value="pp-oct" onValueChange={vi.fn()} canWrite={false} />)
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Payroll period" })).toHaveTextContent("October 2026"))
    expect(screen.queryByRole("button", { name: "Period options" })).not.toBeInTheDocument()
  })

  it("renames the shown period, flags a taken name on the field and tells the page", async () => {
    vi.mocked(renamePayrollPeriod)
      .mockRejectedValueOnce(new ApiError(400, "Tên đã có", 1606))
      .mockResolvedValueOnce(okResponse({ ...OCT_2026, name: "Oct 2026 (Ronda)" }))
    const onRenamed = vi.fn()
    render(<PeriodPicker workspaceId="ws-1" value="pp-oct" onValueChange={vi.fn()} canWrite onRenamed={onRenamed} />)

    const dialog = await openMenuItem("Rename period")
    const input = within(dialog).getByLabelText("Name")
    expect(input).toHaveValue("October 2026")
    fireEvent.change(input, { target: { value: "September 2026" } })
    const save = within(dialog).getByRole("button", { name: "Save name" })
    save.focus()
    fireEvent.click(save)
    expect(await within(dialog).findByText("A payroll period with this name already exists. Pick another name.")).toBeInTheDocument()
    expect(input).toHaveAttribute("aria-invalid", "true")
    // Back on the field once it is enabled again.
    await waitFor(() => expect(input).toHaveFocus())
    expect(onRenamed).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: "Oct 2026 (Ronda)" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Save name" }))
    await waitFor(() =>
      expect(renamePayrollPeriod).toHaveBeenLastCalledWith("ws-1", "pp-oct", { name: "Oct 2026 (Ronda)" })
    )
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Period renamed" }))
    expect(onRenamed).toHaveBeenCalledWith("pp-oct")
  })

  it("deletes an open period and says why the server refused otherwise", async () => {
    vi.mocked(deletePayrollPeriod)
      .mockRejectedValueOnce(new ApiError(400, "Kỳ không trống", 1609))
      .mockResolvedValueOnce({ code: 200, message: "Success", data: null })
    const onDeleted = vi.fn()
    render(<PeriodPicker workspaceId="ws-1" value="pp-oct" onValueChange={vi.fn()} canWrite onDeleted={onDeleted} />)

    const dialog = await openMenuItem("Delete period")
    expect(within(dialog).getByText("Delete October 2026?")).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete period" }))
    expect(
      await within(dialog).findByText("Only an open period with no tasks, payments or invoices can be deleted.")
    ).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete period" }))
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith("pp-oct"))
  })

  it("can't delete a locked period", async () => {
    render(<PeriodPicker workspaceId="ws-1" value={SEP_2026.id} onValueChange={vi.fn()} canWrite />)
    fireEvent.click(await screen.findByRole("button", { name: "Period options" }))
    expect(await screen.findByRole("menuitem", { name: "Delete period" })).toHaveAttribute("aria-disabled", "true")
  })
})
