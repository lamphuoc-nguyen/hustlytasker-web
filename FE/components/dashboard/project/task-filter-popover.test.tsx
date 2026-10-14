import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { listPayrollPeriods } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import TaskFilterPopover, {
  EMPTY_TASK_FILTERS,
  NO_PERIOD,
  filtersForAnotherWorkspace,
  taskFilterCount,
  type TaskFilters,
} from "@/components/dashboard/project/task-filter-popover"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, listPayrollPeriods: vi.fn() }
})

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
})

function renderPopover(value: TaskFilters = EMPTY_TASK_FILTERS, periodWorkspaceId: string | null = "ws-1") {
  const onApply = vi.fn()
  render(
    <TaskFilterPopover
      value={value}
      onApply={onApply}
      people={[]}
      formats={[]}
      periodWorkspaceId={periodWorkspaceId}
    />
  )
  return onApply
}

function openPanel() {
  fireEvent.click(screen.getByRole("button", { name: /Filter/ }))
  return screen.findByRole("dialog")
}

describe("TaskFilterPopover — Period (payroll period round C)", () => {
  it("counts a period filter like any other", () => {
    expect(taskFilterCount(EMPTY_TASK_FILTERS)).toBe(0)
    expect(taskFilterCount({ ...EMPTY_TASK_FILTERS, period: NO_PERIOD })).toBe(1)
    expect(EMPTY_TASK_FILTERS.period).toBeNull()
  })

  it("lists Any period, No period and every period with its status", async () => {
    renderPopover()
    const panel = await openPanel()
    const group = within(panel).getByRole("group", { name: "Period" })
    await waitFor(() => expect(within(group).getByRole("radio", { name: /October 2026/ })).toBeInTheDocument())
    expect(within(group).getByRole("radio", { name: "Any period" })).toBeChecked()
    expect(within(group).getByRole("radio", { name: "No period" })).toBeInTheDocument()
    expect(within(group).getByRole("radio", { name: /September 2026.*Locked/ })).toBeInTheDocument()
    expect(within(group).getByRole("radio", { name: /August 2026.*Closed/ })).toBeInTheDocument()
  })

  it("applies \"No period\" as the endpoint's word", async () => {
    const onApply = renderPopover()
    const panel = await openPanel()
    fireEvent.click(within(panel).getByRole("radio", { name: "No period" }))
    fireEvent.click(within(panel).getByRole("button", { name: "Apply filters" }))
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ period: "none" }))
  })

  it("applies one period id, and Clear goes back to any period", async () => {
    const onApply = renderPopover({ ...EMPTY_TASK_FILTERS, period: "pp-sep" })
    const panel = await openPanel()
    await waitFor(() => expect(within(panel).getByRole("radio", { name: /September 2026/ })).toBeChecked())
    fireEvent.click(within(panel).getByRole("radio", { name: /October 2026/ }))
    fireEvent.click(within(panel).getByRole("button", { name: "Apply filters" }))
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ period: "pp-oct" }))
  })

  it("says so when the workspace has no period yet", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    renderPopover()
    const panel = await openPanel()
    expect(await within(panel).findByText("No periods yet")).toBeInTheDocument()
    expect(within(panel).getByRole("radio", { name: "No period" })).toBeInTheDocument()
  })

  it("has no Period column without a workspace, and reads nothing until opened", async () => {
    renderPopover(EMPTY_TASK_FILTERS, null)
    expect(listPayrollPeriods).not.toHaveBeenCalled()
    const panel = await openPanel()
    expect(within(panel).queryByRole("group", { name: "Period" })).not.toBeInTheDocument()
  })
})

describe("filtersForAnotherWorkspace", () => {
  it("drops the period and the people on a workspace switch, and keeps the rest", () => {
    const before: TaskFilters = {
      ...EMPTY_TASK_FILTERS,
      period: "pp-oct",
      assignees: new Set(["u-an"]),
      kinds: new Set(["MEDIA"]),
    }
    const after = filtersForAnotherWorkspace(before)
    expect(after.period).toBeNull()
    expect(after.assignees.size).toBe(0)
    expect([...after.kinds]).toEqual(["MEDIA"])
    expect(taskFilterCount(after)).toBe(1)
  })

  it("keeps the same object when there is nothing to drop", () => {
    const filters: TaskFilters = { ...EMPTY_TASK_FILTERS, kinds: new Set(["MEDIA"]) }
    expect(filtersForAnotherWorkspace(filters)).toBe(filters)
  })
})
