import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import type { TaskKind, TaskListItemResponse, WorkspaceRole } from "@/lib/api"
import type { GlobalFolderContext } from "@/lib/hooks/use-workspace-global-data"
import { GLOBAL_LIST_COLUMNS, LIST_COLUMN_LABELS, type ListColumn, type ProjectTaskListProps } from "./project/project-task-list"
import { EMPTY_TASK_FILTERS, UNASSIGNED, type TaskFilters } from "./project/task-filter-popover"
import { useTaskListColumns } from "./project/use-task-list-columns"
import WorkspaceGlobalView from "./workspace-global-view"

interface FilterProps { value: TaskFilters; onApply: (next: TaskFilters) => void; showPeople?: boolean }
const mocks = vi.hoisted(() => ({
  data: {} as Record<string, unknown>, reload: vi.fn(), open: vi.fn(),
  profileRole: "OWNER" as string, user: { id: "me" } as { id: string } | null, userLoading: false,
  filter: null as null | FilterProps,
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: mocks.user, loading: mocks.userLoading }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ profile: { id: "team", name: "Hustly Team", role: mocks.profileRole }, workspaceId: "sep", loading: false, error: null }),
  ActiveFolderProvider: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/lib/hooks/use-client-tree", async original => ({ ...await original<typeof import("@/lib/hooks/use-client-tree")>(), ClientTreeProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock("@/lib/hooks/use-workspace-global-data", async original => ({ ...await original<typeof import("@/lib/hooks/use-workspace-global-data")>(), useWorkspaceGlobalData: () => mocks.data }))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ TASK_PARAM: "task", useOpenTask: () => mocks.open }))
vi.mock("@/components/dashboard/chat/chat-dock", () => ({ useTaskChat: () => vi.fn() }))
vi.mock("@/components/dashboard/project/use-task-status-move", () => ({ useTaskStatusMove: ({ taskActorOf }: { taskActorOf: (task: TaskListItemResponse) => unknown }) => ({ actor: {}, actorOf: taskActorOf, setStatus: vi.fn() }) }))
vi.mock("@/components/dashboard/project/project-task-list", async original => ({
  ...await original<typeof import("./project/project-task-list")>(),
  default: (props: ProjectTaskListProps) => <section aria-label="Task table"><p>{props.columns.join(",")}</p>{props.tasks.map(task => <button key={task.id} data-manage={props.taskContextOf?.(task).canManage} data-money={props.taskContextOf?.(task).canViewMoney} onClick={() => props.onOpen(task.id)}>{task.title} · {props.folderNameOf?.(task)}</button>)}</section>,
}))
vi.mock("@/components/dashboard/create-task/new-task-menu", () => ({ moveTasksToStage: vi.fn(), NewTaskMenu: ({ workspaceId }: { workspaceId: string }) => <button>Create in {workspaceId}</button> }))
vi.mock("@/components/dashboard/task-toolbar", () => ({ SortPopover: () => null, ToolbarSearch: () => null, ViewIcons: ({ children }: { children: ReactNode }) => children, ViewIconButton: ({ label, onClick }: { label: string; onClick: () => void }) => <button onClick={onClick}>{label}</button> }))
// The popover is replaced by a probe: the props it got (is the Editor column offered?) and its Apply.
vi.mock("@/components/dashboard/project/task-filter-popover", async original => ({
  ...await original<typeof import("./project/task-filter-popover")>(),
  default: (props: FilterProps) => { mocks.filter = props; return null },
}))
vi.mock("@/components/dashboard/team-performance-view", () => ({ default: () => <p>Folder workload</p> }))
vi.mock("@/components/dashboard/project-level-board", () => ({ default: () => <p>Folder project board</p> }))

const task = (id: string, workspaceId: string, assigneeId: string | null = null, kind: TaskKind = "MEDIA") =>
  ({ id, title: id, workspaceId, assigneeId, kind, payrollPeriodId: null, clientId: null, status: "Đang đợi giao", type: "Short form", createdAt: "2026-10-16T00:00:00Z" } as TaskListItemResponse)
const context = (id: string, role: WorkspaceRole): GlobalFolderContext => ({
  folder: {
    id, name: id === "oct" ? "October/2026" : "September/2026", myRole: role,
    description: null, profileId: "team", marketplaceOpen: false, status: "ACTIVE",
    cycleMonth: id === "oct" ? 10 : 9, cycleYear: 2026, createdAt: "2026-10-16T00:00:00Z",
  },
  access: {
    role, businessRole: role === "OWNER" ? "OWNER" : "EDITOR",
    managedProjectIds: [], delegation: null,
    permissions: {
      VIEW_MONEY: { mode: role === "OWNER" ? "WORKSPACE" : "OFF", clientIds: [], source: "ROLE_DEFAULT" },
      VIEW_WORKLOAD: { mode: "OWN", clientIds: [], source: "ROLE_DEFAULT" },
      VIEW_CALENDAR: { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT" },
      VIEW_ANALYTICS: { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT" },
      EDIT_BRIEF: { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT" },
      EDIT_LINKS: { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT" },
      EDIT_CONTACTS: { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT" },
    },
  },
  settings: {
    workspaceId: id, lockStatusForEditors: id === "sep", extendedEditorPermissions: false,
    supervisorReviewEveryRound: false, advanceParentOnOutputsApproved: false, reopenAfterClientFeedback: false,
    autoSubmitRevisedVersions: false, clientDownloadPolicy: "ALWAYS", updatedById: null, updatedAt: null,
    reopenAfterClientFeedbackEffective: false, reopenAfterClientFeedbackSince: null,
    moveToReviewWhenReady: false, moveOnClientChanges: false, markOverdueAndRemind: false, remindWhenIdle: false,
    idleManagerReviewEnabled: false, idleManagerReviewDays: 3, idleEditorFixEnabled: false, idleEditorFixDays: 3,
    idleClientEnabled: false, idleClientDays: 3, monthlyRankCountsAdjustments: false,
  },
  members: [], clients: [], byId: new Map(), foldersByClient: new Map(),
})
const data = (contexts: GlobalFolderContext[], tasks: TaskListItemResponse[], extra: Record<string, unknown> = {}) =>
  ({ contexts, tasks, media: {}, unread: {}, loading: false, error: null, reload: mocks.reload, ...extra })
/** What the probe popover's "Apply filters" would hand the page. */
const apply = (changes: Partial<TaskFilters>) => act(() => mocks.filter!.onApply({ ...EMPTY_TASK_FILTERS, ...changes }))
const rows = () => within(screen.getByLabelText("Task table")).queryAllByRole("button").map(row => row.textContent)

beforeEach(() => {
  mocks.profileRole = "OWNER"
  mocks.user = { id: "me" }
  mocks.userLoading = false
  mocks.filter = null
  // A mixed-role viewer: Owner of October, Editor on September.
  mocks.data = data([context("oct", "OWNER"), context("sep", "MEMBER")], [
    task("October cut", "oct", "me"), task("September cut", "sep", "ed", "DOCUMENT"), task("Open cut", "oct", null),
  ])
})

it("shows both months with source-aware rights and the page's default columns", async () => {
  render(<WorkspaceGlobalView />)
  expect(screen.getByText("October cut · October/2026")).toHaveAttribute("data-manage", "true")
  expect(screen.getByText("October cut · October/2026")).toHaveAttribute("data-money", "true")
  expect(screen.getByText("September cut · September/2026")).toHaveAttribute("data-manage", "false")
  expect(screen.getByText("September cut · September/2026")).toHaveAttribute("data-money", "false")
  // Which columns start visible is the column hook's rule (use-task-list-columns.ts, tested there); this page's part
  // is handing it its own catalogue — the source board first, then the agency-wide list columns.
  const catalogue: ListColumn[] = ["sourceFolder", ...GLOBAL_LIST_COLUMNS]
  const { result } = renderHook(() => useTaskListColumns("team:team", catalogue))
  expect(result.current.columns.length).toBeGreaterThan(0)
  const shown = () => screen.getByLabelText("Task table").querySelector("p")?.textContent?.split(",") ?? []
  expect(shown().join(",")).toBe(result.current.columns.join(","))
  // The catalogue really starts with the source board, and its switch reaches the table whatever the default is.
  const hadSource = shown().includes("sourceFolder")
  fireEvent.click(screen.getByRole("button", { name: "Columns" }))
  const items = await screen.findAllByRole("menuitemcheckbox")
  expect(items.map(item => item.textContent)).toEqual(catalogue.map(column => LIST_COLUMN_LABELS[column]))
  fireEvent.click(items[0])
  await waitFor(() => expect(shown().includes("sourceFolder")).toBe(!hadSource))
})
it("requires an explicit target folder before creating from Global, never defaults to last selected month", async () => {
  render(<WorkspaceGlobalView />)
  fireEvent.click(screen.getByRole("button", { name: "New Task" }))
  const dialog = await screen.findByRole("dialog")
  expect(within(dialog).queryByText(/Create in/)).not.toBeInTheDocument()
  expect(within(dialog).queryByRole("option", { name: "September/2026" })).not.toBeInTheDocument()
  fireEvent.change(within(dialog).getByLabelText("Folder for new tasks"), { target: { value: "oct" } })
  expect(within(dialog).getByText("Create in oct")).toBeInTheDocument()
})
it("allows the workload view from Project Level without rendering project boards in its place", async () => {
  render(<WorkspaceGlobalView projectLevel />)
  expect(screen.getAllByText("Folder project board")).toHaveLength(2)
  fireEvent.click(screen.getByRole("button", { name: "Workload" }))
  expect(await screen.findAllByText("Folder workload")).toHaveLength(2)
  expect(screen.queryByText("Folder project board")).not.toBeInTheDocument()
})

describe("filters the server would apply on a board page (S3)", () => {
  it("keeps only the chosen editor's rows and the shown count follows", () => {
    render(<WorkspaceGlobalView />)
    expect(rows()).toHaveLength(3)
    apply({ assignees: new Set(["ed"]) })
    expect(rows()).toEqual(["September cut · September/2026"])
    expect(screen.getByText("Hustly Team · 2 boards · 3 tasks · 1 shown")).toBeInTheDocument()
    expect(mocks.filter!.value.assignees).toEqual(new Set(["ed"]))
  })

  it("reads 'None assigned' as the tasks nobody holds, alone or with people", () => {
    render(<WorkspaceGlobalView />)
    apply({ assignees: new Set([UNASSIGNED]) })
    expect(rows()).toEqual(["Open cut · October/2026"])
    apply({ assignees: new Set([UNASSIGNED, "me"]) })
    expect(rows()).toEqual(["October cut · October/2026", "Open cut · October/2026"])
  })

  it("keeps only the chosen task types", () => {
    render(<WorkspaceGlobalView />)
    apply({ kinds: new Set<TaskKind>(["DOCUMENT"]) })
    expect(rows()).toEqual(["September cut · September/2026"])
    apply({ kinds: new Set<TaskKind>(["MEDIA"]) })
    expect(rows()).toEqual(["October cut · October/2026", "Open cut · October/2026"])
  })
})

describe("the Editor filter follows board management, never a role table", () => {
  it("is not offered to a viewer who manages no board, and a left-over people choice narrows nothing", () => {
    mocks.data = data([context("oct", "MEMBER"), context("sep", "MEMBER")], [
      task("October cut", "oct", "me"), task("September cut", "sep", "me"), task("Open cut", "oct", null),
    ])
    render(<WorkspaceGlobalView />)
    expect(mocks.filter!.showPeople).toBe(false)
    apply({ assignees: new Set(["someone-else"]) })
    expect(rows()).toHaveLength(3)
    expect(mocks.filter!.value.assignees.size).toBe(0)
  })

  it("is offered to a mixed-role viewer (Editor on one board, Supervisor or Owner on another)", () => {
    render(<WorkspaceGlobalView />)
    expect(mocks.filter!.showPeople).toBe(true)
  })
})

describe("header (D4: no toggle, one header per viewer)", () => {
  it("tells a viewer who manages no board how many tasks are theirs", () => {
    mocks.data = data([context("oct", "MEMBER"), context("sep", "MEMBER")], [
      task("October cut", "oct", "me"), task("September cut", "sep", "me"), task("Open cut", "oct", null),
    ])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("heading", { level: 1, name: "Your tasks" })).toBeInTheDocument()
    expect(screen.getByText("2 assigned to you")).toBeInTheDocument()
    expect(screen.queryByText(/boards?\b/)).not.toBeInTheDocument()
  })

  it("gives a viewer who manages any board the agency-wide header, with plurals", () => {
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("heading", { level: 1, name: "All tasks" })).toHaveClass("text-2xl", "font-heading")
    expect(screen.getByText("Hustly Team · 2 boards · 3 tasks")).toBeInTheDocument()
    expect(screen.queryByText(/assigned to you/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Global View · All folders/)).not.toBeInTheDocument()
  })

  it("uses the singular for one board and one task", () => {
    mocks.data = data([context("oct", "ADMIN")], [task("October cut", "oct", "ed")])
    render(<WorkspaceGlobalView />)
    expect(screen.getByText("Hustly Team · 1 board · 1 task")).toBeInTheDocument()
  })

  it("counts each board's brands and tasks with plurals in the Folders view", () => {
    render(<WorkspaceGlobalView />)
    fireEvent.click(screen.getByRole("button", { name: "Folders" }))
    expect(screen.getByText("0 brands · 2 tasks")).toBeInTheDocument()
    expect(screen.getByText("0 brands · 1 task")).toBeInTheDocument()
  })

  it("shows no number while loading, and no role-specific title before access is known", () => {
    mocks.data = data([], [], { loading: true })
    const { container } = render(<WorkspaceGlobalView />)
    expect(screen.getByRole("status")).toHaveTextContent("Loading…")
    expect(screen.queryByText(/\d+ (boards?|tasks?|folders?)|assigned to you/)).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument()
    expect(container.querySelector("[data-slot='global-header-skeleton']")).toHaveAttribute("aria-hidden", "true")
  })

  it("waits for the signed-in user before counting a non-manager's tasks", () => {
    mocks.data = data([context("oct", "MEMBER")], [task("October cut", "oct", "me")])
    mocks.user = null
    mocks.userLoading = true
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("heading", { level: 1, name: "Your tasks" })).toBeInTheDocument()
    expect(screen.queryByText(/assigned to you/)).not.toBeInTheDocument()
  })
})

describe("no board yet", () => {
  it("points an agency Owner or Supervisor at the + in the sidebar", () => {
    mocks.data = data([], [])
    render(<WorkspaceGlobalView />)
    // Only the viewer's own boards are listed, so an empty list never claims the agency has none.
    expect(screen.getByRole("heading", { level: 2, name: "You're not on a board yet." })).toBeInTheDocument()
    expect(screen.queryByText(/No boards/)).not.toBeInTheDocument()
    expect(screen.getByText("Use the + in the sidebar to add one.")).toBeInTheDocument()
    expect(screen.queryByText(/Ask your agency's Owner/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+ (boards?|tasks?|folders?)|assigned to you/)).not.toBeInTheDocument()
  })

  it("adds no '0 shown' beside the empty state when a filter is left on", () => {
    mocks.data = data([], [])
    render(<WorkspaceGlobalView />)
    apply({ kinds: new Set<TaskKind>(["DOCUMENT"]) })
    expect(screen.getByRole("heading", { level: 2, name: "You're not on a board yet." })).toBeInTheDocument()
    expect(screen.queryByText(/shown/)).not.toBeInTheDocument()
  })

  it("tells everyone else who adds them, without the + hint", () => {
    mocks.profileRole = "USER"
    mocks.data = data([], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("heading", { level: 2, name: "You're not on a board yet." })).toBeInTheDocument()
    expect(screen.getByText("Ask your agency's Owner to add you.")).toBeInTheDocument()
    expect(screen.queryByText(/Use the \+/)).not.toBeInTheDocument()
  })
})
