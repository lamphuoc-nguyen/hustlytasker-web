import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import ProjectKanban from "./project-kanban"
import type { TaskListItemResponse } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"

beforeEach(() => {
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => true)
})

describe("Global board source-folder permissions", () => {
  it("uses the source roster and keeps cancellation out of a reader's card menu", async () => {
    const task = { id: "task", workspaceId: "reader-folder", title: "Reader task", status: "Đang thực hiện", assigneeId: "editor", type: "Short form", kind: "MEDIA", createdAt: "2026-10-01T00:00:00Z" } as TaskListItemResponse
    const member = { userId: "editor", displayName: "Folder editor", username: "editor" } as WorkspaceMemberRow
    render(<ProjectKanban tasks={[task, { ...task, id: "admin-task", title: "Admin task", workspaceId: "admin-folder" }]} membersById={new Map()} media={{}} unreadComments={{}} projectNameOf={() => "Project"}
      density="compact" fields={["assignee"]} canManage onOpen={vi.fn()} onSetStatus={vi.fn()} onCancel={vi.fn()} onAddTask={vi.fn()}
      taskContextOf={row => ({ canManage: row.workspaceId === "admin-folder", members: row.workspaceId === "reader-folder" ? [member] : [], moveActor: { isAdmin: row.workspaceId === "admin-folder", userId: "viewer", editorsLocked: true } })} />)
    expect(screen.getByTitle("Folder editor")).toBeInTheDocument()
    fireEvent.contextMenu(screen.getByText("Reader task"))
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    expect(screen.getByText("Reader task").closest('[data-slot="context-menu-trigger"]')).toBeNull()
    fireEvent.contextMenu(screen.getByText("Admin task"))
    await waitFor(() => expect(screen.getByRole("menu")).toBeInTheDocument())
    expect(screen.getByRole("menuitem", { name: "Cancel task" })).toBeInTheDocument()
  })
})
