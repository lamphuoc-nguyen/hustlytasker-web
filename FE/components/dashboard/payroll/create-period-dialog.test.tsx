import { useRef, useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { createPayrollPeriod, listPayrollPeriods } from "@/lib/api"
import type { ApiResponse, PayrollPeriod, PayrollPeriodListResponse } from "@/lib/api"
import { resetPayrollPeriodsCache, usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { toast } from "@/components/ui/toast"
import CreatePeriodDialog, { type CreatePeriodDialogProps } from "@/components/dashboard/payroll/create-period-dialog"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, listPayrollPeriods: vi.fn(), createPayrollPeriod: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "Success", data }
}

const NOV: PayrollPeriod = {
  id: "pp-nov",
  workspaceId: "ws-1",
  name: "November 2026",
  status: "OPEN",
  openedAt: "2026-11-01T00:00:00Z",
  openedById: "u-owner",
  lockedAt: null,
  lockedById: null,
  closedAt: null,
  closedById: null,
  legacyMonth: null,
  legacyYear: null,
  version: 0,
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
  taskCount: 0,
  completedTaskCount: 0,
  unfinishedTaskCount: 0,
  payTotalVnd: null,
  bonusTotalVnd: null,
}

function list(overrides: Partial<PayrollPeriodListResponse> = {}): PayrollPeriodListResponse {
  return { periods: [], defaultPeriodId: null, suggestedName: "November 2026", tasksWithoutPeriodCount: 0, ...overrides }
}

/** A button that opens the dialog (focus comes back to it) and the shared list, to see the new period land. */
function Harness(props: Partial<CreatePeriodDialogProps>) {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const periods = usePayrollPeriods("ws-1")
  return (
    <>
      <button ref={opener} type="button" onClick={() => setOpen(true)}>
        New period
      </button>
      <output data-testid="periods">{periods.periods.map((p) => p.name).join(",")}</output>
      <CreatePeriodDialog workspaceId="ws-1" open={open} onOpenChange={setOpen} finalFocus={opener} {...props} />
    </>
  )
}

async function openDialog(name: string | RegExp = /period/i) {
  fireEvent.click(screen.getByRole("button", { name: "New period" }))
  return screen.findByRole("dialog", { name })
}

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(ok(list()))
  vi.mocked(createPayrollPeriod).mockReset()
})

describe("CreatePeriodDialog", () => {
  it("prefills the suggested name and creates the period with it", async () => {
    vi.mocked(createPayrollPeriod).mockResolvedValue(ok(NOV))
    // The read after the create has the new period.
    vi.mocked(listPayrollPeriods)
      .mockResolvedValueOnce(ok(list()))
      .mockResolvedValue(ok(list({ periods: [NOV], defaultPeriodId: "pp-nov", suggestedName: "December 2026" })))
    const addToast = vi.spyOn(toast, "add")
    const onCreated = vi.fn()
    render(<Harness onCreated={onCreated} />)

    const dialog = await openDialog("Create your first period")
    const name = within(dialog).getByLabelText("Name")
    await waitFor(() => expect(name).toHaveValue("November 2026"))
    expect(name).toHaveAttribute("maxLength", "100")

    fireEvent.click(within(dialog).getByRole("button", { name: "Create period" }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(NOV))
    expect(createPayrollPeriod).toHaveBeenCalledWith("ws-1", { name: "November 2026" })
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Period created" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    // The shared list has the new period at once, and is read again.
    expect(screen.getByTestId("periods")).toHaveTextContent("November 2026")
    await waitFor(() => expect(listPayrollPeriods).toHaveBeenCalledTimes(2))
    // Focus goes back to what opened the dialog.
    await waitFor(() => expect(screen.getByRole("button", { name: "New period" })).toHaveFocus())
    addToast.mockRestore()
  })

  it("keeps the explanations behind (?) tips, and opens on the name", async () => {
    render(<Harness />)

    const dialog = await openDialog("Create your first period")
    const name = within(dialog).getByLabelText("Name")
    // The name takes focus — not the (?) in the header.
    await waitFor(() => expect(name).toHaveFocus())

    const description =
      "Pay, bonuses and invoices are grouped by payroll period. New tasks go into the newest open period."
    expect(within(dialog).getByRole("button", { name: "About Create your first period" })).toHaveAccessibleDescription(
      description
    )
    // The dialog is still announced with it, but it is no longer printed.
    expect(dialog).toHaveAccessibleDescription(description)
    expect(within(dialog).getByText(description, { selector: "[data-slot=dialog-description]" })).toHaveClass("sr-only")

    expect(within(dialog).getByRole("button", { name: "About the period name" })).toHaveAccessibleDescription(
      "Usually the month it covers. You can rename it later."
    )
    expect(within(dialog).getByText("Usually the month it covers. You can rename it later.")).not.toBeVisible()
    expect(name).toHaveAccessibleDescription("Usually the month it covers. You can rename it later.")
    // A tip never opens on its own, even when focus lands near it.
    expect(document.querySelector("[data-slot=tooltip-content]")).toBeNull()
  })

  it("says what a later period does in its tip", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list({ periods: [NOV], defaultPeriodId: "pp-nov" })))
    render(<Harness />)

    const dialog = await openDialog("Create period")
    expect(within(dialog).getByRole("button", { name: "About Create period" })).toHaveAccessibleDescription(
      "The new period opens now and becomes the default for new tasks."
    )
  })

  it("sends the trimmed name the admin typed", async () => {
    vi.mocked(createPayrollPeriod).mockResolvedValue(ok({ ...NOV, name: "Oct 2026 (Ronda)" }))
    render(<Harness suggestedName="Ignored" />)

    const dialog = await openDialog()
    const name = within(dialog).getByLabelText("Name")
    expect(name).toHaveValue("Ignored")
    fireEvent.change(name, { target: { value: "  Oct 2026 (Ronda)  " } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Create period" }))

    await waitFor(() => expect(createPayrollPeriod).toHaveBeenCalledWith("ws-1", { name: "Oct 2026 (Ronda)" }))
  })

  it("flags a taken name on the field (1606) and keeps the dialog open", async () => {
    vi.mocked(createPayrollPeriod).mockRejectedValue(new ApiError(400, "Workspace đã có kỳ lương trùng tên này", 1606))
    render(<Harness first={false} />)

    const dialog = await openDialog("Create period")
    const name = within(dialog).getByLabelText("Name")
    await waitFor(() => expect(name).toHaveValue("November 2026"))
    const create = within(dialog).getByRole("button", { name: "Create period" })
    create.focus()
    fireEvent.click(create)

    const message = await within(dialog).findByText("A payroll period with this name already exists. Pick another name.")
    expect(name).toHaveAttribute("aria-invalid", "true")
    // The field keeps its help (now in the tip) and adds the error.
    expect(name.getAttribute("aria-describedby")?.split(" ")).toContain(message.id)
    expect(name).toHaveAccessibleDescription(
      "Usually the month it covers. You can rename it later. A payroll period with this name already exists. Pick another name."
    )
    // Focus goes back to the field once it is enabled again (it was disabled while the request ran).
    await waitFor(() => expect(name).toHaveFocus())
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(screen.queryByText(/trùng tên/)).not.toBeInTheDocument()

    fireEvent.change(name, { target: { value: "November 2026 (2)" } })
    expect(name).not.toHaveAttribute("aria-invalid")
  })

  it("shows any other refusal in English", async () => {
    vi.mocked(createPayrollPeriod).mockRejectedValue(new ApiError(403, "Không có quyền truy cập Profile này", 1102))
    render(<Harness />)

    const dialog = await openDialog()
    await waitFor(() => expect(within(dialog).getByLabelText("Name")).toHaveValue("November 2026"))
    fireEvent.click(within(dialog).getByRole("button", { name: "Create period" }))

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Only the agency's Owner or Admins can do this.")
  })

  it("can't be sent without a name", async () => {
    render(<Harness />)

    const dialog = await openDialog()
    const name = within(dialog).getByLabelText("Name")
    await waitFor(() => expect(name).toHaveValue("November 2026"))
    fireEvent.change(name, { target: { value: "   " } })
    expect(within(dialog).getByRole("button", { name: "Create period" })).toBeDisabled()
  })

  it("forgets what was typed when cancelled", async () => {
    render(<Harness />)

    let dialog = await openDialog()
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Draft name" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    dialog = await openDialog()
    await waitFor(() => expect(within(dialog).getByLabelText("Name")).toHaveValue("November 2026"))
    expect(createPayrollPeriod).not.toHaveBeenCalled()
  })
})
