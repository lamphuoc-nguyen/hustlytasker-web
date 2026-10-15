import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { closePayrollPeriod, listPayrollPeriods, lockPayrollPeriod, unlockPayrollPeriod } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { OCT_2026, SEP_2026, okResponse, testPeriod, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { testDetail, testEditor, testPeriodInfo } from "@/lib/test-fixtures/payroll-salary"
import { toast } from "@/components/ui/toast"
import ClosePeriodDialog from "./close-period-dialog"
import PeriodActions from "./period-actions"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    listPayrollPeriods: vi.fn(),
    lockPayrollPeriod: vi.fn(),
    unlockPayrollPeriod: vi.fn(),
    closePayrollPeriod: vi.fn(),
  }
})

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(lockPayrollPeriod).mockReset()
  vi.mocked(unlockPayrollPeriod).mockReset()
  vi.mocked(closePayrollPeriod).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

const OPEN_DETAIL = testDetail({
  period: testPeriodInfo({ id: "pp-oct", name: "October 2026", status: "OPEN", lockedAt: null }),
  source: "LIVE",
  totals: { editorCount: 2, base: 1, bonus: 0, total: 1, paid: 0, paidCount: 0, unpaidCount: 2 },
})

describe("PeriodActions", () => {
  it("locks an open period after asking, then reloads", async () => {
    vi.mocked(lockPayrollPeriod).mockResolvedValue(
      okResponse({ period: { ...OCT_2026, status: "LOCKED" }, snapshotTaskCount: 12, editors: [], bonuses: [] })
    )
    const onChanged = vi.fn()
    render(<PeriodActions workspaceId="ws-1" detail={OPEN_DETAIL} canWrite onChanged={onChanged} />)

    expect(screen.getByText("Period open")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Calculate bonuses" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Calculate bonuses for October 2026?")).toBeInTheDocument()
    expect(within(dialog).getByText(/can't be completed, reopened or cancelled/)).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole("button", { name: "Calculate bonuses" }))
    await waitFor(() => expect(lockPayrollPeriod).toHaveBeenCalledWith("ws-1", "pp-oct"))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    // The button it came from is gone once the period is locked: focus lands on the period's status.
    await waitFor(() => expect(screen.getByText("Period open").closest("span")).toHaveFocus())
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "success",
        title: "Bonuses calculated",
        description: "October 2026 is locked: 12 tasks in the snapshot. You can record payments now.",
      })
    )
  })

  it("explains a refused lock in English and keeps the dialog", async () => {
    vi.mocked(lockPayrollPeriod).mockRejectedValue(new ApiError(400, "Không có task", 1199))
    render(<PeriodActions workspaceId="ws-1" detail={OPEN_DETAIL} canWrite onChanged={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Calculate bonuses" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Calculate bonuses" }))
    expect(
      await within(dialog).findByText("Nothing to lock yet: no completed task with an editor and no adjustment in this period.")
    ).toBeInTheDocument()
  })

  it("keeps Revert bonuses off while a payment is recorded", () => {
    render(<PeriodActions workspaceId="ws-1" detail={testDetail()} canWrite onChanged={vi.fn()} />)
    expect(screen.getByText("Period locked")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Revert bonuses" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Close period" })).toBeEnabled()
  })

  it("reverts the bonuses of a locked period with no payment", async () => {
    vi.mocked(unlockPayrollPeriod).mockResolvedValue(okResponse({ ...SEP_2026, status: "OPEN" }))
    const onChanged = vi.fn()
    const detail = testDetail({ totals: { editorCount: 1, base: 1, bonus: 0, total: 1, paid: 0, paidCount: 0, unpaidCount: 1 } })
    render(<PeriodActions workspaceId="ws-1" detail={detail} canWrite onChanged={onChanged} />)

    fireEvent.click(screen.getByRole("button", { name: "Revert bonuses" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Revert bonuses" }))
    await waitFor(() => expect(unlockPayrollPeriod).toHaveBeenCalledWith("ws-1", "pp-sep"))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it("shows only the status to someone who can't write payroll, and nothing to do on a closed period", () => {
    const { rerender } = render(<PeriodActions workspaceId="ws-1" detail={OPEN_DETAIL} canWrite={false} onChanged={vi.fn()} />)
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    rerender(
      <PeriodActions
        workspaceId="ws-1"
        detail={testDetail({ period: testPeriodInfo({ status: "CLOSED", closedAt: "2026-10-10T00:00:00" }) })}
        canWrite
        onChanged={vi.fn()}
      />
    )
    expect(screen.getByText("Period closed")).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})

describe("ClosePeriodDialog (VX-CYCLE)", () => {
  function renderClose(detail = testDetail({ unfinishedTaskCount: 2 })) {
    const onClosed = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <ClosePeriodDialog workspaceId="ws-1" detail={detail} open onOpenChange={onOpenChange} onClosed={onClosed} />
    )
    return { dialog: screen.getByRole("dialog"), onClosed, onOpenChange }
  }

  it("moves the unfinished work to an open period once reviewed, and warns about unpaid editors", async () => {
    vi.mocked(closePayrollPeriod).mockResolvedValue(
      okResponse({
        period: { ...SEP_2026, status: "CLOSED" },
        movedTaskCount: 2,
        movedToPeriodId: "pp-oct",
        detachedTaskCount: 1,
        unpaidEditors: [{ userId: "u-an", username: "an", nickname: "An Nguyen", payVnd: 9000000, bonusVnd: 900000, totalVnd: 9900000 }],
      })
    )
    const { dialog, onClosed, onOpenChange } = renderClose()

    expect(within(dialog).getByText("Close September 2026?")).toBeInTheDocument()
    // Default destination: the newest open period.
    await waitFor(() =>
      expect(within(dialog).getByRole("combobox", { name: "Move the 2 unfinished tasks to" })).toHaveTextContent("October 2026")
    )
    expect(within(dialog).getByText("1 editor has no payment recorded yet.")).toBeInTheDocument()
    expect(within(dialog).getByText("An Nguyen")).toBeInTheDocument()

    const close = within(dialog).getByRole("button", { name: "Close period" })
    expect(close).toBeDisabled()
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I have reviewed September 2026 payroll." }))
    expect(close).toBeEnabled()
    fireEvent.click(close)

    await waitFor(() =>
      expect(closePayrollPeriod).toHaveBeenCalledWith("ws-1", "pp-sep", { reviewed: true, moveUnfinishedTo: "pp-oct" })
    )
    await waitFor(() => expect(onClosed).toHaveBeenCalled())
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "success",
        title: "September 2026 is closed",
        description:
          "2 unfinished tasks moved to October 2026. 1 cancelled task left the period. 1 editor is still unpaid.",
      })
    )
  })

  it("can't close with unfinished work and no open period to move it to", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(
      okResponse(testPeriodList({ periods: [SEP_2026, testPeriod("pp-aug", "CLOSED", "August 2026")], defaultPeriodId: null }))
    )
    const { dialog } = renderClose()
    expect(await within(dialog).findByText("No open period")).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Create period" })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I have reviewed September 2026 payroll." }))
    expect(within(dialog).getByRole("button", { name: "Close period" })).toBeDisabled()
  })

  it("needs no destination when nothing is unfinished", async () => {
    vi.mocked(closePayrollPeriod).mockResolvedValue(
      okResponse({ period: { ...SEP_2026, status: "CLOSED" }, movedTaskCount: 0, movedToPeriodId: null, detachedTaskCount: 0, unpaidEditors: [] })
    )
    const paidUp = testDetail({
      editors: [testEditor({ paymentStatus: "PAID" })],
      totals: { editorCount: 1, base: 1, bonus: 0, total: 1, paid: 1, paidCount: 1, unpaidCount: 0 },
    })
    const { dialog } = renderClose(paidUp)
    expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument()
    expect(within(dialog).queryByText(/no payment recorded yet/)).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I have reviewed September 2026 payroll." }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Close period" }))
    await waitFor(() =>
      expect(closePayrollPeriod).toHaveBeenCalledWith("ws-1", "pp-sep", { reviewed: true, moveUnfinishedTo: null })
    )
  })

  it("reloads the period when more work became unfinished meanwhile (1605)", async () => {
    vi.mocked(closePayrollPeriod).mockRejectedValue(new ApiError(400, "Còn task: 3 task", 1605))
    const { dialog, onClosed } = renderClose()
    await waitFor(() =>
      expect(within(dialog).getByRole("combobox", { name: "Move the 2 unfinished tasks to" })).toHaveTextContent("October 2026")
    )
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I have reviewed September 2026 payroll." }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Close period" }))
    expect(
      await within(dialog).findByText("This period still has unfinished or unpaid tasks. Choose an open period to move them to.")
    ).toBeInTheDocument()
    expect(onClosed).toHaveBeenCalled()
  })

  it("round E: unfinished tasks on a client invoice move like the others — no blocking list, Close stays available", async () => {
    vi.mocked(closePayrollPeriod).mockResolvedValue(
      okResponse({
        period: { ...SEP_2026, status: "CLOSED" },
        movedTaskCount: 2,
        movedToPeriodId: "pp-oct",
        detachedTaskCount: 0,
        unpaidEditors: [],
      })
    )
    const { dialog } = renderClose(testDetail({ unfinishedTaskCount: 2 }))
    await waitFor(() =>
      expect(within(dialog).getByRole("combobox", { name: "Move the 2 unfinished tasks to" })).toHaveTextContent("October 2026")
    )
    expect(within(dialog).getByText(/Tasks on a client invoice move too; the invoice keeps its own period\./)).toBeInTheDocument()
    expect(within(dialog).queryByRole("note", { name: "Unfinished tasks on a client invoice" })).not.toBeInTheDocument()
    expect(within(dialog).queryByText(/void the invoice/i)).not.toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole("checkbox", { name: "I have reviewed September 2026 payroll." }))
    const close = within(dialog).getByRole("button", { name: "Close period" })
    expect(close).toBeEnabled()
    fireEvent.click(close)
    await waitFor(() =>
      expect(closePayrollPeriod).toHaveBeenCalledWith("ws-1", "pp-sep", { reviewed: true, moveUnfinishedTo: "pp-oct" })
    )
  })
})
