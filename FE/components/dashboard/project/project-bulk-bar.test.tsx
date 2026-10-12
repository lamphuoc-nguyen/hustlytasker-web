import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { bulkUpdateTaskStatus } from "@/lib/api"
import type { ApiResponse, TaskBulkResultResponse, TaskListItemResponse } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import ProjectBulkBar from "./project-bulk-bar"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, bulkUpdateTaskStatus: vi.fn() }
})

const WAITING = "Đang đợi giao"

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function task(id: string, status: string, assigneeId: string | null): TaskListItemResponse {
  return { id, title: id, status, assigneeId, version: 1, isArchived: false } as TaskListItemResponse
}

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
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
