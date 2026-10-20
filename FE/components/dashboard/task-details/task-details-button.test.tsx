import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { TaskResponse } from "@/lib/api"
import { getTask, getTaskColumns } from "@/lib/api/tasks"
import { getTaskTags } from "@/lib/api/tags"
import { TaskDetailsButton, TASK_VIEW_SHOWN_FIELDS } from "./task-details-button"

vi.mock("@/lib/api/tasks", async (load) => ({
  ...(await load<typeof import("@/lib/api/tasks")>()),
  getTask: vi.fn(),
  getTaskColumns: vi.fn(),
}))
vi.mock("@/lib/api/tags", () => ({ getTaskTags: vi.fn(), getMyTags: vi.fn(async () => ({ data: [] })), changeTaskTag: vi.fn() }))
vi.mock("@/lib/hooks/use-client-tree", async (load) => ({
  ...(await load<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => ({ byId: new Map(), foldersByClient: new Map() }),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({ workspaces: [] }) }))

const ok = <T,>(data: T) => ({ data, code: 200, message: "OK" })
const task = {
  id: "task-1", workspaceId: "ws", clientId: null, projectFolderId: null, title: "Launch teaser", kind: "MEDIA",
  status: "Đang thực hiện", type: "Reel", version: 1, propertySet: null, resourceItems: [], fileLink: null,
  notesEn: null, notesVi: null, isArchived: false, createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z",
} as unknown as TaskResponse

const context = { canManage: false, canViewMoney: false, members: [] }

/** A list row as the board renders it: it drags on pointer/keyboard, opens a menu on right click, reacts to clicks. */
function Row({ variant }: { variant?: "row" | "header" }) {
  return (
    <div
      data-testid="row"
      onClick={row.click} onPointerDown={row.pointer} onMouseDown={row.mouse} onTouchStart={row.touch} onKeyDown={row.key} onContextMenu={row.menu}
      onDragEnter={row.dragEnter} onDragOver={row.dragOver} onDragLeave={row.dragLeave} onDrop={row.drop}
    >
      <TaskDetailsButton taskId="task-1" workspaceId="ws" title="Launch teaser" context={context} variant={variant} />
    </div>
  )
}
const row = {
  click: vi.fn(), pointer: vi.fn(), mouse: vi.fn(), touch: vi.fn(), key: vi.fn(), menu: vi.fn(),
  // The list's stage group takes dropped files and creates a task from each.
  dragEnter: vi.fn(), dragOver: vi.fn(), dragLeave: vi.fn(), drop: vi.fn(),
}
const trigger = () => screen.getByRole("button", { name: "Details: Launch teaser" })

beforeEach(() => {
  Object.values(row).forEach((spy) => spy.mockReset())
  vi.mocked(getTask).mockReset().mockResolvedValue(ok(task))
  vi.mocked(getTaskTags).mockReset().mockResolvedValue(ok([]))
  vi.mocked(getTaskColumns).mockReset()
})

describe("TaskDetailsButton", () => {
  it("is named after the task, says it opens a dialog, and loads nothing until opened", () => {
    render(<Row />)
    expect(trigger()).toHaveAttribute("aria-haspopup", "dialog")
    expect(trigger()).not.toHaveTextContent("Details")
    expect(getTask).not.toHaveBeenCalled()
  })

  it("shows a visible Details label in the task header", () => {
    render(<Row variant="header" />)
    expect(trigger()).toHaveTextContent("Details")
  })

  it("never reaches the row: no row click, drag start, key or menu", () => {
    render(<Row />)
    fireEvent.pointerDown(trigger())
    fireEvent.mouseDown(trigger())
    fireEvent.touchStart(trigger())
    fireEvent.keyDown(trigger(), { key: "Enter" })
    fireEvent.keyDown(trigger(), { key: " " })
    fireEvent.contextMenu(trigger())
    fireEvent.click(trigger())
    for (const spy of Object.values(row)) expect(spy).not.toHaveBeenCalled()
  })

  it("keeps clicks and keys inside the open panel away from the row too", async () => {
    render(<Row />)
    fireEvent.click(trigger())
    const dialog = await screen.findByRole("dialog", { name: "Launch teaser" })
    await screen.findByText("Task type")
    fireEvent.pointerDown(dialog)
    fireEvent.click(dialog)
    fireEvent.keyDown(dialog, { key: "Enter" })
    for (const spy of Object.values(row)) expect(spy).not.toHaveBeenCalled()
  })

  it("keeps files dragged onto the open panel out of the row's drop zone, and refuses the drop there", async () => {
    render(<Row />)
    fireEvent.click(trigger())
    const dialog = await screen.findByRole("dialog", { name: "Launch teaser" })
    await screen.findByText("Task type")
    const file = new File(["clip"], "clip.mp4", { type: "video/mp4" })
    const dataTransfer = { types: ["Files"], files: [file], dropEffect: "copy" }
    fireEvent.dragEnter(dialog, { dataTransfer })
    // false = the event was cancelled: with "none" the browser neither drops nor opens the file.
    expect(fireEvent.dragOver(dialog, { dataTransfer })).toBe(false)
    expect(dataTransfer.dropEffect).toBe("none")
    fireEvent.dragLeave(dialog, { dataTransfer })
    expect(fireEvent.drop(dialog, { dataTransfer })).toBe(false)
    expect(row.dragEnter).not.toHaveBeenCalled()
    expect(row.dragOver).not.toHaveBeenCalled()
    expect(row.dragLeave).not.toHaveBeenCalled()
    expect(row.drop).not.toHaveBeenCalled()
  })

  it("while closed, leaves a file dragged over the trigger to the row, like the rest of it", () => {
    render(<Row />)
    const dataTransfer = { types: ["Files"], files: [], dropEffect: "copy" }
    fireEvent.dragOver(trigger(), { dataTransfer })
    fireEvent.drop(trigger(), { dataTransfer })
    expect(row.dragOver).toHaveBeenCalledTimes(1)
    expect(row.drop).toHaveBeenCalledTimes(1)
    expect(dataTransfer.dropEffect).toBe("copy")
  })

  it("opens the Details sheet, loads the task, and Escape closes it with focus back on the button", async () => {
    render(<Row />)
    trigger().focus()
    fireEvent.click(trigger())
    const dialog = await screen.findByRole("dialog", { name: "Launch teaser" })
    expect(getTask).toHaveBeenCalledWith("task-1")
    await screen.findByText("Task type")

    fireEvent.keyDown(dialog, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    await waitFor(() => expect(trigger()).toHaveFocus())
  })

  it("reopening reads the task again", async () => {
    render(<Row />)
    fireEvent.click(trigger())
    await screen.findByText("Task type")
    fireEvent.click(screen.getByRole("button", { name: "Close details" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    fireEvent.click(trigger())
    await screen.findByText("Task type")
    expect(getTask).toHaveBeenCalledTimes(2)
  })

  it("exports what the task header passes as shownElsewhere", () => {
    expect(TASK_VIEW_SHOWN_FIELDS).toContain("notes")
  })
})
