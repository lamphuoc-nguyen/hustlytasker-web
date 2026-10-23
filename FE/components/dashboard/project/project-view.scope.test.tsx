import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactElement } from "react"

import {
  bulkSetTaskFolder,
  createTask,
  createTaskBatch,
  getFolderDiscussionUnread,
  getProjectDiscussionUnread,
  getProjectProgress,
  getTask,
  getTaskColumns,
  getUserPreferences,
} from "@/lib/api"
import type {
  AccessMode,
  AccessPermission,
  ApiResponse,
  ClientResponse,
  MyAccessResponse,
  ProjectFolderResponse,
  WorkspaceRole,
} from "@/lib/api"
import type { FolderResources } from "@/lib/api/project-folder-resources"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { createTasksInScope } from "@/components/dashboard/create-task/new-task-menu"
import { leaveFolderHref, projectViewHref, requestedProjectView } from "@/components/dashboard/project/project-scope"
import type { ProjectTaskListProps } from "@/components/dashboard/project/project-task-list"
import { SAMPLE_PROJECT_HELP } from "@/components/dashboard/project/sample-project-banner"
import ProjectPage from "@/app/(dashboard)/dashboard/projects/[clientId]/page"

// Video review R1 (V08) — a subfolder is the page's task SCOPE, whatever the view: List / Kanban / Folders keep it, a
// reload or Back reopens it, only "Back to project" leaves it, and a task created there is filed by the create itself.

// The route tests only read the props the route hands the page; the WP2.D tests further down render the real page
// through `vi.importActual`.
vi.mock("@/components/dashboard/project/project-view", () => ({ default: () => null }))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    createTask: vi.fn(),
    createTaskBatch: vi.fn(),
    getTask: vi.fn(),
    bulkSetTaskFolder: vi.fn(),
    setTaskTags: vi.fn(),
    getTaskColumns: vi.fn(),
    getProjectProgress: vi.fn(),
    getUserPreferences: vi.fn(),
    getProjectDiscussionUnread: vi.fn(),
    getFolderDiscussionUnread: vi.fn(),
    getTaskMediaSummary: vi.fn(),
  }
})

// ---- WP2.D harness: the real ProjectView, its data hooks and heavy children replaced by probes ----
const page = vi.hoisted(() => ({
  workspaceRole: "OWNER" as string,
  profileRole: "OWNER" as string,
  access: null as unknown,
  tree: null as unknown,
  resources: null as unknown,
  loadTasks: vi.fn(),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard/projects/427",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "team", name: "Velox Agency", role: page.profileRole },
    workspaceId: "sep",
    workspaceRole: page.workspaceRole,
    access: page.access,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-client-tree", async (original) => ({
  ...(await original<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => page.tree,
}))
vi.mock("@/lib/hooks/use-workspace-members", async (original) => ({
  ...(await original<typeof import("@/lib/hooks/use-workspace-members")>()),
  useWorkspaceMembers: () => ({ members: [] }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "me" }, loading: false }) }))
vi.mock("@/lib/hooks/use-last-project", () => ({ useLastProject: () => ({ remember: vi.fn() }) }))
vi.mock("@/lib/hooks/use-project-resources", () => ({ useProjectResources: () => page.resources }))
vi.mock("@/lib/hooks/use-scoped-task-list", () => ({
  useScopedTaskList: () => ({ tasks: [], loading: false, error: null, reload: page.loadTasks, removeTask: vi.fn() }),
}))
vi.mock("@/lib/hooks/use-comment-unread-counts", () => ({
  useCommentUnreadCounts: () => ({ counts: {}, clearTask: vi.fn() }),
}))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ TASK_PARAM: "task", useOpenTask: () => vi.fn() }))
vi.mock("@/components/dashboard/chat/chat-dock", () => ({ useTaskChat: () => vi.fn() }))
vi.mock("@/components/dashboard/project/use-task-status-move", () => ({
  useTaskStatusMove: () => ({ actor: {}, setStatus: vi.fn(), start: vi.fn(), submit: vi.fn(), dialog: null }),
}))
// The page's one lime button: New Task is a default (lime) Button, shown to board managers.
vi.mock("@/components/dashboard/create-task/new-task-menu", async (original) => ({
  ...(await original<typeof import("@/components/dashboard/create-task/new-task-menu")>()),
  NewTaskMenu: () => (
    <button type="button" className="bg-primary text-primary-foreground">
      New Task
    </button>
  ),
}))
// The list is a probe: it prints the custom-column values the page hands it (CO-07).
vi.mock("@/components/dashboard/project/project-task-list", async (original) => ({
  ...(await original<typeof import("@/components/dashboard/project/project-task-list")>()),
  default: (props: ProjectTaskListProps) => (
    <div data-testid="task-list">
      <p>{`columns: can edit=${String(props.canEditColumns)}`}</p>
      {[...(props.customValues ?? new Map<string, Map<string, string>>())].map(([taskId, row]) => (
        <p key={taskId}>
          {taskId}: {[...row.values()].join(", ")}
        </p>
      ))}
    </div>
  ),
}))
vi.mock("@/components/dashboard/project/project-kanban", () => ({
  default: () => null,
  ALL_CARD_FIELDS: ["poster"],
  BOARD_DENSITIES: ["comfortable", "compact"],
  CARD_FIELD_LABELS: { poster: "Poster" },
}))
vi.mock("@/components/dashboard/project/task-filter-popover", async (original) => ({
  ...(await original<typeof import("@/components/dashboard/project/task-filter-popover")>()),
  default: () => null,
}))
vi.mock("@/components/dashboard/project/task-column-dialog", async (original) => ({
  ...(await original<typeof import("@/components/dashboard/project/task-column-dialog")>()),
  default: () => null,
}))
vi.mock("@/components/dashboard/project/project-pages", () => ({
  NewPageDialog: () => null,
  ProjectPageSheet: () => null,
  pageKindDescription: () => "A page.",
  pagePreview: () => null,
}))
vi.mock("@/components/dashboard/project/project-timeline-control", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project/project-progress", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project/project-files-dialog", () => ({ ProjectFilesDialog: () => null }))
vi.mock("@/components/dashboard/project/project-brief-sheet", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project/project-folders-view", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project/portal-preview-dialog", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project/project-links-sheet", () => ({ default: () => null }))
vi.mock("@/components/dashboard/client-contacts/client-contacts-sheet", () => ({ ClientContactsSheet: () => null }))
vi.mock("@/components/dashboard/project/project-bulk-bar", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project/raw-files-picker", () => ({ default: () => null, readRawLink: () => null }))
vi.mock("@/components/dashboard/projects-overview", () => ({ default: () => null }))
vi.mock("@/components/dashboard/client/share-client-link-dialog", () => ({ ShareClientLinkDialog: () => null }))
vi.mock("@/components/dashboard/project/share-project-dialog", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project/discussion-dock", () => ({ default: () => null }))
vi.mock("@/components/dashboard/create-task/create-from-files", () => ({ createTasksFromFiles: vi.fn() }))
vi.mock("@/components/dashboard/team-performance-view", () => ({ default: () => null }))
vi.mock("@/components/dashboard/calendar-view", () => ({ default: () => null }))
vi.mock("@/components/dashboard/reports/production-analytics-view", () => ({ default: () => null }))
vi.mock("@/components/dashboard/scoped-view-gate", () => ({ default: () => null }))

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const BASE = "https://velox.test/dashboard/projects/427"

describe("project address — the subfolder is kept across views (V08)", () => {
  it("switching List / Kanban / Folders keeps ?folder=", () => {
    const inFolder = `${BASE}?view=folders&folder=f-x`
    expect(projectViewHref(inFolder, "list")).toBe("/dashboard/projects/427?view=list&folder=f-x")
    expect(projectViewHref(`${BASE}?folder=f-x&view=list`, "kanban")).toBe("/dashboard/projects/427?folder=f-x&view=kanban")
    expect(projectViewHref(`${BASE}?folder=f-x&view=kanban`, "folders")).toBe(
      "/dashboard/projects/427?folder=f-x&view=folders"
    )
    // Other parameters stay too (an open task, the discussion dock).
    expect(projectViewHref(`${BASE}?folder=f-x&task=t-1`, "kanban")).toBe(
      "/dashboard/projects/427?folder=f-x&task=t-1&view=kanban"
    )
  })

  it("'Back to project' drops only the folder — the view stays", () => {
    expect(leaveFolderHref(`${BASE}?folder=f-x&view=kanban`)).toBe("/dashboard/projects/427?view=kanban")
    expect(leaveFolderHref(`${BASE}?view=folders&folder=f-x`)).toBe("/dashboard/projects/427?view=folders")
    expect(leaveFolderHref(`${BASE}?folder=f-x`)).toBe("/dashboard/projects/427")
  })

  it("reads all six page views from the address", () => {
    expect(requestedProjectView("list")).toBe("list")
    expect(requestedProjectView("kanban")).toBe("kanban")
    expect(requestedProjectView("folders")).toBe("folders")
    expect(requestedProjectView("calendar")).toBe("calendar")
    expect(requestedProjectView("workload")).toBe("workload")
    expect(requestedProjectView("analytics")).toBe("analytics")
    expect(requestedProjectView("unknown")).toBeUndefined()
    expect(requestedProjectView(null)).toBeUndefined()
  })
})

describe("project route — reload / Back reopen the same subfolder in the same view (V08)", () => {
  async function routeProps(query: Record<string, string>) {
    const element = (await ProjectPage({
      params: Promise.resolve({ clientId: "427" }),
      searchParams: Promise.resolve(query),
    })) as ReactElement<Record<string, unknown>>
    return element.props
  }

  it("a subfolder on the board stays a board in that subfolder", async () => {
    const props = await routeProps({ folder: "f-x", view: "kanban" })
    expect(props).toMatchObject({ clientId: 427, folderId: "f-x", folderView: false, initialView: "kanban" })
  })

  it("a folder alone no longer forces the Folders view", async () => {
    const props = await routeProps({ folder: "f-x" })
    expect(props).toMatchObject({ folderId: "f-x", folderView: false })
    expect(props.initialView).toBeUndefined()
  })

  it("the tree's folder link still opens the Folders view of that folder", async () => {
    const props = await routeProps({ view: "folders", folder: "f-x" })
    expect(props).toMatchObject({ folderId: "f-x", folderView: true })
  })

  it("the project itself has no folder", async () => {
    const props = await routeProps({ view: "list" })
    expect(props).toMatchObject({ folderId: null, folderView: false, initialView: "list" })
  })
})

describe("createTasksInScope — a task made in a subfolder is filed by the create itself (V08)", () => {
  beforeEach(() => {
    vi.mocked(createTask).mockReset()
    vi.mocked(createTaskBatch).mockReset()
    vi.mocked(getTask).mockReset()
    vi.mocked(bulkSetTaskFolder).mockReset()
  })

  it("one task: projectFolderId is in the create request, with no follow-up filing call", async () => {
    vi.mocked(createTask).mockResolvedValue(ok({ id: "t-1" }) as never)
    const result = await createTasksInScope("ws-1", { clientId: 427, folderId: "f-x" }, {
      kind: "MEDIA",
      titles: ["Untitled task"],
    })

    expect(result).toEqual({ ids: ["t-1"], warning: undefined })
    expect(createTask).toHaveBeenCalledWith("ws-1", expect.objectContaining({ clientId: 427, projectFolderId: "f-x" }))
    expect(getTask).not.toHaveBeenCalled()
    expect(bulkSetTaskFolder).not.toHaveBeenCalled()
  })

  it("several tasks: every batch row carries the folder", async () => {
    vi.mocked(createTaskBatch).mockResolvedValue(ok({ count: 2, taskIds: ["t-1", "t-2"], skipped: [] }))
    await createTasksInScope("ws-1", { clientId: 427, folderId: "f-x" }, { kind: "MEDIA", titles: ["A", "B"] })

    const rows = vi.mocked(createTaskBatch).mock.calls[0][1].rows
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => row.projectFolderId === "f-x")).toBe(true)
    expect(bulkSetTaskFolder).not.toHaveBeenCalled()
  })

  it("the project's top level sends no folder", async () => {
    vi.mocked(createTask).mockResolvedValue(ok({ id: "t-1" }) as never)
    await createTasksInScope("ws-1", { clientId: 427, folderId: null }, { kind: "MEDIA", titles: ["Top"] })
    expect(vi.mocked(createTask).mock.calls[0][1].projectFolderId).toBeUndefined()
  })

  it("a refused folder (another project's) is an error, not a task at the top level", async () => {
    const { ApiError } = await import("@/lib/api")
    vi.mocked(createTask).mockRejectedValue(new ApiError(400, "Task không thuộc project của thư mục này", 1366))
    const result = await createTasksInScope("ws-1", { clientId: 427, folderId: "f-other" }, {
      kind: "MEDIA",
      titles: ["Wrong folder"],
    })
    expect(result).toHaveProperty("error")
    expect(bulkSetTaskFolder).not.toHaveBeenCalled()
  })
})

// ---- WP2.D Project page: tasks first ----
// The mentor's "scattered" screen: the task list comes right after the project card, the resources are one compact row,
// and everything that sets the project up waits behind one closed "Setup (n)" — for the people who can act on it only.

type ProjectViewModule = typeof import("@/components/dashboard/project/project-view")
/** The real page (the route tests above use a stub of it). */
const realProjectView = () => vi.importActual<ProjectViewModule>("@/components/dashboard/project/project-view")

const ACCESS_KEYS: AccessPermission[] = [
  "VIEW_WORKLOAD",
  "VIEW_CALENDAR",
  "VIEW_ANALYTICS",
  "VIEW_MONEY",
  "EDIT_BRIEF",
  "EDIT_LINKS",
  "EDIT_CONTACTS",
]
type Grants = Partial<Record<AccessPermission, AccessMode>>
const ALL_PROJECT_EDITS: Grants = { EDIT_BRIEF: "WORKSPACE", EDIT_LINKS: "WORKSPACE", EDIT_CONTACTS: "WORKSPACE" }

function accessFor(role: WorkspaceRole, grants: Grants): MyAccessResponse {
  const permissions = Object.fromEntries(
    ACCESS_KEYS.map((key) => [key, { mode: grants[key] ?? "OFF", clientIds: [], source: "ROLE_DEFAULT" }])
  ) as unknown as MyAccessResponse["permissions"]
  const businessRole = role === "OWNER" ? "OWNER" : role === "ADMIN" ? "SUPERVISOR" : "EDITOR"
  return { role, businessRole, permissions, managedProjectIds: [], delegation: null }
}

/**
 * The viewer, from data only (D1): the board role and grants the API sends, and the agency role.
 * - owner: board OWNER, agency OWNER, every project edit (the Owner's defaults);
 * - supervisor: board ADMIN, agency USER (testsupervisor), no project edit;
 * - editor: board MEMBER, agency USER, the given grants (none by default).
 */
function viewAs(viewer: "owner" | "supervisor" | "editor", grants: Grants = {}) {
  const role: WorkspaceRole = viewer === "owner" ? "OWNER" : viewer === "supervisor" ? "ADMIN" : "MEMBER"
  page.workspaceRole = role
  page.profileRole = viewer === "owner" ? "OWNER" : "USER"
  page.access = accessFor(role, viewer === "owner" ? ALL_PROJECT_EDITS : grants)
}

function subFolder(id: string, name: string, mode: "PENDING" | "INDEPENDENT"): ProjectFolderResponse {
  return {
    id,
    clientId: 427,
    name,
    sortOrder: 0,
    taskCount: 0,
    resourceMode: mode,
    updatedAt: "2026-10-01T00:00:00Z",
    createdAt: "2026-09-01T00:00:00Z",
  }
}
const SEPTEMBER_FOLDERS = [subFolder("f-prod", "Production", "PENDING"), subFolder("f-rev", "Client revisions", "PENDING")]

/** Northstar Studio › September campaign, as the sidebar tree holds it (the seeded sample brand by default). */
function treeOf({ sample = true, folders = SEPTEMBER_FOLDERS }: { sample?: boolean; folders?: ProjectFolderResponse[] } = {}) {
  const raw = (fields: Partial<ClientResponse>) => ({ brandFolderId: null, subsidiaries: null, ...fields }) as ClientResponse
  const project: ClientNode = {
    id: 427,
    name: "September campaign",
    parentId: 42,
    brandFolderId: null,
    children: [],
    raw: raw({ id: 427, name: "September campaign", parentId: 42 }),
  }
  const brand: ClientNode = {
    id: 42,
    name: "Northstar Studio",
    parentId: null,
    brandFolderId: null,
    children: [project],
    raw: raw({ id: 42, name: "Northstar Studio", parentId: null, sample }),
  }
  return {
    roots: [brand],
    byId: new Map([
      [42, brand],
      [427, project],
    ]),
    brandFolders: [],
    loading: false,
    enabled: true,
    foldersByClient: new Map([[427, folders]]),
    foldersLoaded: true,
    reloadFolders: vi.fn(),
    setActiveFolderId: vi.fn(),
    applyUpdate: vi.fn(),
    reload: vi.fn(),
  }
}

/** The project's resources; `mode` is the open sub-folder's content (null at the project's top level). */
function resourcesFor(mode: FolderResources["mode"] | null) {
  const folder: FolderResources | null = mode
    ? {
        mode,
        projectFolderId: "f-prod",
        clientId: 427,
        brief: null,
        links: [],
        pages: [],
        contactsVisible: true,
        contacts: [],
        storageRootId: null,
        parentReadable: true,
        briefVisible: true,
        linksVisible: true,
        pagesVisible: true,
        filesVisible: true,
      }
    : null
  return {
    brief: null,
    links: [],
    pages: [],
    folder,
    loading: false,
    error: null,
    setBrief: vi.fn(),
    setLinks: vi.fn(),
    setPages: vi.fn(),
    reload: vi.fn(),
  }
}

async function renderProjectPage(folderId: string | null = null) {
  const { default: ProjectView } = await realProjectView()
  const view = render(<ProjectView clientId={427} folderId={folderId} />)
  await waitFor(() => expect(getTaskColumns).toHaveBeenCalled())
  return view
}

/** Lime-filled buttons on the page (`bg-primary` is the Button default variant's fill). */
const limeButtons = () =>
  [...document.querySelectorAll("button")].filter((button) => button.className.split(/\s+/).includes("bg-primary"))

describe("project page — tasks first (WP2.D)", () => {
  beforeEach(() => {
    vi.mocked(getTaskColumns).mockReset()
    vi.mocked(getTaskColumns).mockResolvedValue(ok({ columns: [], values: [] }))
    vi.mocked(getProjectProgress).mockResolvedValue(ok(null) as never)
    vi.mocked(getUserPreferences).mockResolvedValue(ok({}) as never)
    vi.mocked(getProjectDiscussionUnread).mockResolvedValue(ok({ count: 0 }) as never)
    vi.mocked(getFolderDiscussionUnread).mockResolvedValue(ok({ count: 0 }) as never)
    page.loadTasks.mockReset()
    page.tree = treeOf()
    page.resources = resourcesFor(null)
    viewAs("owner")
    try {
      localStorage.clear()
    } catch {
      // The resource row then opens on its default ("cards").
    }
  })

  it("Owner on 'September campaign': a 24 px title, then the task list; setup waits behind one closed Setup (3)", async () => {
    await renderProjectPage()

    expect(screen.getByRole("heading", { level: 1, name: "September campaign" })).toHaveClass("type-page")
    const project = screen.getByRole("region", { name: "Project" })
    const tasks = screen.getByRole("region", { name: "Tasks" })
    expect(within(tasks).getByRole("heading", { level: 2, name: "Tasks" })).toHaveClass("type-section")
    expect(within(tasks).getByTestId("task-list")).toBeInTheDocument()
    expect(project.compareDocumentPosition(tasks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // One disclosure — two folders waiting for setup and the sample — and it starts closed.
    const setup = screen.getAllByRole("button", { name: /^Setup/ })
    expect(setup).toHaveLength(1)
    expect(setup[0]).toHaveAccessibleName("Setup (3)")
    expect(setup[0]).toHaveAttribute("aria-expanded", "false")
    const panel = document.getElementById(setup[0].getAttribute("aria-controls")!)
    expect(panel).not.toBeNull()
    expect(panel).not.toBeVisible()
    // Nothing that sets the project up stands between the project card and the tasks.
    expect(screen.queryByRole("region", { name: "Setup" })).not.toBeInTheDocument()
    expect(screen.queryByText("Sub projects waiting for setup")).not.toBeInTheDocument()
    expect(screen.queryByText("This is a sample project")).not.toBeInTheDocument()
  })

  it("Owner: opening Setup shows the folders waiting for setup and the sample, as 16 px sections, with no extra lime", async () => {
    await renderProjectPage()
    fireEvent.click(screen.getByRole("button", { name: "Setup (3)" }))

    expect(screen.getByRole("button", { name: "Setup (3)" })).toHaveAttribute("aria-expanded", "true")
    const panel = screen.getByRole("region", { name: "Setup" })
    expect(within(panel).getByRole("heading", { name: "Sub projects waiting for setup" })).toHaveClass("type-section")
    expect(within(panel).getByRole("heading", { name: "This is a sample project" })).toHaveClass("type-section")
    expect(within(panel).getByLabelText("Client revisions")).toBeInTheDocument()
    expect(within(panel).getByRole("button", { name: "Remove sample" })).toBeInTheDocument()
    // The page keeps one lime fill: New Task. "Activate selected empty" is outline now.
    expect(limeButtons().map((button) => button.textContent)).toEqual(["New Task"])

    fireEvent.click(screen.getByRole("button", { name: "Setup (3)" }))
    expect(screen.queryByRole("region", { name: "Setup" })).not.toBeInTheDocument()
  })

  it("an Editor never sees setup panels or the disclosure; the sample is explained behind the title's one (?)", async () => {
    viewAs("editor")
    const { container } = await renderProjectPage()

    expect(screen.queryByRole("button", { name: /^Setup/ })).not.toBeInTheDocument()
    expect(container.querySelector('[aria-label="Setup"]')).toBeNull()
    expect(screen.queryByText("Sub projects waiting for setup")).not.toBeInTheDocument()
    expect(screen.queryByText("This is a sample project")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Remove sample" })).not.toBeInTheDocument()
    // The Sample tag says what it is behind the (?) beside the title — not in a `title=` — without "move it to Trash".
    const tip = screen.getByRole("button", { name: "About the sample project" })
    expect(tip).toHaveAccessibleDescription(expect.stringContaining("A ready-made example."))
    expect(tip).toHaveAccessibleDescription(expect.stringContaining(SAMPLE_PROJECT_HELP[1]))
    expect(tip).not.toHaveAccessibleDescription(expect.stringContaining("Trash"))
    expect(screen.getByText("Sample")).not.toHaveAttribute("title")
    // The tasks are still the page's main container.
    expect(screen.getByRole("heading", { level: 2, name: "Tasks" })).toBeInTheDocument()
  })

  it("a Supervisor without the project edits gets an uncounted 'Setup': the sample explainer only — folder setup keeps its own gate (D1)", async () => {
    viewAs("supervisor")
    await renderProjectPage()
    // Nothing waits for this viewer (they can't remove the sample), so the disclosure carries no count.
    const setup = screen.getByRole("button", { name: /^Setup/ })
    expect(setup).toHaveAccessibleName("Setup")
    fireEvent.click(setup)

    const panel = screen.getByRole("region", { name: "Setup" })
    expect(within(panel).getByRole("heading", { name: "This is a sample project" })).toBeInTheDocument()
    expect(within(panel).queryByText("Sub projects waiting for setup")).not.toBeInTheDocument()
    // Removing the sample still needs the project edit (agency Owner/Admin and board manager), as before.
    expect(within(panel).queryByRole("button", { name: "Remove sample" })).not.toBeInTheDocument()
  })

  it("BUG-S3-010: custom columns are offered to a board manager who is also an agency Owner/Admin, not to a Supervisor the server refuses", async () => {
    viewAs("owner")
    const owner = await renderProjectPage()
    expect(screen.getByText("columns: can edit=true")).toBeInTheDocument()
    owner.unmount()

    viewAs("supervisor")
    await renderProjectPage()
    expect(screen.getByText("columns: can edit=false")).toBeInTheDocument()
  })

  it("in a pending sub-folder everyone reads where its content comes from; its setter finds 'Set up sub project content' in Setup", async () => {
    page.tree = treeOf({ sample: false })
    page.resources = resourcesFor("PENDING")
    await renderProjectPage("f-prod")

    expect(screen.getByRole("heading", { level: 1, name: "Production" })).toHaveClass("type-page")
    expect(screen.getByText("Shared from project")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Setup (1)" }))
    const panel = screen.getByRole("region", { name: "Setup" })
    expect(within(panel).getByText("Shared from project — this sub project has no own content yet.")).toBeInTheDocument()
    // Outline: the page's one lime button stays New Task.
    expect(within(panel).getByRole("button", { name: "Set up sub project content" })).not.toHaveClass("bg-primary")
    // The folders list belongs to the project's top level.
    expect(within(panel).queryByText("Sub projects waiting for setup")).not.toBeInTheDocument()
    expect(limeButtons().map((button) => button.textContent)).toEqual(["New Task"])
  })

  it("an Editor in the same pending sub-folder reads the state and gets no Setup", async () => {
    viewAs("editor")
    page.tree = treeOf({ sample: false })
    page.resources = resourcesFor("PENDING")
    await renderProjectPage("f-prod")

    expect(screen.getByText("Shared from project")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Setup/ })).not.toBeInTheDocument()
    expect(screen.queryByText("Shared from project — this sub project has no own content yet.")).not.toBeInTheDocument()
  })

  it("in an own-content sub-folder, an Editor holding a Brief edit grant gets 'Setup' (nothing waiting) with Copy from project", async () => {
    viewAs("editor", { EDIT_BRIEF: "WORKSPACE" })
    page.tree = treeOf({ sample: false, folders: [subFolder("f-prod", "Production", "INDEPENDENT")] })
    page.resources = resourcesFor("INDEPENDENT")
    await renderProjectPage("f-prod")

    expect(screen.getByText("Own content")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About this folder's content" })).toHaveAccessibleDescription(
      "Empty sections stay empty."
    )
    fireEvent.click(screen.getByRole("button", { name: "Setup" }))
    const panel = screen.getByRole("region", { name: "Setup" })
    expect(within(panel).getByText("This sub project has its own content.")).toBeInTheDocument()
    expect(within(panel).getByRole("button", { name: "Copy from project" })).not.toHaveClass("bg-primary")
  })

  it("the resources are one compact row: two groups with 12 px labels written across, cards of one small size", async () => {
    await renderProjectPage()
    const project = screen.getByRole("region", { name: "Project" })

    const production = within(project).getByRole("group", { name: "Production" })
    const management = within(project).getByRole("group", { name: "Management" })
    expect(within(production).getByRole("button", { name: "Brief" })).toBeInTheDocument()
    expect(within(production).getByRole("button", { name: "Raw files & Assets" })).toBeInTheDocument()
    expect(within(management).getByRole("button", { name: "Links" })).toBeInTheDocument()
    expect(within(management).getByRole("button", { name: "New page" })).toBeInTheDocument()
    const cards = project.querySelectorAll('[data-slot="resource-card"]')
    expect(cards.length).toBeGreaterThan(0)
    for (const card of cards) expect(card).toHaveClass("h-15")
    // No label turned on its side, and nothing under the 12 px floor in the project card.
    expect(project.querySelector('[class*="writing-mode"]')).toBeNull()
    expect(project.querySelector('[class*="text-[9px]"], [class*="text-[10px]"]')).toBeNull()
  })

  it("Setup starts closed again when the address moves to a sub-folder, with that folder's own items", async () => {
    const { default: ProjectView } = await realProjectView()
    const { rerender } = render(<ProjectView clientId={427} folderId={null} />)
    await waitFor(() => expect(getTaskColumns).toHaveBeenCalled())
    fireEvent.click(screen.getByRole("button", { name: "Setup (3)" }))
    expect(screen.getByRole("region", { name: "Setup" })).toBeInTheDocument()

    page.resources = resourcesFor("PENDING")
    rerender(<ProjectView clientId={427} folderId="f-prod" />)

    // This pending folder and the sample; the top-level folders list isn't an item here.
    const setup = screen.getByRole("button", { name: "Setup (2)" })
    expect(setup).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("region", { name: "Setup" })).not.toBeInTheDocument()
  })

  it("in a sub-folder, 'Back to project' is the one way out, even before the folder list arrives", async () => {
    page.tree = { ...treeOf({ sample: false, folders: [] }), foldersLoaded: false }
    page.resources = resourcesFor("INDEPENDENT")
    await renderProjectPage("f-prod")

    expect(screen.getByRole("button", { name: "Back to project" })).toBeInTheDocument()
    // The old second link to the same place ("Open project") is gone.
    expect(screen.queryByRole("button", { name: "Open project" })).not.toBeInTheDocument()
  })

  it("CO-07: a tasks-changed event (a custom field saved in Details) re-reads the tasks and the custom-column values", async () => {
    vi.mocked(getTaskColumns)
      .mockResolvedValueOnce(ok({ columns: [], values: [] }))
      .mockResolvedValueOnce(ok({ columns: [], values: [{ taskId: "t-1", columnId: "c-1", value: "Approved" }] }))
    await renderProjectPage()
    expect(getTaskColumns).toHaveBeenCalledTimes(1)
    expect(screen.queryByText("t-1: Approved")).not.toBeInTheDocument()

    act(() => {
      window.dispatchEvent(new Event(TASKS_CHANGED_EVENT))
    })

    expect(page.loadTasks).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(getTaskColumns).toHaveBeenCalledTimes(2))
    expect(getTaskColumns).toHaveBeenLastCalledWith("sep", 427)
    // The visible custom column shows the saved value without a reload.
    expect(await screen.findByText("t-1: Approved")).toBeInTheDocument()
  })
})

describe("projectSetupItems — each Setup item keeps the gate its panel had (D1)", () => {
  const folders = [subFolder("a", "A", "PENDING"), subFolder("b", "B", "INDEPENDENT"), subFolder("c", "C", "PENDING")]
  const nobody = {
    folders,
    inFolder: false,
    openFolder: null,
    folderMode: null,
    isSample: false,
    canSetUpFolder: false,
    canCopyIntoFolder: false,
    isWorkspaceAdmin: false,
    canRemoveSample: false,
  } as const

  it("a viewer with no grant (an Editor's defaults) gets nothing: no count, no disclosure", async () => {
    const { projectSetupItems } = await realProjectView()
    expect(projectSetupItems({ ...nobody, isSample: true })).toMatchObject({
      pendingFolders: [],
      thisFolder: null,
      copyIntoFolder: null,
      sample: false,
      count: 0,
      available: false,
    })
  })

  it("the folder setter at the project's top level: each pending folder counts; inside a folder the list isn't offered", async () => {
    const { projectSetupItems } = await realProjectView()
    const top = projectSetupItems({ ...nobody, canSetUpFolder: true, isWorkspaceAdmin: true })
    expect(top.pendingFolders.map((f) => f.id)).toEqual(["a", "c"])
    expect(top).toMatchObject({ count: 2, available: true })

    const inside = projectSetupItems({
      ...nobody,
      canSetUpFolder: true,
      isWorkspaceAdmin: true,
      inFolder: true,
      openFolder: folders[0],
      folderMode: "PENDING",
    })
    expect(inside).toMatchObject({ pendingFolders: [], thisFolder: folders[0], count: 1 })
  })

  it("a pending folder's setup needs the folder setter; a board manager alone doesn't get it", async () => {
    const { projectSetupItems } = await realProjectView()
    const inPending = { ...nobody, inFolder: true, openFolder: folders[0], folderMode: "PENDING" as const }
    expect(projectSetupItems({ ...inPending, isWorkspaceAdmin: true, canCopyIntoFolder: true })).toMatchObject({
      thisFolder: null,
      copyIntoFolder: null,
      available: false,
    })
  })

  it("Copy from project shows for its grant holders in an own-content folder, but isn't counted as waiting", async () => {
    const { projectSetupItems } = await realProjectView()
    const inOwn = { ...nobody, inFolder: true, openFolder: folders[1], folderMode: "INDEPENDENT" as const }
    expect(projectSetupItems({ ...inOwn, canCopyIntoFolder: true })).toMatchObject({
      copyIntoFolder: folders[1],
      count: 0,
      available: true,
    })
    expect(projectSetupItems(inOwn)).toMatchObject({ copyIntoFolder: null, available: false })
  })

  it("the sample's explainer is for board managers only, and counts as waiting only for whoever can remove it", async () => {
    const { projectSetupItems } = await realProjectView()
    expect(
      projectSetupItems({ ...nobody, isSample: true, isWorkspaceAdmin: true, canRemoveSample: true })
    ).toMatchObject({ sample: true, count: 1, available: true })
    // A board manager without the project edit: the explainer, no count.
    expect(projectSetupItems({ ...nobody, isSample: true, isWorkspaceAdmin: true })).toMatchObject({
      sample: true,
      count: 0,
      available: true,
    })
    expect(projectSetupItems({ ...nobody, isSample: true, canCopyIntoFolder: true })).toMatchObject({ sample: false, count: 0 })
    // The remove gate alone never shows the sample to a non-manager (D1: nothing widened).
    expect(projectSetupItems({ ...nobody, isSample: true, canRemoveSample: true })).toMatchObject({
      sample: false,
      count: 0,
      available: false,
    })
  })
})
