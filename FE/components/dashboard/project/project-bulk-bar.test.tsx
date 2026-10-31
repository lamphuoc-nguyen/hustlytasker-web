import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { bulkSetTaskPeriod, bulkUpdateTaskStatus, getAssignableOutsiders, listPayrollPeriods } from "@/lib/api"
import type { ApiResponse, TaskBulkResultResponse, TaskListItemResponse } from "@/lib/api"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { emptyPeriodList, testPeriod, testPeriodList, OCT_2026, SEP_2026, AUG_2026 } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import ProjectBulkBar from "./project-bulk-bar"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    bulkUpdateTaskStatus: vi.fn(),
    bulkSetTaskPeriod: vi.fn(),
    getAssignableOutsiders: vi.fn(),
    listPayrollPeriods: vi.fn(),
  }
})

const WAITING = "Đang đợi giao"

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function task(id: string, status: string, assigneeId: string | null): TaskListItemResponse {
  return { id, title: id, status, assigneeId, version: 1, isArchived: false } as TaskListItemResponse
}

let toastAdd: ReturnType<typeof vi.spyOn>

const NOV = testPeriod("pp-nov", "OPEN", "November 2026")

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods)
    .mockReset()
    .mockResolvedValue(ok(testPeriodList({ periods: [NOV, OCT_2026, SEP_2026, AUG_2026], defaultPeriodId: "pp-nov" })))
  vi.mocked(bulkSetTaskPeriod).mockReset()
  vi.mocked(getAssignableOutsiders).mockReset().mockResolvedValue(ok([]))
  vi.mocked(bulkUpdateTaskStatus)
    .mockReset()
    .mockResolvedValue(ok({ succeeded: 2, failed: 0, results: [] } as unknown as TaskBulkResultResponse))
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderBar(tasks: TaskListItemResponse[]) {
  const onDone = vi.fn()
  render(<ProjectBulkBar workspaceId="ws-1" tasks={tasks} members={[]} onDone={onDone} onClear={() => {}} />)
  return onDone
}

async function pickStatus(label: string) {
  const trigger = screen.getAllByRole("combobox").find((el) => el.textContent?.includes("Set status..."))
  if (!trigger) throw new Error("no Set status... select")
  fireEvent.click(trigger)
  const list = await screen.findByRole("listbox")
  const option = within(list).getByRole("option", { name: label })
  // Base UI takes a mouse click only on an item the pointer went down on (or the highlighted one).
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

describe("ProjectBulkBar — bulk Waiting to assign returns tasks to the queue (QA VQ-32)", () => {
  it("partitions mixed-folder status writes and combines partial failures", async () => {
    vi.mocked(bulkUpdateTaskStatus)
      .mockResolvedValueOnce(ok({ requested: 1, succeeded: 1, failed: 0, results: [] }))
      .mockRejectedValueOnce(new ApiError(403, "Forbidden", 1003))
    const onDone = renderBar([
      { ...task("october-task", "Nhận task", "ed-1"), workspaceId: "october" },
      { ...task("september-task", "Nhận task", "ed-1"), workspaceId: "september" },
    ])
    await pickStatus("In progress")
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(vi.mocked(bulkUpdateTaskStatus).mock.calls).toEqual([
      ["october", { items: [{ taskId: "october-task", version: 1 }], status: "Đang thực hiện" }],
      ["september", { items: [{ taskId: "september-task", version: 1 }], status: "Đang thực hiện" }],
    ])
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "Status changed: 1 done, 1 failed" }))
  })

  it("does not load or allow a payroll period for a mixed-folder selection", () => {
    renderBar([
      { ...task("a", "Nhận task", "ed-1"), workspaceId: "october" },
      { ...task("b", "Nhận task", "ed-1"), workspaceId: "september" },
    ])
    expect(screen.getByRole("combobox", { name: "Move to period: 2 selected tasks" })).toBeDisabled()
    expect(screen.getByText("Select tasks from one folder to change their period or sub project.")).toBeInTheDocument()
    expect(listPayrollPeriods).not.toHaveBeenCalled()
  })

  it("loads periods from the selected tasks' folder instead of the surrounding page", async () => {
    renderBar([{ ...task("a", "Nhận task", "ed-1"), workspaceId: "september" }])
    await waitFor(() => expect(listPayrollPeriods).toHaveBeenCalledWith("september"))
  })

  it("asks first when the selection has editors on it, then sends the bulk status", async () => {
    const onDone = renderBar([task("t-1", "Đang thực hiện", "ed-1"), task("t-2", "Nhận task", "ed-2")])

    await pickStatus("Waiting to assign")

    expect(await screen.findByRole("heading", { name: "Return 2 tasks to the queue?" })).toBeInTheDocument()
    expect(screen.getByText("Their editors are taken off and their deadlines are cleared.")).toBeInTheDocument()
    expect(bulkUpdateTaskStatus).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Return to queue" }))

    await waitFor(() =>
      expect(bulkUpdateTaskStatus).toHaveBeenCalledWith("ws-1", {
        items: [
          { taskId: "t-1", version: 1 },
          { taskId: "t-2", version: 1 },
        ],
        status: WAITING,
      })
    )
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })

  it("sends nothing when the admin cancels", async () => {
    renderBar([task("t-1", "Đang thực hiện", "ed-1")])

    await pickStatus("Waiting to assign")
    expect(await screen.findByRole("heading", { name: "Return 1 task to the queue?" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Return 1 task to the queue?" })).not.toBeInTheDocument()
    )
    expect(bulkUpdateTaskStatus).not.toHaveBeenCalled()
  })

  it("does not ask for other statuses", async () => {
    renderBar([task("t-1", "Nhận task", "ed-1")])

    await pickStatus("In progress")

    await waitFor(() =>
      expect(bulkUpdateTaskStatus).toHaveBeenCalledWith("ws-1", {
        items: [{ taskId: "t-1", version: 1 }],
        status: "Đang thực hiện",
      })
    )
    expect(screen.queryByRole("heading", { name: /to the queue\?/ })).not.toBeInTheDocument()
  })

  it("asks for Assigned too when a selected working task has nobody on it — the server returns it to the queue (r3-final)", async () => {
    // t-1's editor's account was deleted; t-2 keeps its editor (Assigned). Only t-1 goes back to the queue.
    const onDone = renderBar([task("t-1", "Đang thực hiện", null), task("t-2", "Đang thực hiện", "ed-2")])

    await pickStatus("Assigned")

    expect(await screen.findByRole("heading", { name: "Return 1 task to the queue?" })).toBeInTheDocument()
    expect(screen.getByText("Its deadline is cleared.")).toBeInTheDocument()
    expect(bulkUpdateTaskStatus).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Return to queue" }))

    await waitFor(() =>
      expect(bulkUpdateTaskStatus).toHaveBeenCalledWith("ws-1", {
        items: [
          { taskId: "t-1", version: 1 },
          { taskId: "t-2", version: 1 },
        ],
        status: "Nhận task",
      })
    )
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })

  it("does not ask for Assigned when every selected task has an editor", async () => {
    renderBar([task("t-1", "Đang thực hiện", "ed-1")])

    await pickStatus("Assigned")

    await waitFor(() =>
      expect(bulkUpdateTaskStatus).toHaveBeenCalledWith("ws-1", {
        items: [{ taskId: "t-1", version: 1 }],
        status: "Nhận task",
      })
    )
    expect(screen.queryByRole("heading", { name: /to the queue\?/ })).not.toBeInTheDocument()
  })
})

describe("ProjectBulkBar — Move to period (payroll period round C)", () => {
  const MOVE_LABEL = "Move to period: 2 selected tasks"

  async function openPeriods() {
    await waitFor(() => expect(screen.getByRole("combobox", { name: MOVE_LABEL })).toBeEnabled())
    fireEvent.click(screen.getByRole("combobox", { name: MOVE_LABEL }))
    return screen.findByRole("listbox")
  }

  function choose(list: HTMLElement, name: RegExp) {
    const option = within(list).getByRole("option", { name })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
  }

  it("lists the open periods only", async () => {
    renderBar([task("t-1", "Nhận task", "ed-1"), task("t-2", "Nhận task", "ed-1")])
    const list = await openPeriods()
    expect(within(list).getByRole("option", { name: /November 2026/ })).toBeInTheDocument()
    expect(within(list).getByRole("option", { name: /October 2026/ })).toBeInTheDocument()
    expect(within(list).queryByRole("option", { name: /September 2026/ })).not.toBeInTheDocument()
    expect(within(list).queryByRole("option", { name: /August 2026/ })).not.toBeInTheDocument()
    // No "Create period" here — periods are made on the Salary page.
    expect(within(list).queryByRole("option", { name: /Create/ })).not.toBeInTheDocument()
  })

  it("moves the selection with each task's version, then reloads the list and the period counts", async () => {
    vi.mocked(bulkSetTaskPeriod).mockResolvedValue(
      ok({ requested: 2, succeeded: 2, failed: 0, results: [] } as unknown as TaskBulkResultResponse),
    )
    const onDone = renderBar([task("t-1", "Nhận task", "ed-1"), task("t-2", "Nhận task", "ed-1")])

    choose(await openPeriods(), /November 2026/)

    await waitFor(() =>
      expect(bulkSetTaskPeriod).toHaveBeenCalledWith("ws-1", {
        items: [
          { taskId: "t-1", version: 1 },
          { taskId: "t-2", version: 1 },
        ],
        payrollPeriodId: "pp-nov",
      })
    )
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Moved to period: 2 tasks" }))
    await waitFor(() => expect(listPayrollPeriods).toHaveBeenCalledTimes(2))
  })

  it("words a refused row in English (a task of a locked period: 1604)", async () => {
    vi.mocked(bulkSetTaskPeriod).mockResolvedValue(
      ok({
        requested: 2,
        succeeded: 1,
        failed: 1,
        results: [
          { taskId: "t-1", ok: true, version: 2 },
          { taskId: "t-2", ok: false, code: 1604, message: "Kỳ lương không mở" },
        ],
      } as unknown as TaskBulkResultResponse),
    )
    renderBar([task("t-1", "Nhận task", "ed-1"), task("t-2", "Nhận task", "ed-1")])

    choose(await openPeriods(), /October 2026/)

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith({
        type: "error",
        title: "Moved to period: 1 done, 1 failed",
        description: "A task can only move into an open payroll period, and never out of a locked one or out of a closed one that paid it.",
      })
    )
  })

  it("words a refused request in English", async () => {
    vi.mocked(bulkSetTaskPeriod).mockRejectedValue(new ApiError(429, "Quá nhiều yêu cầu", 429))
    renderBar([task("t-1", "Nhận task", "ed-1"), task("t-2", "Nhận task", "ed-1")])
    choose(await openPeriods(), /October 2026/)
    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith({
        type: "error",
        title: "Moved to period failed",
        description: "Too many changes in a short time. Wait a few minutes and try again.",
      })
    )
  })

  it("says so when the workspace has no period yet", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(emptyPeriodList()))
    renderBar([task("t-1", "Nhận task", "ed-1"), task("t-2", "Nhận task", "ed-1")])
    await waitFor(() => expect(screen.getByRole("combobox", { name: MOVE_LABEL })).toHaveTextContent("No periods yet"))
    expect(screen.getByRole("combobox", { name: MOVE_LABEL })).toBeDisabled()
  })
})

describe("ProjectBulkBar — a status move refused inside a locked period", () => {
  it("shows the task-status wording of 1197", async () => {
    vi.mocked(bulkUpdateTaskStatus).mockResolvedValue(
      ok({
        requested: 1,
        succeeded: 0,
        failed: 1,
        results: [{ taskId: "t-1", ok: false, code: 1197, message: "Kỳ đã khoá" }],
      } as unknown as TaskBulkResultResponse),
    )
    renderBar([task("t-1", "Nhận task", "ed-1")])
    await pickStatus("In progress")
    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({
          description:
            "This task's payroll period doesn't allow this change. If the period is locked, revert its bonuses first. If it's closed and didn't pay this task, move the task to an open period first.",
        })
      )
    )
  })
})

describe("ProjectBulkBar — assigning to someone outside the folder", () => {
  function openAssign() {
    const trigger = screen.getAllByRole("combobox").find((el) => el.textContent?.includes("Assign to..."))
    if (!trigger) throw new Error("no Assign to... picker")
    fireEvent.click(trigger)
  }

  it("offers the agency's other people for tasks of one folder", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(
      ok([{ userId: "nam", username: "nam", displayName: "Nam Pham", avatarUrl: null }])
    )
    renderBar([
      { ...task("a", WAITING, null), workspaceId: "october" },
      { ...task("b", WAITING, null), workspaceId: "october" },
    ])

    openAssign()

    expect(await screen.findByRole("option", { name: /Nam Pham/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).toHaveBeenCalledWith("october")
  })

  it("asks nothing for a selection across folders", async () => {
    renderBar([
      { ...task("a", WAITING, null), workspaceId: "october" },
      { ...task("b", WAITING, null), workspaceId: "september" },
    ])

    openAssign()

    await screen.findByRole("listbox")
    expect(getAssignableOutsiders).not.toHaveBeenCalled()
  })
})
