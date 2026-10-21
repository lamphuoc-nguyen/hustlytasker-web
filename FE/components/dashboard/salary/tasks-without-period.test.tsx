import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { bulkSetTaskPeriod, listPayrollPeriods } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { okResponse, testPeriodList } from "@/lib/test-fixtures/payroll-periods"
import { testTaskWithoutPeriod } from "@/lib/test-fixtures/payroll-salary"
import { toast } from "@/components/ui/toast"
import TasksWithoutPeriod from "./tasks-without-period"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, listPayrollPeriods: vi.fn(), bulkSetTaskPeriod: vi.fn() }
})

let toastAdd: ReturnType<typeof vi.spyOn>

const TASKS = [
  testTaskWithoutPeriod(),
  testTaskWithoutPeriod({ id: "t-2", title: "AI draft", status: "Đang thực hiện", completed: false, completedAt: null, assigneeName: null, value: 0, version: 1 }),
]

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(bulkSetTaskPeriod).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

describe("TasksWithoutPeriod", () => {
  it("shows nothing when every task has a period", () => {
    const { container } = render(
      <TasksWithoutPeriod workspaceId="ws-1" count={0} tasks={[]} canWrite onAssigned={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it("lists the tasks in English and assigns the selected ones to the newest open period", async () => {
    vi.mocked(bulkSetTaskPeriod).mockResolvedValue(
      okResponse({
        requested: 2,
        succeeded: 2,
        failed: 0,
        results: [
          { taskId: "t-1", ok: true, version: 4, code: null, message: null },
          { taskId: "t-2", ok: true, version: 2, code: null, message: null },
        ],
      })
    )
    const onAssigned = vi.fn()
    render(<TasksWithoutPeriod workspaceId="ws-1" count={2} tasks={TASKS} canWrite onAssigned={onAssigned} />)

    expect(screen.getByRole("heading", { name: /Tasks without a period/ })).toBeInTheDocument()
    expect(screen.getByText("Completed · An Nguyen · Completed 3 Oct 2026")).toBeInTheDocument()
    expect(screen.getByText("In progress · No editor")).toBeInTheDocument()

    await waitFor(() => expect(screen.getByRole("combobox", { name: "Assign to" })).toHaveTextContent("October 2026"))
    const assign = screen.getByRole("button", { name: "Assign period" })
    expect(assign).toBeDisabled()
    // Outline, not lime (D12): the Salary page keeps its one lime fill for the period step.
    expect(assign.className).not.toContain("bg-primary")
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all 2" }))
    expect(screen.getByText("2 selected")).toBeInTheDocument()
    fireEvent.click(assign)

    await waitFor(() =>
      expect(bulkSetTaskPeriod).toHaveBeenCalledWith("ws-1", {
        items: [
          { taskId: "t-1", version: 3 },
          { taskId: "t-2", version: 1 },
        ],
        payrollPeriodId: "pp-oct",
      })
    )
    await waitFor(() => expect(onAssigned).toHaveBeenCalled())
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "2 tasks moved to October 2026" }))
  })

  it("keeps the failed rows selected and explains them in English", async () => {
    vi.mocked(bulkSetTaskPeriod).mockResolvedValue(
      okResponse({
        requested: 2,
        succeeded: 1,
        failed: 1,
        results: [
          { taskId: "t-1", ok: true, version: 4, code: null, message: null },
          { taskId: "t-2", ok: false, version: null, code: 1128, message: "Phiên bản cũ" },
        ],
      })
    )
    render(<TasksWithoutPeriod workspaceId="ws-1" count={2} tasks={TASKS} canWrite onAssigned={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Assign to" })).toHaveTextContent("October 2026"))
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Imported reel" }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Select AI draft" }))
    fireEvent.click(screen.getByRole("button", { name: "Assign period" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "Moved 1 of 2 tasks" }))
    )
    const call = toastAdd.mock.calls.at(-1)?.[0] as { description?: string }
    expect(call.description).not.toContain("Phiên bản")
    expect(screen.getByRole("checkbox", { name: "Select AI draft" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("checkbox", { name: "Select Imported reel" })).toHaveAttribute("aria-checked", "false")
  })

  it("reads the list again when every row failed, so a retry sends the tasks' new versions", async () => {
    vi.mocked(bulkSetTaskPeriod).mockResolvedValue(
      okResponse({
        requested: 1,
        succeeded: 0,
        failed: 1,
        results: [{ taskId: "t-1", ok: false, version: null, code: 1128, message: "Phiên bản cũ" }],
      })
    )
    const onAssigned = vi.fn()
    render(<TasksWithoutPeriod workspaceId="ws-1" count={2} tasks={TASKS} canWrite onAssigned={onAssigned} />)
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Assign to" })).toHaveTextContent("October 2026"))
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Imported reel" }))
    fireEvent.click(screen.getByRole("button", { name: "Assign period" }))

    await waitFor(() => expect(onAssigned).toHaveBeenCalled())
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "Couldn't assign the period" }))
    expect(screen.getByRole("checkbox", { name: "Select Imported reel" })).toHaveAttribute("aria-checked", "true")
  })

  it("reports a refused request in English", async () => {
    vi.mocked(bulkSetTaskPeriod).mockRejectedValue(new ApiError(403, "Không có quyền", 1103))
    render(<TasksWithoutPeriod workspaceId="ws-1" count={2} tasks={TASKS} canWrite onAssigned={vi.fn()} />)
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Assign to" })).toHaveTextContent("October 2026"))
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Imported reel" }))
    fireEvent.click(screen.getByRole("button", { name: "Assign period" }))
    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          title: "Couldn't assign the period",
          description: "You don't have access to this workspace.",
        })
      )
    )
  })

  it("is a read-only warning for someone who can't move tasks, and says when only some are listed", () => {
    render(<TasksWithoutPeriod workspaceId="ws-1" count={250} tasks={TASKS} canWrite={false} onAssigned={vi.fn()} />)
    expect(screen.getByText(/Showing the first 2\./)).toBeInTheDocument()
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Assign period" })).not.toBeInTheDocument()
  })
})
