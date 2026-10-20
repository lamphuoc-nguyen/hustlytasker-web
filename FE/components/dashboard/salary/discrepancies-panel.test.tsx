import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { getPayrollDiscrepancies } from "@/lib/api"
import type { PayrollDiscrepanciesResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { testAdjustment, testDiscrepancy } from "@/lib/test-fixtures/payroll-salary"
import DiscrepanciesPanel from "./discrepancies-panel"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getPayrollDiscrepancies: vi.fn() }
})

function response(overrides: Partial<PayrollDiscrepanciesResponse> = {}): PayrollDiscrepanciesResponse {
  return {
    payrollPeriodId: "pp-sep",
    periodName: "September 2026",
    periodStatus: "CLOSED",
    count: 2,
    discrepancies: [
      testDiscrepancy(),
      testDiscrepancy({
        itemId: "item-2",
        taskId: "t-10",
        title: "Old teaser",
        kinds: ["TASK_DELETED"],
        taskExists: false,
        liveStatus: null,
        liveValue: null,
        deltaVnd: -300000,
        adjustment: testAdjustment({ valueVnd: -300000, periodName: "October 2026", sourceItemId: "item-2" }),
      }),
    ],
    ...overrides,
  }
}

beforeEach(() => {
  vi.mocked(getPayrollDiscrepancies).mockReset()
})

describe("DiscrepanciesPanel (Changes after lock)", () => {
  it("reads nothing and shows nothing when no task changed", () => {
    const { container } = render(
      <DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={0} reloadKey={0} canWrite onAdjust={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
    expect(getPayrollDiscrepancies).not.toHaveBeenCalled()
  })

  it("lists each change with the snapshot and live figures, and offers an adjustment once", async () => {
    const data = response()
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(okResponse(data))
    const onAdjust = vi.fn()
    render(<DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={2} reloadKey={0} canWrite onAdjust={onAdjust} />)

    expect(screen.getByRole("heading", { name: /Changes after lock/ })).toBeInTheDocument()
    // What the list is, and what to do about it, waits behind the heading's (?).
    const about =
      "These tasks changed after the period was locked. The snapshot is what gets paid: add an adjustment in an open period to make up for a change."
    expect(screen.getByRole("button", { name: "About Changes after lock" })).toHaveAccessibleDescription(about)
    expect(screen.getByText(about)).not.toBeVisible()
    const changed = (await screen.findByRole("link", { name: "Brand film" })).closest("li")!
    expect(within(changed).getByText("Value changed")).toBeInTheDocument()
    expect(within(changed).getByText("Snapshot 500.000 đ · now 600.000 đ · Completed")).toBeInTheDocument()
    expect(within(changed).getByText("+100.000 đ")).toBeInTheDocument()

    const deleted = screen.getByText("Old teaser").closest("li")!
    expect(within(deleted).getByText("Task deleted")).toBeInTheDocument()
    expect(within(deleted).getByText("Made up in October 2026: -300.000 đ")).toBeInTheDocument()
    expect(within(deleted).queryByRole("button", { name: /Add adjustment/ })).not.toBeInTheDocument()

    fireEvent.click(within(changed).getByRole("button", { name: "Add adjustment for Brand film" }))
    expect(onAdjust).toHaveBeenCalledWith(data.discrepancies[0], data)
  })

  it("round D: a made-up change undone since says to remove the adjustment, and offers no second one", async () => {
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(
      okResponse(
        response({
          count: 1,
          discrepancies: [
            testDiscrepancy({
              kinds: ["CHANGE_UNDONE"],
              liveValue: 500000,
              deltaVnd: 300000,
              adjustment: testAdjustment({ valueVnd: -300000, periodName: "October 2026", sourceItemId: "item-1" }),
            }),
          ],
        })
      )
    )
    render(<DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={1} reloadKey={0} canWrite onAdjust={vi.fn()} />)

    const row = (await screen.findByRole("link", { name: "Brand film" })).closest("li")!
    expect(within(row).getByText("Back as in the snapshot")).toBeInTheDocument()
    expect(within(row).getByText("Made up in October 2026: -300.000 đ")).toBeInTheDocument()
    expect(
      within(row).getByText(/The task matches the snapshot again: remove the adjustment in October 2026 while that period is open/)
    ).toBeInTheDocument()
    expect(within(row).getByText("+300.000 đ")).toBeInTheDocument()
    expect(within(row).queryByRole("button", { name: /Add adjustment/ })).not.toBeInTheDocument()
  })

  it("round D: a task completed by another editor after the lock offers to pay that editor too", async () => {
    const changed = testDiscrepancy({
      kinds: ["ASSIGNEE_CHANGED"],
      liveAssigneeId: "u-bao",
      liveAssigneeName: "Bao Le",
      liveValue: 400000,
      itemValueVnd: 400000,
      deltaVnd: -400000,
    })
    const data = response({ count: 1, discrepancies: [changed] })
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(okResponse(data))
    const onAdjust = vi.fn()
    const onPayLiveEditor = vi.fn()
    render(
      <DiscrepanciesPanel
        workspaceId="ws-1"
        periodId="pp-sep"
        count={1}
        reloadKey={0}
        canWrite
        onAdjust={onAdjust}
        onPayLiveEditor={onPayLiveEditor}
      />
    )

    const row = (await screen.findByRole("link", { name: "Brand film" })).closest("li")!
    expect(within(row).getByText(/Bao Le completed it\. The snapshot pays An Nguyen/)).toBeInTheDocument()
    fireEvent.click(within(row).getByRole("button", { name: "Add adjustment for Brand film" }))
    expect(onAdjust).toHaveBeenCalledWith(changed, data)
    fireEvent.click(within(row).getByRole("button", { name: "Pay Bao Le for Brand film" }))
    expect(onPayLiveEditor).toHaveBeenCalledWith(changed, data)
  })

  it("round D: no 'Pay' action when the new editor hasn't completed it, or for a reader", async () => {
    const notDone = testDiscrepancy({
      kinds: ["ASSIGNEE_CHANGED", "NOT_COMPLETED"],
      liveAssigneeId: "u-bao",
      liveAssigneeName: "Bao Le",
      liveCompleted: false,
      liveStatus: "Đang thực hiện",
    })
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(okResponse(response({ count: 1, discrepancies: [notDone] })))
    const { unmount } = render(
      <DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={1} reloadKey={0} canWrite onAdjust={vi.fn()}
        onPayLiveEditor={vi.fn()} />
    )
    await screen.findByRole("link", { name: "Brand film" })
    expect(screen.queryByRole("button", { name: /^Pay / })).not.toBeInTheDocument()
    unmount()

    const done = testDiscrepancy({ kinds: ["ASSIGNEE_CHANGED"], liveAssigneeId: "u-bao", liveAssigneeName: "Bao Le" })
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(okResponse(response({ count: 1, discrepancies: [done] })))
    render(
      <DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={1} reloadKey={1} canWrite={false} onAdjust={vi.fn()}
        onPayLiveEditor={vi.fn()} />
    )
    await screen.findByRole("link", { name: "Brand film" })
    expect(screen.queryByRole("button", { name: /^Pay / })).not.toBeInTheDocument()
  })

  it("has no adjustment button for someone who can't write payroll", async () => {
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(okResponse(response()))
    render(
      <DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={2} reloadKey={0} canWrite={false} onAdjust={vi.fn()} />
    )
    await screen.findByRole("link", { name: "Brand film" })
    expect(screen.queryByRole("button", { name: /Add adjustment/ })).not.toBeInTheDocument()
  })

  it("shows an English error with Retry", async () => {
    vi.mocked(getPayrollDiscrepancies)
      .mockRejectedValueOnce(new ApiError(403, "Không có quyền", 1103))
      .mockResolvedValueOnce(okResponse(response()))
    render(<DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={2} reloadKey={0} canWrite onAdjust={vi.fn()} />)
    expect(await screen.findByText("You don't have access to this workspace.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(await screen.findByRole("link", { name: "Brand film" })).toBeInTheDocument()
  })

  it("reads the list again when the period was reloaded, and can be folded away", async () => {
    vi.mocked(getPayrollDiscrepancies).mockResolvedValue(okResponse(response()))
    const { rerender } = render(
      <DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={2} reloadKey={0} canWrite onAdjust={vi.fn()} />
    )
    await screen.findByRole("link", { name: "Brand film" })
    rerender(<DiscrepanciesPanel workspaceId="ws-1" periodId="pp-sep" count={2} reloadKey={1} canWrite onAdjust={vi.fn()} />)
    await waitFor(() => expect(getPayrollDiscrepancies).toHaveBeenCalledTimes(2))

    const toggle = screen.getByRole("button", { name: "Hide" })
    expect(toggle).toHaveAttribute("aria-expanded", "true")
    fireEvent.click(toggle)
    expect(screen.getByRole("button", { name: "Show" })).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("link", { name: "Brand film" })).not.toBeInTheDocument()
  })
})
