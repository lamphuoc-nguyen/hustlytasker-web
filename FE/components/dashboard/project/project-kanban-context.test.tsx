import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import ProjectKanban, { ALL_CARD_FIELDS, type ProjectKanbanProps } from "./project-kanban"
import type { TaskListItemResponse, TaskMediaSummaryResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { getWorkspaceSettings } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  getWorkspaceSettings: vi.fn(),
}))

beforeEach(() => {
  // Unknown review switches unless a test says otherwise.
  vi.mocked(getWorkspaceSettings).mockReset().mockRejectedValue(new Error("not loaded in this test"))
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => true)
})

it("keeps every sortable card mounted and draws only those near the viewport", () => {
  let report!: IntersectionObserverCallback
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) { report = callback }
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  try {
    const task = { id: "near", workspaceId: "folder", title: "Near task", status: "Đang thực hiện", type: "Short form", kind: "MEDIA", createdAt: "2026-10-01T00:00:00Z" } as TaskListItemResponse
    const { container } = render(<ProjectKanban tasks={[task, { ...task, id: "far", title: "Far task" }]} membersById={new Map()} media={{}} unreadComments={{}} projectNameOf={() => "Project"}
      density="compact" fields={[]} canManage onOpen={vi.fn()} onSetStatus={vi.fn()} onCancel={vi.fn()} onAddTask={vi.fn()}
      taskContextOf={() => ({ canManage: true, members: [], moveActor: { isAdmin: true, userId: "viewer", editorsLocked: false } })} />)
    const items = container.querySelectorAll("[data-slot='kanban-item']")
    expect(items).toHaveLength(2)
    expect(screen.queryByText("Near task")).not.toBeInTheDocument()
    const body = items[0].querySelector("[data-slot='kanban-item-handle']")!.firstElementChild!
    act(() => report([{ target: body, isIntersecting: true, boundingClientRect: { height: 100 } } as never], {} as IntersectionObserver))
    expect(screen.getByText("Near task")).toBeInTheDocument()
    expect(screen.queryByText("Far task")).not.toBeInTheDocument()
  } finally { vi.unstubAllGlobals() }
})

describe("Global board source-folder permissions", () => {
  it("uses the source roster and keeps cancellation out of a reader's card menu", async () => {
    const task = { id: "task", workspaceId: "reader-folder", title: "Reader task", status: "Đang thực hiện", assigneeId: "editor", type: "Short form", kind: "MEDIA", createdAt: "2026-10-01T00:00:00Z" } as TaskListItemResponse
    const member = { userId: "editor", displayName: "Folder editor", username: "editor" } as WorkspaceMemberRow
    render(<ProjectKanban tasks={[task, { ...task, id: "admin-task", title: "Admin task", workspaceId: "admin-folder" }]} membersById={new Map()} media={{}} unreadComments={{}} projectNameOf={() => "Project"}
      density="compact" fields={["assignee"]} canManage onOpen={vi.fn()} onSetStatus={vi.fn()} onCancel={vi.fn()} onAddTask={vi.fn()}
      taskContextOf={row => ({ canManage: row.workspaceId === "admin-folder", members: row.workspaceId === "reader-folder" ? [member] : [], moveActor: { isAdmin: row.workspaceId === "admin-folder", userId: "viewer", editorsLocked: true } })} />)
    // The assignee by name, from the card's own board roster (no longer only an avatar's tooltip).
    expect(screen.getByText("Folder editor")).toBeInTheDocument()
    fireEvent.contextMenu(screen.getByText("Reader task"))
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    expect(screen.getByText("Reader task").closest('[data-slot="context-menu-trigger"]')).toBeNull()
    fireEvent.contextMenu(screen.getByText("Admin task"))
    await waitFor(() => expect(screen.getByRole("menu")).toBeInTheDocument())
    expect(screen.getByRole("menuitem", { name: "Cancel task" })).toBeInTheDocument()
  })
})

describe("Board cards (WP1.B)", () => {
  const A6 = "Đã nhận feedback (khách)"
  const A7 = "Đã sửa feedback (khách)"
  const member = (userId: string, displayName: string): WorkspaceMemberRow =>
    ({ userId, displayName, username: null, avatarUrl: null, role: "MEMBER" }) as WorkspaceMemberRow
  const membersById = new Map([member("ed-1", "Dang"), member("mai", "Mai")].map((m) => [m.userId, m]))
  const card = (id: string, status: string, extra: Partial<TaskListItemResponse> = {}) =>
    ({
      id, title: id, status, type: "Short form", kind: "MEDIA", workspaceId: "ws-1", clientId: 10, assigneeId: "ed-1",
      managerId: "mai", deadline: null, createdAt: "2026-10-01T00:00:00Z", ...extra,
    }) as TaskListItemResponse
  const media = (taskId: string): TaskMediaSummaryResponse => ({
    taskId, outputCount: 1, latestVersion: 2, playbackId: null, thumbnailToken: null, durationMs: null, openFeedbackCount: 1, outputs: [],
  })
  const editor = { isAdmin: false, userId: "ed-1", editorsLocked: false }

  function board(overrides: Partial<ProjectKanbanProps> = {}) {
    return render(
      <ProjectKanban
        tasks={[
          card("Fix the hook", A6, { clientChangesOpen: true, deadline: "2026-09-22T00:00:00" }),
          card("Back with notes fixed", A7),
          card("Rough cut", "Đang thực hiện"),
        ]}
        membersById={membersById}
        media={{ "Fix the hook": media("Fix the hook") }}
        unreadComments={{}}
        projectNameOf={() => "Spring launch"}
        density="comfortable"
        fields={ALL_CARD_FIELDS}
        canManage={false}
        moveActor={editor}
        onOpen={vi.fn()}
        onSetStatus={vi.fn()}
        onCancel={vi.fn()}
        onAddTask={vi.fn()}
        {...overrides}
      />
    )
  }
  const cardOf = (title: string) => screen.getByText(title).closest('[data-slot="kanban-item"]') as HTMLElement

  it("puts the status and who acts next on each card, in its column's hue", async () => {
    vi.mocked(getWorkspaceSettings).mockResolvedValue({
      data: { workspaceId: "ws-1", extendedEditorPermissions: false, supervisorReviewEveryRound: false } as WorkspaceSettingsResponse,
    } as never)
    board()
    const chip = cardOf("Fix the hook").querySelector('[data-slot="status-chip"]') as HTMLElement
    expect(chip).toHaveTextContent("Client requested changes · with you")
    // Same stage as the column the card sits in.
    expect(chip).toHaveAttribute("data-stage", "revisions")
    expect(chip.closest('[data-slot="kanban-column-content"]')).toHaveAttribute("data-value", "revisions")
    expect(chip.className).toContain("text-orange-800")
    // A card's ~223 px can't hold this chip on one line (233 px in Inter 12/500): it wraps instead of cutting "with you".
    expect(chip).toHaveClass("whitespace-normal", "h-auto", "[&>span:last-child]:whitespace-normal")
    expect(chip).not.toHaveClass("whitespace-nowrap")
    await waitFor(() =>
      expect(cardOf("Back with notes fixed").querySelector('[data-slot="status-chip"]')).toHaveTextContent("Client feedback fixed · with Mai")
    )
    expect(cardOf("Back with notes fixed").querySelector('[data-slot="status-chip"]')).toHaveAttribute("data-stage", "client")
  })

  it("names the viewer's turn from the page's signed-in user when it is given", () => {
    board({ currentUserId: "mai", canManage: true, moveActor: { isAdmin: true, userId: "mai", editorsLocked: false } })
    expect(cardOf("Back with notes fixed").querySelector('[data-slot="status-chip"]')).toHaveTextContent("Client feedback fixed · with you")
    expect(cardOf("Fix the hook").querySelector('[data-slot="status-chip"]')).toHaveTextContent("Client requested changes · with Dang")
  })

  it("says what the date is, and who the card is with by name", () => {
    board()
    const hook = within(cardOf("Fix the hook"))
    expect(hook.getByText("Due Sep 22 · V2")).toBeInTheDocument()
    // The viewer's own card reads "You"; nobody is only an avatar.
    expect(hook.getByText("You")).toBeInTheDocument()
    board({ currentUserId: "mai", moveActor: { isAdmin: true, userId: "mai", editorsLocked: false } })
    expect(screen.getAllByText("Dang").length).toBeGreaterThan(0)
  })

  it.each(["comfortable", "compact"] as const)("has no 9–10 px text on a %s card", (density) => {
    const { container } = board({
      density,
      tasks: [card("Late one", "Quá hạn", { overdue: true, deadline: "2026-09-22T00:00:00" }), card("Fix the hook", A6, { clientChangesOpen: true })],
    })
    const html = [...container.querySelectorAll('[data-slot="kanban-item"]')].map((item) => item.outerHTML).join("")
    expect(html).not.toMatch(/text-\[(?:[0-9]|10)px\]/)
    // The overdue flag is a status: 12 px, not the small badge.
    expect(container.querySelector('[data-slot="task-overdue-badge"]')?.className).toContain("text-xs")
    if (density === "compact") expect(screen.getAllByText("Spring launch")[0].className).toContain("text-xs")
  })

  it("D13: a removed editor keeps their name on the card, with the marker word on its own line and no turn", () => {
    board({
      currentUserId: "mai",
      canManage: true,
      moveActor: { isAdmin: true, userId: "mai", editorsLocked: false },
      tasks: [
        // The roster still lists ed-1 (read before the removal); the task's own fields win.
        card("Gone cut", "Đang thực hiện", { assigneeRemoved: true, assigneeRemovedFrom: "AGENCY", assigneeRemovedName: "Dang Le" }),
        card("Left folder", "Đang thực hiện", { assigneeRemoved: true, assigneeRemovedFrom: "FOLDER", assigneeRemovedName: "Dang Le" }),
        card("Still here", "Đang thực hiện"),
      ],
    })
    const gone = cardOf("Gone cut")
    const chip = gone.querySelector<HTMLElement>('[data-slot="person-chip"]')!
    expect(chip).toHaveAttribute("data-removed", "AGENCY")
    expect(chip).toHaveTextContent(/^DLDang Le$/)
    expect(chip.parentElement).toHaveClass("max-w-[60%]", "items-end")
    expect(chip.parentElement!.querySelector('[data-slot="person-chip-marker"]')).toHaveTextContent(/^Removed from the agency$/)
    expect(gone.querySelector('[data-slot="status-chip"]')).toHaveTextContent(/^In progress$/)
    expect(cardOf("Left folder")).toHaveTextContent("No longer in the folder")
    // A member's card, and a server without the fields, are as before.
    expect(cardOf("Still here").querySelector('[data-slot="status-chip"]')).toHaveTextContent("In progress · with Dang")
    expect(cardOf("Still here").querySelector("[data-removed]")).toBeNull()
    expect(cardOf("Still here")).not.toHaveTextContent(/Removed from|No longer in/)
  })

  it("keeps Posted and the To Do '+' exactly as they were (D7)", () => {
    board({ canManage: true, moveActor: { isAdmin: true, userId: "mai", editorsLocked: false } })
    expect(screen.getByText("Posted")).toBeInTheDocument()
    expect(screen.getByLabelText("Add a task to To Do")).toBeInTheDocument()
    expect(screen.queryByLabelText("Add a task to Client Approval")).not.toBeInTheDocument()
    expect(screen.queryByLabelText("Add a task to Supervisor Approval")).not.toBeInTheDocument()
  })
})

describe("Board cards — Duplicate", () => {
  const card = (id: string, workspaceId: string) =>
    ({ id, title: id, workspaceId, status: "Đang thực hiện", assigneeId: null, type: "Short form", kind: "MEDIA", createdAt: "2026-10-01T00:00:00Z" }) as TaskListItemResponse

  function board(onDuplicate = vi.fn(), onOpen = vi.fn()) {
    render(
      <ProjectKanban tasks={[card("Admin card", "admin-folder"), card("Reader card", "reader-folder")]} membersById={new Map()} media={{}}
        unreadComments={{}} projectNameOf={() => null} density="compact" fields={[]} canManage onOpen={onOpen} onSetStatus={vi.fn()}
        onCancel={vi.fn()} onDuplicate={onDuplicate} onAddTask={vi.fn()}
        taskContextOf={row => ({ canManage: row.workspaceId === "admin-folder", members: [], moveActor: { isAdmin: row.workspaceId === "admin-folder", userId: "viewer", editorsLocked: true } })} />
    )
    return { onDuplicate, onOpen }
  }

  it("offers Duplicate… in a creator's card menu (⋯ and right-click), without opening the card", async () => {
    const { onDuplicate, onOpen } = board()
    fireEvent.click(screen.getByRole("button", { name: "More actions: Admin card" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate…" }))
    expect(onDuplicate).toHaveBeenCalledWith(expect.objectContaining({ id: "Admin card" }))
    expect(onOpen).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument())
    fireEvent.contextMenu(screen.getByText("Admin card"))
    expect(await screen.findByRole("menuitem", { name: "Duplicate…" })).toBeInTheDocument()
  })

  it("gives a reader's card no menu at all", () => {
    board()
    expect(screen.queryByRole("button", { name: "More actions: Reader card" })).not.toBeInTheDocument()
    expect(screen.getByText("Reader card").closest('[data-slot="context-menu-trigger"]')).toBeNull()
  })
})
