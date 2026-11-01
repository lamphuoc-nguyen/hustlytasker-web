import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import type { TaskKind, TaskListItemResponse, WorkspaceRole } from "@/lib/api"
import type { GlobalFolderContext } from "@/lib/hooks/use-workspace-global-data"
import { GLOBAL_LIST_COLUMNS, LIST_COLUMN_LABELS, type ListColumn, type ProjectTaskListProps } from "./project/project-task-list"
import { EMPTY_TASK_FILTERS, UNASSIGNED, type TaskFilters } from "./project/task-filter-popover"
import { GLOBAL_VIEW_DEFAULT_COLUMNS } from "./project/task-list-defaults"
import { useTaskListColumns } from "./project/use-task-list-columns"
import WorkspaceGlobalView from "./workspace-global-view"

interface FilterProps { value: TaskFilters; onApply: (next: TaskFilters) => void; showPeople?: boolean }
const mocks = vi.hoisted(() => ({
  data: {} as Record<string, unknown>, reload: vi.fn(), open: vi.fn(), dataFor: vi.fn(),
  finished: {} as Record<string, unknown>, finishedFor: vi.fn(), reloadFinished: vi.fn(), loadMore: vi.fn(),
  search: null as null | ((value: string) => void),
  profileRole: "OWNER" as string, user: { id: "me" } as { id: string } | null, userLoading: false,
  filter: null as null | FilterProps, activeId: "sep" as string | null,
  marketplace: vi.fn(),
  // The agency's onboarding answer (agency-wide, from the server); null until it is known.
  onboarding: { brand: false } as { brand: boolean } | null, onboardingFor: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock("@/lib/api", async original => ({ ...await original<typeof import("@/lib/api")>(), getMarketplaceTasks: mocks.marketplace }))
vi.mock("@/lib/hooks/use-onboarding", () => ({
  useOnboarding: (profileId: string | null) => { mocks.onboardingFor(profileId); return { progress: profileId ? mocks.onboarding : null } },
}))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: mocks.user, loading: mocks.userLoading }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ profile: { id: "team", name: "Hustly Team", role: mocks.profileRole }, workspaceId: mocks.activeId, loading: false, error: null }),
  ActiveFolderProvider: ({ children }: { children: ReactNode }) => children,
}))
// The two setup cards are probes naming the board they were given; the board rule itself is the real one.
vi.mock("@/components/dashboard/getting-started-card", async original => ({
  ...await original<typeof import("./getting-started-card")>(),
  default: ({ workspaceId }: { workspaceId: string }) => <section aria-label="Getting started">Guide on {workspaceId}</section>,
}))
vi.mock("@/components/dashboard/first-brand-card", () => ({
  default: ({ workspaceId }: { workspaceId: string }) => <section aria-label="Create your first brand">First brand on {workspaceId}</section>,
}))
vi.mock("@/lib/hooks/use-client-tree", async original => ({ ...await original<typeof import("@/lib/hooks/use-client-tree")>(), ClientTreeProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock("@/lib/hooks/use-workspace-global-data", async original => ({ ...await original<typeof import("@/lib/hooks/use-workspace-global-data")>(), useWorkspaceGlobalData: (...args: unknown[]) => { mocks.dataFor(...args); return mocks.data } }))
vi.mock("@/lib/hooks/use-global-finished-tasks", async original => ({
  ...await original<typeof import("@/lib/hooks/use-global-finished-tasks")>(),
  useGlobalFinishedTasks: (...args: unknown[]) => { mocks.finishedFor(...args); return mocks.finished },
}))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ TASK_PARAM: "task", useOpenTask: () => mocks.open }))
vi.mock("@/components/dashboard/chat/chat-dock", () => ({ useTaskChat: () => vi.fn() }))
vi.mock("@/components/dashboard/project/use-task-status-move", () => ({ useTaskStatusMove: ({ taskActorOf }: { taskActorOf: (task: TaskListItemResponse) => unknown }) => ({ actor: {}, actorOf: taskActorOf, setStatus: vi.fn() }) }))
vi.mock("@/components/dashboard/project/project-task-list", async original => ({
  ...await original<typeof import("./project/project-task-list")>(),
  default: (props: ProjectTaskListProps) => <section aria-label="Task table"><p>{props.columns.join(",")}</p>{props.tasks.map(task => <button key={task.id} data-manage={props.taskContextOf?.(task).canManage} data-money={props.taskContextOf?.(task).canViewMoney} onClick={() => props.onOpen(task.id)}>{task.title} · {props.folderNameOf?.(task)}</button>)}</section>,
}))
vi.mock("@/components/dashboard/create-task/new-task-menu", () => ({ moveTasksToStage: vi.fn(), NewTaskMenu: ({ workspaceId }: { workspaceId: string }) => <button>Create in {workspaceId}</button> }))
// The view group is the toolbar's own `ViewIcons` (role "group", "View"); the search and sort are not under test.
vi.mock("@/components/dashboard/task-toolbar", async original => ({ ...await original<typeof import("./task-toolbar")>(), SortPopover: () => null, ToolbarSearch: ({ onChange }: { onChange: (value: string) => void }) => { mocks.search = onChange; return null } }))
// The popover is replaced by a probe: the props it got (is the Editor column offered?) and its Apply.
vi.mock("@/components/dashboard/project/task-filter-popover", async original => ({
  ...await original<typeof import("./project/task-filter-popover")>(),
  default: (props: FilterProps) => { mocks.filter = props; return null },
}))
vi.mock("@/components/dashboard/team-performance-view", () => ({ default: () => <p>Folder workload</p> }))
vi.mock("@/components/dashboard/project-level-board", () => ({ default: () => <p>Folder project board</p> }))

const task = (id: string, workspaceId: string, assigneeId: string | null = null, kind: TaskKind = "MEDIA") =>
  ({ id, title: id, workspaceId, assigneeId, kind, payrollPeriodId: null, clientId: null, status: "Đang đợi giao", type: "Short form", createdAt: "2026-10-16T00:00:00Z" } as TaskListItemResponse)
const context = (id: string, role: WorkspaceRole, folder: Partial<GlobalFolderContext["folder"]> = {}): GlobalFolderContext => ({
  folder: {
    id, name: id === "oct" ? "October/2026" : "September/2026", myRole: role,
    description: null, profileId: "team", marketplaceOpen: false, status: "ACTIVE",
    cycleMonth: id === "oct" ? 10 : 9, cycleYear: 2026, createdAt: "2026-10-16T00:00:00Z", ...folder,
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
  ({ contexts, tasks, media: {}, unread: {}, failedFolders: [], refreshFailed: false, loading: false, error: null, reload: mocks.reload, ...extra })
const finishedData = (extra: Record<string, unknown> = {}) => ({ count: null, tasks: [], media: {}, unread: {}, listedCount: 0, hasMore: false,
  loading: false, loadingMore: false, matchCount: null, failed: false, loadMore: mocks.loadMore, reload: mocks.reloadFinished, ...extra })
/** A board whose brands (root clients) are given; `sample` marks the ready-made example. */
const withBrands = (board: GlobalFolderContext, ...brands: { sample?: boolean }[]): GlobalFolderContext =>
  ({ ...board, clients: brands.map((brand, index) => ({ id: index + 1, name: `Brand ${index + 1}`, ...brand })) as GlobalFolderContext["clients"] })
/** Grants one gated view on a board. */
const withView = (board: GlobalFolderContext, key: "VIEW_CALENDAR" | "VIEW_ANALYTICS" | "VIEW_WORKLOAD", mode: "OFF" | "OWN" | "WORKSPACE"): GlobalFolderContext =>
  ({ ...board, access: { ...board.access, permissions: { ...board.access.permissions, [key]: { mode, clientIds: [], source: "ROLE_DEFAULT" } } } })
/** Opens "More views" (or the menu's button while one of its views shows) and picks a view. */
async function chooseMoreView(name: string) {
  const group = screen.getByRole("group", { name: "View" })
  fireEvent.click(within(group).getAllByRole("button").at(-1)!)
  fireEvent.click(await screen.findByRole("menuitemradio", { name }))
}
/** A marketplace page as the API sends it (`Page<TaskListItemResponse>`). */
const marketplacePage = (count: number) => Promise.resolve({ data: { content: [], totalElements: count, totalPages: 1, number: 0, size: 24, first: true, last: true, empty: count === 0 } })
/** What the probe popover's "Apply filters" would hand the page. */
const apply = (changes: Partial<TaskFilters>) => act(() => mocks.filter!.onApply({ ...EMPTY_TASK_FILTERS, ...changes }))
const rows = () => within(screen.getByLabelText("Task table")).queryAllByRole("button").map(row => row.textContent)

beforeEach(() => {
  mocks.profileRole = "OWNER"
  mocks.user = { id: "me" }
  mocks.userLoading = false
  mocks.filter = null
  mocks.activeId = "sep"
  mocks.marketplace.mockReset()
  mocks.marketplace.mockImplementation(() => marketplacePage(0))
  mocks.onboarding = { brand: false }
  mocks.onboardingFor.mockReset()
  mocks.dataFor.mockReset()
  mocks.finishedFor.mockReset()
  mocks.reload.mockReset()
  mocks.reloadFinished.mockReset()
  mocks.loadMore.mockReset()
  mocks.finished = finishedData()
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
  // is handing it its own catalogue — the source folder first, then the agency-wide list columns — and, CO-41, its own
  // defaults: D10 plus the source Folder column, which only Global View starts with.
  const catalogue: ListColumn[] = ["sourceFolder", ...GLOBAL_LIST_COLUMNS]
  const { result } = renderHook(() => useTaskListColumns("team:team", catalogue, GLOBAL_VIEW_DEFAULT_COLUMNS))
  expect(result.current.columns.length).toBeGreaterThan(0)
  const shown = () => screen.getByLabelText("Task table").querySelector("p")?.textContent?.split(",") ?? []
  expect(shown().join(",")).toBe(result.current.columns.join(","))
  expect(shown().slice(0, 4)).toEqual(["status", "due", "sourceFolder", "project"])
  // The catalogue really starts with the source folder, and its switch reaches the table whatever the default is.
  const hadSource = shown().includes("sourceFolder")
  expect(hadSource).toBe(true)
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
  await chooseMoreView("Workload")
  expect(await screen.findAllByText("Folder workload")).toHaveLength(2)
  expect(screen.queryByText("Folder project board")).not.toBeInTheDocument()
})

describe("filters the server would apply on a board page (S3)", () => {
  it("keeps only the chosen editor's rows and the shown count follows", () => {
    render(<WorkspaceGlobalView />)
    expect(rows()).toHaveLength(3)
    apply({ assignees: new Set(["ed"]) })
    expect(rows()).toEqual(["September cut · September/2026"])
    expect(screen.getByText("Hustly Team · 2 folders · 3 open tasks · 1 shown")).toBeInTheDocument()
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
    expect(screen.queryByText(/\d+ (boards?|folders?)\b/)).not.toBeInTheDocument()
  })

  it("gives a viewer who manages any board the agency-wide header, with plurals", () => {
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("heading", { level: 1, name: "All tasks" })).toHaveClass("text-2xl", "font-heading")
    expect(screen.getByText("Hustly Team · 2 folders · 3 open tasks")).toBeInTheDocument()
    expect(screen.queryByText(/assigned to you/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Global View · All folders/)).not.toBeInTheDocument()
  })

  it("uses the singular for one board and one task", () => {
    mocks.data = data([context("oct", "ADMIN")], [task("October cut", "oct", "ed")])
    render(<WorkspaceGlobalView />)
    expect(screen.getByText("Hustly Team · 1 folder · 1 open task")).toBeInTheDocument()
  })

  it("counts each board's brands and open tasks with plurals in the Folders view", async () => {
    render(<WorkspaceGlobalView />)
    await chooseMoreView("Folders")
    expect(screen.getByText("0 brands · 2 open tasks")).toBeInTheDocument()
    expect(screen.getByText("0 brands · 1 open task")).toBeInTheDocument()
  })

  it("shows no number while loading, and no role-specific title before access is known", () => {
    mocks.data = data([], [], { loading: true })
    const { container } = render(<WorkspaceGlobalView />)
    expect(screen.getByRole("status")).toHaveTextContent("Loading…")
    expect(screen.queryByText(/\d+ (boards?|(open )?tasks?|folders?)|assigned to you/)).not.toBeInTheDocument()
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

describe("finished tasks", () => {
  const toggle = () => screen.getByRole("button", { name: /^Show finished/ })

  it("reads open tasks and offers a pressed toggle with the count", () => {
    mocks.finished = finishedData({ count: 1234 })
    render(<WorkspaceGlobalView />)
    expect(mocks.dataFor).toHaveBeenLastCalledWith("team", { includeFinished: false })
    expect(mocks.finishedFor).toHaveBeenLastCalledWith("team", { enabled: false, search: "" })
    expect(toggle()).toHaveAccessibleName("Show finished (1,234)")
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
    fireEvent.click(toggle())
    expect(toggle()).toHaveAttribute("aria-pressed", "true")
    expect(mocks.finishedFor).toHaveBeenLastCalledWith("team", { enabled: true, search: "" })
    fireEvent.click(toggle())
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
  })

  it("shows the toggle without a number until the count is known", () => {
    render(<WorkspaceGlobalView />)
    expect(toggle()).toHaveAccessibleName("Show finished")
  })

  it("says finished work exists when nothing is open, so an empty list doesn't read as lost tasks", () => {
    mocks.data = data([context("oct", "MEMBER")], [])
    mocks.finished = finishedData({ count: 12 })
    render(<WorkspaceGlobalView />)
    expect(screen.getByText("No open tasks.")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Show 12 finished" }))

    expect(toggle()).toHaveAttribute("aria-pressed", "true")
    expect(screen.queryByText("No open tasks.")).not.toBeInTheDocument()
  })

  it("stays quiet with open tasks on screen, or with nothing finished either", () => {
    mocks.finished = finishedData({ count: 12 })
    const { unmount } = render(<WorkspaceGlobalView />)
    expect(screen.queryByText("No open tasks.")).not.toBeInTheDocument()
    unmount()

    mocks.data = data([context("oct", "MEMBER")], [])
    mocks.finished = finishedData({ count: 0 })
    render(<WorkspaceGlobalView />)
    expect(screen.queryByText("No open tasks.")).not.toBeInTheDocument()
  })

  it("has no toggle in Project Level View, which reads every task itself", () => {
    render(<WorkspaceGlobalView projectLevel />)
    expect(screen.queryByRole("button", { name: /^Show finished/ })).not.toBeInTheDocument()
    expect(mocks.dataFor).toHaveBeenLastCalledWith("team", { includeFinished: true })
    expect(mocks.finishedFor).toHaveBeenLastCalledWith(null, { enabled: false, search: "" })
  })

  it("has no toggle in a view it would not change", async () => {
    render(<WorkspaceGlobalView />)
    await chooseMoreView("Folders")
    expect(screen.queryByRole("button", { name: /^Show finished/ })).not.toBeInTheDocument()
  })

  it("merges finished rows with no duplicate id and none from a folder with no context", () => {
    mocks.data = data([context("oct", "OWNER")], [task("Open cut", "oct"), task("Reopened", "oct")])
    mocks.finished = finishedData({ tasks: [{ ...task("Reopened", "oct"), status: "Hoàn tất" }, task("Done cut", "oct"), task("Hidden", "sep")] })
    render(<WorkspaceGlobalView />)
    expect(rows()).toEqual(["Open cut · October/2026", "Reopened · October/2026", "Done cut · October/2026"])
  })

  it("counts open tasks only in the headings, whatever else is on screen", () => {
    mocks.data = data([context("oct", "MEMBER")], [task("Mine", "oct", "me")])
    mocks.finished = finishedData({ tasks: [task("Done", "oct", "me")] })
    const { unmount } = render(<WorkspaceGlobalView />)
    expect(rows()).toHaveLength(2)
    expect(screen.getByText("1 assigned to you")).toBeInTheDocument()
    unmount()
    mocks.data = data([context("oct", "OWNER")], [task("Open cut", "oct"), { ...task("Done cut", "oct"), status: "Hoàn tất" }])
    mocks.finished = finishedData()
    render(<WorkspaceGlobalView projectLevel />)
    expect(screen.getByText("Hustly Team · 1 folder · 1 open task")).toBeInTheDocument()
  })

  it("says how many are loaded and loads more while there are more", () => {
    mocks.finished = finishedData({ count: 1250, listedCount: 100, hasMore: true })
    render(<WorkspaceGlobalView />)
    expect(screen.queryByText(/finished tasks$/)).not.toBeInTheDocument()
    fireEvent.click(toggle())
    expect(screen.getByText("Showing 100 of 1,250 finished tasks")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Load more" }))
    expect(mocks.loadMore).toHaveBeenCalledTimes(1)
  })

  it("offers no more once all are loaded, and no second click while a page loads", () => {
    mocks.finished = finishedData({ count: 2, listedCount: 2 })
    const { rerender } = render(<WorkspaceGlobalView />)
    fireEvent.click(toggle())
    expect(screen.getByText("Showing 2 of 2 finished tasks")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
    mocks.finished = finishedData({ count: 300, listedCount: 100, hasMore: true, loadingMore: true })
    rerender(<WorkspaceGlobalView />)
    expect(screen.getByRole("button", { name: "Loading…" })).toBeDisabled()
  })

  it("finds finished rows through the search text with the toggle off, and says when it shows only the first", () => {
    mocks.finished = finishedData({ tasks: [task("Old reel", "oct")], matchCount: 340 })
    render(<WorkspaceGlobalView />)
    act(() => mocks.search!("reel"))
    expect(mocks.finishedFor).toHaveBeenLastCalledWith("team", { enabled: false, search: "reel" })
    expect(rows()).toEqual(["Old reel · October/2026"])
    expect(screen.getByText("Showing the first 100 of 340 finished matches.")).toBeInTheDocument()
  })

  it("leaves \"Load more\" to the toggle's pages while searching", () => {
    mocks.finished = finishedData({ count: 300, listedCount: 100, hasMore: true, matchCount: 3 })
    render(<WorkspaceGlobalView />)
    fireEvent.click(toggle())
    act(() => mocks.search!("reel"))
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
    expect(screen.queryByText(/finished (tasks|matches)/)).not.toBeInTheDocument()
  })

  it("says when finished tasks could not be read, and can try again", () => {
    mocks.finished = finishedData({ failed: true })
    render(<WorkspaceGlobalView />)
    expect(rows()).toHaveLength(3)
    expect(screen.getByText("Could not load finished tasks.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(mocks.reloadFinished).toHaveBeenCalledTimes(1)
  })
})

describe("a read that failed", () => {
  it("names the folders that failed above the rows that loaded, and tries again", () => {
    mocks.data = data([context("oct", "OWNER")], [task("October cut", "oct")], { failedFolders: [context("sep", "MEMBER").folder] })
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load all folders: September/2026.")
    expect(rows()).toEqual(["October cut · October/2026"])
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(mocks.reload).toHaveBeenCalledTimes(1)
    expect(mocks.reloadFinished).toHaveBeenCalledTimes(1)
  })

  it("says a refresh failed without taking the rows away", () => {
    mocks.data = data([context("oct", "OWNER")], [task("October cut", "oct")], { refreshFailed: true })
    render(<WorkspaceGlobalView />)
    expect(screen.getByText("Couldn't refresh. Showing the last loaded tasks.")).toBeInTheDocument()
    expect(rows()).toEqual(["October cut · October/2026"])
  })

  it("adds neither notice to a page that shows the error itself", () => {
    mocks.data = data([], [], { error: "Could not load your tasks. Please try again.", failedFolders: [context("sep", "MEMBER").folder], refreshFailed: true })
    render(<WorkspaceGlobalView />)
    expect(screen.getByText("Could not load your tasks. Please try again.")).toBeInTheDocument()
    expect(screen.queryByText(/Could not load all folders/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Couldn't refresh/)).not.toBeInTheDocument()
  })
})

describe("no board yet", () => {
  it("points an agency Owner or Supervisor at the + in the sidebar", () => {
    mocks.data = data([], [])
    render(<WorkspaceGlobalView />)
    // Only the viewer's own boards are listed, so an empty list never claims the agency has none.
    expect(screen.getByRole("heading", { level: 2, name: "You're not in a folder yet." })).toBeInTheDocument()
    expect(screen.queryByText(/No (boards|folders)/)).not.toBeInTheDocument()
    expect(screen.getByText("Use the + in the sidebar to add one.")).toBeInTheDocument()
    expect(screen.queryByText(/Ask your agency's Owner/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+ (boards?|(open )?tasks?|folders?)|assigned to you/)).not.toBeInTheDocument()
  })

  it("adds no '0 shown' beside the empty state when a filter is left on", () => {
    mocks.data = data([], [])
    render(<WorkspaceGlobalView />)
    apply({ kinds: new Set<TaskKind>(["DOCUMENT"]) })
    expect(screen.getByRole("heading", { level: 2, name: "You're not in a folder yet." })).toBeInTheDocument()
    expect(screen.queryByText(/shown/)).not.toBeInTheDocument()
  })

  it("tells everyone else their tasks will come here, without the + hint", () => {
    mocks.profileRole = "USER"
    mocks.data = data([], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("heading", { level: 2, name: "No tasks for you yet." })).toBeInTheDocument()
    expect(screen.getByText(/^You've joined .+\. Tasks assigned to you will appear here\.$/)).toBeInTheDocument()
    expect(screen.queryByText(/Use the \+/)).not.toBeInTheDocument()
  })
})

describe("views: List and Board labelled, the rest under More views (WP2.E)", () => {
  it("shows List and Board as labelled toggles and keeps Folders and the permitted views in the menu", async () => {
    render(<WorkspaceGlobalView />)
    const group = screen.getByRole("group", { name: "View" })
    expect(within(group).getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true")
    expect(within(group).getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "false")
    // Workload is open on a board (OWN); Calendar and Analytics are off on every board, so they're not offered.
    fireEvent.click(within(group).getByRole("button", { name: "More views" }))
    const items = await screen.findAllByRole("menuitemradio")
    expect(items.map(item => item.textContent)).toEqual(["Folders", "Workload"])
  })

  it("offers a gated view once any board opens it (canSeeView), and none that every board keeps off", async () => {
    mocks.data = data([withView(context("oct", "OWNER"), "VIEW_CALENDAR", "WORKSPACE"), withView(context("sep", "MEMBER"), "VIEW_WORKLOAD", "OFF")], [])
    render(<WorkspaceGlobalView />)
    fireEvent.click(screen.getByRole("button", { name: "More views" }))
    const items = await screen.findAllByRole("menuitemradio")
    expect(items.map(item => item.textContent)).toEqual(["Folders", "Workload", "Calendar"])
  })

  it("names the view it shows on the menu's button, takes List's pressed state, and returns with List", async () => {
    render(<WorkspaceGlobalView />)
    await chooseMoreView("Workload")
    const group = screen.getByRole("group", { name: "View" })
    expect(await screen.findAllByText("Folder workload")).toHaveLength(2)
    expect(within(group).getByRole("button", { name: "Workload" })).toHaveClass("bg-primary/10", "text-primary-ink", "font-semibold")
    // Neither toggle is pressed now, so the menu's button is the one that says "current" to a screen reader.
    expect(within(group).getByRole("button", { name: "Workload" })).toHaveAttribute("aria-current", "true")
    expect(within(group).queryByRole("button", { name: "More views" })).not.toBeInTheDocument()
    expect(within(group).getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "false")
    fireEvent.click(within(group).getByRole("button", { name: "List" }))
    expect(screen.getByLabelText("Task table")).toBeInTheDocument()
    expect(within(group).getByRole("button", { name: "More views" })).not.toHaveAttribute("aria-current")
  })

  it("shows the kanban for Board", () => {
    render(<WorkspaceGlobalView />)
    fireEvent.click(screen.getByRole("button", { name: "Board" }))
    expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.queryByLabelText("Task table")).not.toBeInTheDocument()
  })

  it("marks the selected view without a lime fill (NavLink look plus weight and an inset ring)", () => {
    render(<WorkspaceGlobalView />)
    const list = screen.getByRole("button", { name: "List" })
    expect(list).toHaveClass("bg-primary/10", "text-primary-ink", "font-semibold", "ring-1", "ring-inset", "ring-primary-ink")
    expect(list).not.toHaveClass("bg-primary")
    expect(screen.getByRole("button", { name: "Board" })).not.toHaveClass("bg-primary/10")
  })
})

describe("Getting started on Global View (WP2.E, PLAN-REVIEW #19)", () => {
  const realBrand = {}
  const sampleBrand = { sample: true }

  it("is mounted for an agency Owner on the active board when they manage it", () => {
    mocks.activeId = "sep"
    mocks.data = data([withBrands(context("oct", "OWNER"), realBrand), withBrands(context("sep", "ADMIN"), realBrand)], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("region", { name: "Getting started" })).toHaveTextContent("Guide on sep")
  })

  it("falls back to the most recently created board they manage when the active one isn't theirs to manage", () => {
    mocks.activeId = "sep"
    mocks.data = data([
      withBrands(context("oct", "OWNER", { createdAt: "2026-10-01T00:00:00" }), realBrand),
      withBrands(context("sep", "MEMBER", { createdAt: "2026-10-20T00:00:00" }), realBrand),
      withBrands(context("aug", "ADMIN", { name: "August/2026", createdAt: "2026-08-01T00:00:00" }), realBrand),
    ], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("region", { name: "Getting started" })).toHaveTextContent("Guide on oct")
  })

  it("is mounted for an agency Supervisor (team ADMIN) who manages a board", () => {
    mocks.profileRole = "ADMIN"
    mocks.data = data([withBrands(context("oct", "ADMIN"), realBrand)], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("region", { name: "Getting started" })).toHaveTextContent("Guide on oct")
  })

  it("is never shown to an editor (team USER), even one who manages a board", () => {
    mocks.profileRole = "USER"
    mocks.data = data([withBrands(context("oct", "ADMIN"), realBrand), withBrands(context("sep", "MEMBER"), realBrand)], [])
    render(<WorkspaceGlobalView />)
    expect(screen.queryByRole("region", { name: "Getting started" })).not.toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Create your first brand" })).not.toBeInTheDocument()
  })

  it("is not shown to an agency Owner who manages no board", () => {
    mocks.data = data([withBrands(context("oct", "MEMBER"), realBrand)], [])
    render(<WorkspaceGlobalView />)
    expect(screen.queryByRole("region", { name: "Getting started" })).not.toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Create your first brand" })).not.toBeInTheDocument()
  })

  it("shows nothing while the boards load or after they failed", () => {
    mocks.data = data([], [], { loading: true })
    const { unmount } = render(<WorkspaceGlobalView />)
    expect(screen.queryByRole("region", { name: "Getting started" })).not.toBeInTheDocument()
    unmount()
    mocks.data = data([withBrands(context("oct", "OWNER"), realBrand)], [], { error: "Could not load all folders." })
    render(<WorkspaceGlobalView />)
    expect(screen.queryByRole("region", { name: "Getting started" })).not.toBeInTheDocument()
  })

  it("starts with 'Create your first brand' while the board has no brand but the sample, as the board page does", () => {
    mocks.data = data([withBrands(context("oct", "OWNER"), sampleBrand)], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("region", { name: "Create your first brand" })).toHaveTextContent("First brand on oct")
    expect(screen.queryByRole("region", { name: "Getting started" })).not.toBeInTheDocument()
  })

  it("keeps one lime button: New Task is outline while the first-brand card holds Continue, lime otherwise", () => {
    mocks.data = data([withBrands(context("oct", "OWNER"))], [])
    const { unmount } = render(<WorkspaceGlobalView />)
    expect(screen.getByRole("button", { name: "New Task" })).not.toHaveClass("bg-primary")
    unmount()
    mocks.data = data([withBrands(context("oct", "OWNER"), realBrand)], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("button", { name: "New Task" })).toHaveClass("bg-primary")
  })
})

describe("'Create your first brand' only before the agency's first brand (review fix)", () => {
  it("gives an agency past its first brand Getting started on a new board without brands, and keeps New Task lime", () => {
    mocks.onboarding = { brand: true }
    mocks.data = data([withBrands(context("oct", "OWNER"))], [])
    render(<WorkspaceGlobalView />)
    expect(screen.getByRole("region", { name: "Getting started" })).toHaveTextContent("Guide on oct")
    expect(screen.queryByRole("region", { name: "Create your first brand" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "New Task" })).toHaveClass("bg-primary")
  })

  it("waits for the agency's onboarding answer before choosing 'Create your first brand'", () => {
    mocks.onboarding = null
    mocks.data = data([withBrands(context("oct", "OWNER"), { sample: true })], [])
    render(<WorkspaceGlobalView />)
    expect(screen.queryByRole("region", { name: "Create your first brand" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "New Task" })).toHaveClass("bg-primary")
  })

  it("asks for the onboarding answer only for a viewer who gets the guide", () => {
    mocks.data = data([withBrands(context("oct", "OWNER"), {})], [])
    const { unmount } = render(<WorkspaceGlobalView />)
    expect(mocks.onboardingFor).toHaveBeenCalledWith("team")
    unmount()
    mocks.onboardingFor.mockReset()
    mocks.profileRole = "USER"
    render(<WorkspaceGlobalView />)
    expect(mocks.onboardingFor).toHaveBeenCalled()
    expect(mocks.onboardingFor).not.toHaveBeenCalledWith("team")
  })
})

describe("the claimable line (WP2.E, AUDIT 2.10)", () => {
  it("names the count and the board, links to the board, and reads the board page's marketplace call", async () => {
    mocks.profileRole = "USER"
    mocks.data = data([context("oct", "MEMBER"), context("sep", "MEMBER", { marketplaceOpen: true })], [])
    mocks.marketplace.mockImplementation(() => marketplacePage(3))
    render(<WorkspaceGlobalView />)
    const line = await screen.findByRole("link", { name: "3 tasks open to claim in September/2026" })
    expect(line).toHaveAttribute("href", "/dashboard/folders/sep")
    // Its focus ring is the full-strength ring (6.25:1 on paper); the 50 % halo alone is 2.22:1 (DESIGN-SYSTEM.md).
    expect(line).toHaveClass("focus-visible:ring-ring")
    expect(line).not.toHaveClass("focus-visible:ring-ring/50")
    // Only the board whose marketplace is open, with the pool's own page size (tasks-view.tsx MarketplacePool).
    expect(mocks.marketplace).toHaveBeenCalledTimes(1)
    expect(mocks.marketplace).toHaveBeenCalledWith("sep", { size: 24 })
  })

  it("uses the singular for one task", async () => {
    mocks.data = data([context("sep", "MEMBER", { marketplaceOpen: true })], [])
    mocks.marketplace.mockImplementation(() => marketplacePage(1))
    render(<WorkspaceGlobalView />)
    expect(await screen.findByRole("link", { name: "1 task open to claim in September/2026" })).toBeInTheDocument()
  })

  it("shows no line when nothing is open to claim", async () => {
    mocks.data = data([context("sep", "MEMBER", { marketplaceOpen: true })], [])
    render(<WorkspaceGlobalView />)
    await waitFor(() => expect(mocks.marketplace).toHaveBeenCalled())
    expect(screen.queryByText(/open to claim/)).not.toBeInTheDocument()
  })

  it("shows no line when the read fails (unknown shows nothing)", async () => {
    mocks.data = data([context("sep", "MEMBER", { marketplaceOpen: true })], [])
    mocks.marketplace.mockImplementation(() => Promise.reject(new Error("offline")))
    render(<WorkspaceGlobalView />)
    await waitFor(() => expect(mocks.marketplace).toHaveBeenCalled())
    expect(screen.queryByText(/open to claim/)).not.toBeInTheDocument()
  })

  it("asks nothing of a board the viewer manages or whose marketplace is closed (the board page shows them no pool)", async () => {
    mocks.data = data([context("oct", "OWNER", { marketplaceOpen: true }), context("sep", "MEMBER", { marketplaceOpen: false })], [])
    render(<WorkspaceGlobalView />)
    await screen.findByLabelText("Task table")
    expect(mocks.marketplace).not.toHaveBeenCalled()
    expect(screen.queryByText(/open to claim/)).not.toBeInTheDocument()
  })

  it("gives a mixed-role viewer the line for the board where they're an editor only", async () => {
    mocks.data = data([context("oct", "OWNER", { marketplaceOpen: true }), context("sep", "MEMBER", { marketplaceOpen: true })], [])
    mocks.marketplace.mockImplementation(() => marketplacePage(2))
    render(<WorkspaceGlobalView />)
    expect(await screen.findByRole("link", { name: "2 tasks open to claim in September/2026" })).toBeInTheDocument()
    expect(screen.queryByText(/open to claim in October/)).not.toBeInTheDocument()
    expect(mocks.marketplace).toHaveBeenCalledWith("sep", { size: 24 })
    expect(mocks.marketplace).not.toHaveBeenCalledWith("oct", expect.anything())
  })
})
