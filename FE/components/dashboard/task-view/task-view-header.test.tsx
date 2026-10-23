import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getWorkspaceSettings, updateTask, type MyAccessResponse, type TaskResponse } from "@/lib/api"
import { getTask } from "@/lib/api/tasks"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import { useWorkspaceMembers, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { TASK_VIEW_SHOWN_FIELDS, TaskDetailsButton } from "@/components/dashboard/task-details/task-details-button"
import TaskStageSelect from "./task-stage-select"
import TaskViewHeader, { taskTurnText } from "./task-view-header"

/** What the mocked hooks answer — each test sets the viewer and the board it needs. */
const ws: {
  workspaceRole: string | null
  workspaceId: string
  profile: { id: string } | null
  access: MyAccessResponse | null
  workspaces: unknown[]
} = { workspaceRole: "OWNER", workspaceId: "september", profile: { id: "profile-1" }, access: null, workspaces: [] }
type Viewer = { id: string; displayName: string; username: string; avatarUrl: string | null }
const me: { user: Viewer | null } = { user: { id: "owner", displayName: "Owner", username: "owner", avatarUrl: null } }
const tree: { byId: Map<number, ClientNode>; foldersByClient: Map<number, never[]> } = { byId: new Map(), foldersByClient: new Map() }

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  updateTask: vi.fn(),
  updateTaskStatus: vi.fn(),
  restoreCancelledTask: vi.fn(),
  getWorkspaceSettings: vi.fn(),
}))
// The Details panel loads the task once it opens; here it stays loading.
vi.mock("@/lib/api/tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/tasks")>()),
  getTask: vi.fn(() => new Promise(() => {})),
  getTaskColumns: vi.fn(() => new Promise(() => {})),
}))
vi.mock("@/lib/api/tags", () => ({
  getTaskTags: vi.fn(() => new Promise(() => {})),
  getMyTags: vi.fn(async () => ({ data: [] })),
  changeTaskTag: vi.fn(),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ws }))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => me }))
vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()),
  useWorkspaceMembers: vi.fn(),
}))
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => ({ ...tree, loading: false }),
}))
vi.mock("@/lib/hooks/use-theme", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))
// The real button (and its panel) renders; the spy records the props the header hands it.
vi.mock("@/components/dashboard/task-details/task-details-button", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/dashboard/task-details/task-details-button")>()
  return { ...actual, TaskDetailsButton: vi.fn(actual.TaskDetailsButton) }
})
vi.mock("./task-guided-actions", () => ({ default: () => null }))
vi.mock("./task-status-history", () => ({ default: () => null }))
vi.mock("./new-deadline-dialog", () => ({ default: () => null }))

const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "editor", role: "MEMBER", username: "linh", displayName: "Linh", avatarUrl: null },
  { userId: "mgr", role: "ADMIN", username: "mia", displayName: "Mia", avatarUrl: null },
  { userId: "owner", role: "OWNER", username: "owner", displayName: "Owner", avatarUrl: null },
]

const task = { id: "task-a", title: "Old title", version: 0, status: "Đang đợi giao", clientId: null } as TaskResponse

/** A video task on the October board, in Acme › Spring launch, with an editor, a Manager and a deadline. */
function placed(overrides: Partial<TaskResponse> = {}): TaskResponse {
  return {
    ...task,
    workspaceId: "october",
    kind: "MEDIA",
    clientId: 1002,
    status: "Nhận task",
    assigneeId: "editor",
    managerId: "mgr",
    deadline: "2026-10-09T00:00:00",
    clientReview: null,
    ...overrides,
  } as TaskResponse
}

function node(id: number, name: string, parentId: number | null): ClientNode {
  return { id, name, parentId, brandFolderId: null, children: [], raw: {} as ClientNode["raw"] }
}

function header(current: TaskResponse | null, extra: Partial<React.ComponentProps<typeof TaskViewHeader>> = {}) {
  return render(
    <TaskViewHeader task={current} projectName={null} canRename={false} onClose={vi.fn()} onRenamed={vi.fn()} {...extra} />
  )
}

function responsibility() {
  return document.querySelector<HTMLElement>('[data-slot="task-responsibility"]')!
}

beforeEach(() => {
  vi.clearAllMocks()
  ws.workspaceRole = "OWNER"
  ws.workspaceId = "september"
  ws.profile = { id: "profile-1" }
  ws.access = null
  me.user = { id: "owner", displayName: "Owner", username: "owner", avatarUrl: null }
  tree.byId = new Map()
  vi.mocked(useWorkspaceMembers).mockReturnValue({ members: MEMBERS, loading: false, error: null })
  vi.mocked(getWorkspaceSettings).mockResolvedValue({ code: 200, message: "OK", data: {} as never })
})

it("links back to the reviewed task's October project when Global last selected September", () => {
  window.history.replaceState(null, "", "/dashboard/tasks?task=task-a")
  render(
    <TaskViewHeader
      task={{ ...task, clientId: 1002, workspaceId: "october" }}
      projectName="October only"
      canRename={false}
      onClose={vi.fn()}
      onRenamed={vi.fn()}
    />
  )
  expect(screen.getByRole("link", { name: "October only" })).toHaveAttribute(
    "href", "/dashboard/projects/1002?folderScope=october"
  )
})

it("refreshes the underlying board when rename finishes after the task overlay closed", async () => {
  let finish!: (value: Awaited<ReturnType<typeof updateTask>>) => void
  vi.mocked(updateTask).mockImplementation(() => new Promise(resolve => { finish = resolve }))
  const changed = vi.fn()
  window.addEventListener(TASKS_CHANGED_EVENT, changed)
  const view = render(<TaskViewHeader task={task} projectName={null} canRename onClose={vi.fn()} onRenamed={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: "Old title" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "New title" } })
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Task name" }), { key: "Enter" })
  expect(changed).not.toHaveBeenCalled()
  view.unmount()
  await act(async () => finish({ code: 200, message: "Success", data: { ...task, title: "New title", version: 1 } }))
  expect(changed).toHaveBeenCalledOnce()
  window.removeEventListener(TASKS_CHANGED_EVENT, changed)
})

it("retains the rename draft and does not announce a change when the write fails", async () => {
  vi.mocked(updateTask).mockRejectedValue(new Error("Offline"))
  const changed = vi.fn()
  window.addEventListener(TASKS_CHANGED_EVENT, changed)
  render(<TaskViewHeader task={task} projectName={null} canRename onClose={vi.fn()} onRenamed={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: "Old title" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Keep this draft" } })
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Task name" }), { key: "Enter" })
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Task name" })).not.toHaveAttribute("readonly"))
  expect(screen.getByRole("textbox", { name: "Task name" })).toHaveValue("Keep this draft")
  expect(changed).not.toHaveBeenCalled()
  window.removeEventListener(TASKS_CHANGED_EVENT, changed)
})

it("Status history: what the sheet lists waits behind the (?) after its title; the task's name stays", async () => {
  render(<TaskViewHeader task={task} projectName={null} canRename={false} onClose={vi.fn()} onRenamed={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: "Task actions" }))
  fireEvent.click(await screen.findByRole("menuitem", { name: "Status history" }))

  const sheet = await screen.findByRole("dialog", { name: "Status history" })
  const help =
    "Every status change and every automation that was skipped, newest first. Times are Vietnam time. Only your team sees this."
  expect(within(sheet).getByRole("button", { name: "About Status history" })).toHaveAccessibleDescription(help)
  expect(within(sheet).getByText(help)).not.toBeVisible()
  expect(within(sheet).getByText("Old title")).toBeVisible()
})

describe("WP1.C — responsibility under the bar, without hovering", () => {
  it("reads the task's board members inside the header and names Brand › Project, editor, Manager and deadline", () => {
    tree.byId = new Map([
      [7, node(7, "Acme", null)],
      [1002, node(1002, "Spring launch", 7)],
    ])
    header(placed())

    // PLAN-REVIEW #10: no members prop — the header asks for the task's own board.
    expect(useWorkspaceMembers).toHaveBeenCalledWith("profile-1", "october")
    const line = responsibility()
    expect(line).toBeVisible()
    expect(within(line).getByRole("link", { name: "Acme › Spring launch" })).toHaveAttribute(
      "href",
      "/dashboard/projects/1002?folderScope=october"
    )
    expect(within(line).getByText("Assigned to").nextElementSibling).toHaveTextContent("Linh")
    expect(within(line).getByText("Managed by").nextElementSibling).toHaveTextContent("Mia")
    expect(line).toHaveTextContent("Due 9 Oct 2026")
    // No hover needed: nothing in the line hides its words in a title.
    expect(line.querySelector("[title]")).toBeNull()
  })

  it('calls the viewer "You" in the NavLink style', () => {
    me.user = { id: "editor", displayName: "Linh", username: "linh", avatarUrl: null }
    ws.workspaceRole = "MEMBER"
    header(placed())

    const you = within(responsibility()).getByText("You").closest('[data-slot="person-chip"]')!
    expect(you).toHaveAttribute("data-you", "true")
    expect(you).toHaveClass("bg-primary/10", "text-primary-ink")
    expect(within(responsibility()).queryByText("Linh")).not.toBeInTheDocument()
    expect(within(responsibility()).getByText("Assigned to").nextElementSibling).toBe(you)
  })

  it('states "Unassigned", "No manager" and "No deadline"', () => {
    header(placed({ assigneeId: null, managerId: null, deadline: null }))
    const line = responsibility()
    expect(within(line).getByText("Unassigned")).toBeVisible()
    expect(within(line).getByText("No manager")).toBeVisible()
    expect(within(line).getByText("No deadline")).toBeVisible()
  })

  it("BUG-S3-006: 'No manager' has a (?) that says where the notices go; a task with a Manager has none", () => {
    const view = header(placed({ managerId: null }))
    expect(within(responsibility()).getByRole("button", { name: "About Manager" })).toHaveAccessibleDescription(
      "Notices go to whoever assigned the task, or else to the folder's Owners and Supervisors."
    )
    view.unmount()
    header(placed({ managerId: "u-2" }))
    expect(within(responsibility()).queryByRole("button", { name: "About Manager" })).not.toBeInTheDocument()
  })

  it("holds a placeholder while the roster loads and never guesses a name it doesn't have", () => {
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [], loading: true, error: null })
    const view = header(placed())
    expect(responsibility()).toHaveTextContent("Assigned to")
    expect(responsibility()).not.toHaveTextContent("not on this board")

    // The roster failed: the person is left out rather than mislabelled.
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [], loading: false, error: "Failed to load members." })
    view.rerender(<TaskViewHeader task={placed()} projectName={null} canRename={false} onClose={vi.fn()} onRenamed={vi.fn()} />)
    expect(responsibility()).not.toHaveTextContent("Assigned to")
    expect(responsibility()).toHaveTextContent("Due 9 Oct 2026")

    // Answered, and the person isn't on this board any more.
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [MEMBERS[1]], loading: false, error: null })
    view.rerender(<TaskViewHeader task={placed()} projectName={null} canRename={false} onClose={vi.fn()} onRenamed={vi.fn()} />)
    expect(responsibility()).toHaveTextContent("Assigned to someone not in this folder")
  })
})

describe("D13 — a removed person keeps their name, with the marker", () => {
  const removed = {
    assigneeRemoved: true,
    assigneeRemovedFrom: "AGENCY",
    assigneeRemovedName: "Lan Editor",
  } as const

  it("names the removed editor with \"Removed from the agency\" and one (?) that says what it means", () => {
    // The roster no longer has the editor (a removal deletes the member row).
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [MEMBERS[1], MEMBERS[2]], loading: false, error: null })
    header(placed(removed))
    const line = responsibility()
    const chip = within(line).getByText("Assigned to").nextElementSibling as HTMLElement
    expect(chip).toHaveAttribute("data-slot", "person-chip")
    expect(chip).toHaveAttribute("data-removed", "AGENCY")
    expect(chip).toHaveTextContent("Lan Editor · Removed from the agency")
    expect(line).not.toHaveTextContent("someone not in this folder")
    expect(within(line).getByText("Managed by").nextElementSibling).toHaveTextContent("Mia")
    const tips = within(line).getAllByRole("button", { name: /^About / })
    expect(tips).toHaveLength(1)
    expect(tips[0]).toHaveAccessibleName("About Removed from the agency")
    expect(tips[0]).toHaveAccessibleDescription(
      "Someone no longer in the agency or the folder keeps their name on the task, so the record of who worked on it stays. " +
        "They no longer get notifications about this task. A folder Owner or Supervisor can assign the task to someone else."
    )
  })

  it("on a Completed task the (?) doesn't offer reassigning, which the server refuses until it is reopened", () => {
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [MEMBERS[1], MEMBERS[2]], loading: false, error: null })
    header(placed({ ...removed, status: "Hoàn tất" }))
    const tip = within(responsibility()).getByRole("button", { name: "About Removed from the agency" })
    expect(tip).toHaveAccessibleDescription(/They no longer get notifications about this task\.$/)
    expect(tip).not.toHaveAccessibleDescription(/assign/i)
  })

  it("shows the marker while the roster still loads, and even when a roster read earlier still lists the person", () => {
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [], loading: true, error: null })
    const view = header(placed(removed))
    expect(responsibility()).toHaveTextContent("Assigned toLELan Editor · Removed from the agency")

    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: MEMBERS, loading: false, error: null })
    view.rerender(<TaskViewHeader task={placed(removed)} projectName={null} canRename={false} onClose={vi.fn()} onRenamed={vi.fn()} />)
    expect(within(responsibility()).getByText("Assigned to").nextElementSibling).toHaveTextContent("Lan Editor · Removed from the agency")
  })

  it("a Manager who only left the folder: the folder wording, and one (?) after the last removed person", () => {
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [MEMBERS[2]], loading: false, error: null })
    header(placed({ ...removed, managerRemoved: true, managerRemovedFrom: "FOLDER", managerRemovedName: "Mia" }))
    const line = responsibility()
    expect(within(line).getByText("Managed by").nextElementSibling).toHaveTextContent("Mia · No longer in the folder")
    const tips = within(line).getAllByRole("button", { name: /^About / })
    expect(tips).toHaveLength(1)
    expect(within(line).getByText("Managed by").parentElement).toContainElement(tips[0])
    expect(tips[0]).toHaveAccessibleDescription(/assign the task to someone else and pick another Manager\.$/)
  })

  it("an older API (no fields): as before — the roster decides, and no marker or (?)", () => {
    vi.mocked(useWorkspaceMembers).mockReturnValue({ members: [MEMBERS[1]], loading: false, error: null })
    header(placed())
    expect(responsibility()).toHaveTextContent("Assigned to someone not in this folder")
    expect(responsibility()).not.toHaveTextContent(/Removed from|No longer in/)
    expect(within(responsibility()).queryByRole("button", { name: /^About / })).toBeNull()
  })

  it("the chip never says it is a removed person's turn, even from a roster that still lists them", () => {
    const review = placed({ status: "Đang thực hiện", managerRemoved: true, managerRemovedFrom: "AGENCY", managerRemovedName: "Mia" })
    const facts = { viewerId: "owner", isBoardManager: true, members: MEMBERS }
    expect(taskTurnText(placed({ status: "Đang thực hiện" }), facts)).toBe("with Linh")
    expect(taskTurnText(placed({ status: "Đang thực hiện", ...removed }), facts)).toBeNull()
    expect(taskTurnText(placed({ status: "Đã nộp video (nội bộ)" }), facts)).toBe("with Mia")
    expect(taskTurnText({ ...review, status: "Đã nộp video (nội bộ)" }, facts)).toBeNull()
  })
})

describe("WP1.C — the stage pill says who acts next (D9)", () => {
  function chip() {
    return document.querySelector<HTMLElement>('[data-slot="status-chip"]')!
  }

  function withStage(current: TaskResponse) {
    return header(current, {
      status: <TaskStageSelect task={current} canEdit={false} onChanged={vi.fn()} />,
    })
  }

  it('the editor reads "Assigned · with you" as visible text', () => {
    me.user = { id: "editor", displayName: "Linh", username: "linh", avatarUrl: null }
    ws.workspaceRole = "MEMBER"
    withStage(placed())
    expect(chip()).toHaveTextContent("Assigned · with you")
    expect(chip()).toBeVisible()
  })

  it("a board manager reads the Manager's name on a review status", () => {
    withStage(placed({ status: "Đã nộp video (nội bộ)" }))
    expect(chip()).toHaveTextContent("Submitted for review · with Mia")
    // A board manager's turn needs no switches: the settings aren't read for them.
    expect(getWorkspaceSettings).not.toHaveBeenCalled()
  })

  it("an editor's review chip waits for the board's switches, then names the Manager", async () => {
    me.user = { id: "editor", displayName: "Linh", username: "linh", avatarUrl: null }
    ws.workspaceRole = "MEMBER"
    vi.mocked(getWorkspaceSettings).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { extendedEditorPermissions: false } as never,
    })
    withStage(placed({ status: "Đã nộp video (nội bộ)" }))

    // Unknown switches: the status alone, never a guess.
    expect(chip()).toHaveTextContent(/^Submitted for review$/)
    await waitFor(() => expect(chip()).toHaveTextContent("Submitted for review · with Mia"))
    expect(getWorkspaceSettings).toHaveBeenCalledWith("october")
  })

  it("CO-15: the page's own send answer for an Editor with extended permissions names the Manager, never \"in review\"", () => {
    me.user = { id: "editor", displayName: "Linh", username: "linh", avatarUrl: null }
    ws.workspaceRole = "MEMBER"
    const current = placed({ status: "Đã nộp video (nội bộ)" })
    header(current, {
      status: <TaskStageSelect task={current} canEdit={false} onChanged={vi.fn()} />,
      turnFacts: { callerCanSendToClient: true, settings: { extendedEditorPermissions: true } },
    })
    // The server said this editor may send: the review is the Manager's, and the editor may send too (the strip says so).
    expect(chip()).toHaveTextContent("Submitted for review · with Mia")
    expect(chip()).not.toHaveTextContent("in review")
  })

  it("CO-16: given the page's switches, the header doesn't read them again; without them it reads them as before", async () => {
    me.user = { id: "editor", displayName: "Linh", username: "linh", avatarUrl: null }
    ws.workspaceRole = "MEMBER"
    const current = placed({ status: "Đã nộp video (nội bộ)" })
    const view = header(current, {
      status: <TaskStageSelect task={current} canEdit={false} onChanged={vi.fn()} />,
      turnFacts: { settings: { extendedEditorPermissions: false } },
    })
    // At once — no request of its own.
    expect(chip()).toHaveTextContent("Submitted for review · with Mia")
    expect(getWorkspaceSettings).not.toHaveBeenCalled()

    // The page's switches still loading (null): the status alone, and still no second read.
    view.rerender(
      <TaskViewHeader
        task={current}
        projectName={null}
        canRename={false}
        onClose={vi.fn()}
        onRenamed={vi.fn()}
        status={<TaskStageSelect task={current} canEdit={false} onChanged={vi.fn()} />}
        turnFacts={{ settings: null }}
      />
    )
    expect(chip()).toHaveTextContent(/^Submitted for review$/)
    expect(getWorkspaceSettings).not.toHaveBeenCalled()
  })

  it("taskTurnText: the server's send answer is a turn input only — false keeps the Manager's name, unknown uses the switches", () => {
    const review = placed({ status: "Đã nộp video (nội bộ)" })
    const facts = { viewerId: "editor", isBoardManager: false, members: MEMBERS }
    expect(taskTurnText(review, { ...facts, callerCanSendToClient: false, settings: { extendedEditorPermissions: true } })).toBe("with Mia")
    expect(taskTurnText(review, { ...facts, settings: { extendedEditorPermissions: true } })).toBe("in review")
    expect(taskTurnText(review, { ...facts, callerCanSendToClient: null })).toBeNull()
    // A document never takes it: only board managers decide one.
    const doc = placed({ kind: "DOCUMENT", status: "Đã nộp video (nội bộ)" })
    expect(taskTurnText(doc, { ...facts, callerCanSendToClient: true })).toBe("with Mia")
  })

  it("taskTurnText: documents are decided by board managers, so an editor reads the Manager's turn", () => {
    const doc = placed({ kind: "DOCUMENT", status: "Đã nộp video (nội bộ)" })
    expect(taskTurnText(doc, { viewerId: "editor", isBoardManager: false, members: MEMBERS })).toBe("with Mia")
    expect(taskTurnText(doc, { viewerId: "mgr", isBoardManager: true, members: MEMBERS })).toBe("with you")
    expect(taskTurnText(doc, { viewerId: null, isBoardManager: true, members: MEMBERS })).toBeNull()
  })
})

describe("WP1.C — Details in the header (D10)", () => {
  it("passes the board's people and the viewer's access, and lists what the task view already shows", () => {
    ws.access = { permissions: { VIEW_MONEY: { mode: "WORKSPACE", clientIds: [] } } } as unknown as MyAccessResponse
    header(placed())

    expect(screen.getByRole("button", { name: "Details: Old title" })).toBeVisible()
    const props = vi.mocked(TaskDetailsButton).mock.lastCall![0]
    expect(props).toMatchObject({
      taskId: "task-a",
      workspaceId: "october",
      title: "Old title",
      variant: "header",
      shownElsewhere: TASK_VIEW_SHOWN_FIELDS,
      context: { canManage: true, canViewMoney: true, members: MEMBERS, currentUserId: "owner" },
    })
    expect(TASK_VIEW_SHOWN_FIELDS).toEqual(
      expect.arrayContaining(["assignee", "manager", "due", "status", "project", "brand", "notes"])
    )
  })

  it("an editor without Money gets a read-only, money-free context", () => {
    me.user = { id: "editor", displayName: "Linh", username: "linh", avatarUrl: null }
    ws.workspaceRole = "MEMBER"
    ws.access = { permissions: {} } as unknown as MyAccessResponse
    header(placed())
    expect(vi.mocked(TaskDetailsButton).mock.lastCall![0].context).toMatchObject({
      canManage: false,
      canViewMoney: false,
      currentUserId: "editor",
    })
  })

  it("opens the panel over the task view without closing it", async () => {
    const onClose = vi.fn()
    header(placed(), { onClose })
    fireEvent.click(screen.getByRole("button", { name: "Details: Old title" }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(getTask).toHaveBeenCalledWith("task-a")
    expect(onClose).not.toHaveBeenCalled()
  })

  it("never pushes the bar's actions off a narrow screen: they wrap onto their own row and scroll there", () => {
    header(placed())
    const bar = document.querySelector("header")!
    const actions = document.querySelector<HTMLElement>('[data-slot="task-header-actions"]')!
    // The bar may wrap at every width (one row while it fits), never a fixed single row that runs off the screen.
    expect(bar).toHaveClass("flex-wrap", "min-h-14")
    expect(bar.className).not.toMatch(/flex-nowrap|(^|\s)(sm:)?h-14(\s|$)/)
    // The name gives way down to a few words before the actions wrap, and never grows past its own width.
    const name = within(bar).getByRole("button", { name: "Old title" }).parentElement!
    expect(name).toHaveClass("min-w-0", "basis-28", "grow", "max-w-max")
    // On its own row the actions never get wider than the bar; on a phone they always take that row.
    expect(actions).toHaveClass("max-w-full", "overflow-x-auto", "max-sm:w-full")
    expect(within(actions).getByRole("button", { name: "Details: Old title" })).toBeVisible()
  })

  it("sits in the bar's right group, before the light/dark switch", () => {
    header(placed())
    const actions = document.querySelector<HTMLElement>('[data-slot="task-header-actions"]')!
    const details = within(actions).getByRole("button", { name: "Details: Old title" })
    const light = within(actions).getByRole("button", { name: "Switch to light mode" })
    expect(details.compareDocumentPosition(light) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
