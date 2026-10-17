import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react"

import { getWorkspaceSettings, updateTaskStatus } from "@/lib/api"
import type { ApiResponse, TaskListItemResponse, TaskResponse, TaskStatusValue } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { useTaskStatusMove } from "./use-task-status-move"
import { ApiError } from "@/lib/api/client"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, updateTaskStatus: vi.fn(), getWorkspaceSettings: vi.fn() }
})

const WAITING: TaskStatusValue = "Đang đợi giao"
const ASSIGNED: TaskStatusValue = "Nhận task"

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function task(overrides: Partial<TaskListItemResponse> = {}): TaskListItemResponse {
  return {
    id: "task-1",
    title: "Launch video",
    status: "Đang thực hiện",
    assigneeId: "ed-1",
    version: 5,
    isArchived: false,
    ...overrides,
  } as TaskListItemResponse
}

function Harness({ target, isAdmin, onChanged }: { target: TaskListItemResponse; isAdmin: boolean; onChanged: () => void }) {
  const move = useTaskStatusMove({ workspaceId: "ws-1", isAdmin, userId: isAdmin ? "admin-1" : "ed-1", onChanged })
  return (
    <>
      <button type="button" onClick={() => void move.setStatus(target, WAITING)}>
        Pick Waiting to assign
      </button>
      {/* The board's To Do column (COLUMN_DROP_STATUS.todo) drops Assigned. */}
      <button type="button" onClick={() => void move.setStatus(target, ASSIGNED, "DRAG")}>
        Drop on To Do
      </button>
      {move.dialog}
    </>
  )
}

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(updateTaskStatus).mockReset()
  vi.mocked(getWorkspaceSettings).mockReset().mockResolvedValue(ok({ lockStatusForEditors: false } as never))
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

describe("useTaskStatusMove — Waiting to assign is the return to the queue (QA VQ-32)", () => {
  it("checks the task's folder actor instead of an admin role from another folder", async () => {
    const onChanged = vi.fn()
    const { result } = renderHook(() => useTaskStatusMove({ workspaceId: null, isAdmin: true, userId: "viewer", onChanged,
      taskActorOf: () => ({ isAdmin: false, userId: "viewer", editorsLocked: false }),
    }))
    await act(async () => { await result.current.setStatus(task({ workspaceId: "reader-folder" }), "Đã huỷ") })
    expect(updateTaskStatus).not.toHaveBeenCalled()
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "Can't move this task there" }))
  })

  it("keeps a server-discovered editor lock within the folder that refused the move", async () => {
    vi.mocked(updateTaskStatus).mockRejectedValueOnce(new ApiError(403, "Locked", 1540))
      .mockResolvedValue(ok({ ...task(), status: "Đang thực hiện" } as unknown as TaskResponse))
    const { result, rerender } = renderHook(({ sourceLocked }) => useTaskStatusMove({ workspaceId: null, isAdmin: true, userId: "ed-1", onChanged: vi.fn(),
      taskActorOf: row => ({ isAdmin: false, userId: "ed-1", editorsLocked: row.workspaceId === "locked-folder" && sourceLocked }),
    }), { initialProps: { sourceLocked: false } })
    const locked = task({ id: "locked-task", workspaceId: "locked-folder", status: "Nhận task" })
    const open = task({ id: "open-task", workspaceId: "open-folder", status: "Nhận task" })
    await act(async () => { await result.current.setStatus(locked, "Đang thực hiện") })
    expect(result.current.actorOf(locked).editorsLocked).toBe(true)
    expect(result.current.actorOf(open).editorsLocked).toBe(false)
    await act(async () => { await result.current.setStatus(locked, "Đang thực hiện") })
    expect(updateTaskStatus).toHaveBeenCalledTimes(1)
    await act(async () => { await result.current.setStatus(open, "Đang thực hiện") })
    expect(updateTaskStatus).toHaveBeenCalledTimes(2)
    expect(updateTaskStatus).toHaveBeenLastCalledWith("open-task", expect.objectContaining({ status: "Đang thực hiện" }))
    rerender({ sourceLocked: true })
    expect(result.current.actorOf(locked).editorsLocked).toBe(true)
    rerender({ sourceLocked: false })
    expect(result.current.actorOf(locked).editorsLocked).toBe(false)
  })

  it("asks an admin first, then sends Waiting to assign", async () => {
    vi.mocked(updateTaskStatus).mockResolvedValue(
      ok({ id: "task-1", title: "Launch video", status: WAITING, assigneeId: null, deadline: null, version: 6 } as TaskResponse)
    )
    const onChanged = vi.fn()
    render(<Harness target={task()} isAdmin onChanged={onChanged} />)

    fireEvent.click(screen.getByRole("button", { name: "Pick Waiting to assign" }))

    expect(await screen.findByRole("heading", { name: "Return to the queue?" })).toBeInTheDocument()
    expect(
      screen.getByText(/The editor is taken off this task and its deadline is cleared\./)
    ).toBeInTheDocument()
    expect(updateTaskStatus).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Return to queue" }))

    await waitFor(() =>
      expect(updateTaskStatus).toHaveBeenCalledWith("task-1", { status: WAITING, version: 5, via: "MENU" })
    )
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
  })

  it("sends nothing when the admin cancels", async () => {
    const onChanged = vi.fn()
    render(<Harness target={task()} isAdmin onChanged={onChanged} />)

    fireEvent.click(screen.getByRole("button", { name: "Pick Waiting to assign" }))
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }))

    await waitFor(() => expect(screen.queryByRole("heading", { name: "Return to the queue?" })).not.toBeInTheDocument())
    expect(updateTaskStatus).not.toHaveBeenCalled()
  })

  it("refuses a completed task without asking (1548, as Unassign does)", async () => {
    const onChanged = vi.fn()
    render(<Harness target={task({ status: "Hoàn tất" })} isAdmin onChanged={onChanged} />)

    fireEvent.click(screen.getByRole("button", { name: "Pick Waiting to assign" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          description: "This task is completed. Reopen it (change its status) before assigning or unassigning.",
        })
      )
    )
    expect(screen.queryByRole("heading", { name: "Return to the queue?" })).not.toBeInTheDocument()
    expect(updateTaskStatus).not.toHaveBeenCalled()
  })

  it("never asks an editor: their pick follows the assignee (Assigned), so on an assigned task nothing moves", async () => {
    const onChanged = vi.fn()
    render(<Harness target={task({ status: "Nhận task" })} isAdmin={false} onChanged={onChanged} />)

    fireEvent.click(screen.getByRole("button", { name: "Pick Waiting to assign" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ description: "The task is already there." }))
    )
    expect(screen.queryByRole("heading", { name: "Return to the queue?" })).not.toBeInTheDocument()
    expect(updateTaskStatus).not.toHaveBeenCalled()
  })

  it("asks too when an orphaned working task is dropped on To Do — Assigned lands on Waiting to assign there (r3-final)", async () => {
    // Its editor's account was deleted (assigneeId ON DELETE SET NULL): the server derives Waiting to assign from the
    // empty assignee (C4) and returns the task to the queue, which clears the deadline — so the admin is asked first.
    vi.mocked(updateTaskStatus).mockResolvedValue(
      ok({ id: "task-1", title: "Launch video", status: WAITING, assigneeId: null, deadline: null, version: 6 } as TaskResponse)
    )
    const onChanged = vi.fn()
    render(<Harness target={task({ assigneeId: null })} isAdmin onChanged={onChanged} />)

    fireEvent.click(screen.getByRole("button", { name: "Drop on To Do" }))

    expect(await screen.findByRole("heading", { name: "Return to the queue?" })).toBeInTheDocument()
    expect(screen.getByText(/Its deadline is cleared\./)).toBeInTheDocument()
    expect(updateTaskStatus).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Return to queue" }))

    await waitFor(() =>
      expect(updateTaskStatus).toHaveBeenCalledWith("task-1", { status: ASSIGNED, version: 5, via: "DRAG" })
    )
  })

  it("does not ask when an admin drops a task with an editor on To Do — that keeps the editor (Assigned)", async () => {
    vi.mocked(updateTaskStatus).mockResolvedValue(
      ok({ id: "task-1", title: "Launch video", status: ASSIGNED, assigneeId: "ed-1", version: 6 } as TaskResponse)
    )
    const onChanged = vi.fn()
    render(<Harness target={task()} isAdmin onChanged={onChanged} />)

    fireEvent.click(screen.getByRole("button", { name: "Drop on To Do" }))

    await waitFor(() =>
      expect(updateTaskStatus).toHaveBeenCalledWith("task-1", { status: ASSIGNED, version: 5, via: "DRAG" })
    )
    expect(screen.queryByRole("heading", { name: "Return to the queue?" })).not.toBeInTheDocument()
  })
})
