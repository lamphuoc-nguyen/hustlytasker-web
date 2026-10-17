import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import type { TaskListItemResponse } from "@/lib/api"
import type { GlobalFolderContext } from "@/lib/hooks/use-workspace-global-data"
import type { ProjectTaskListProps } from "./project/project-task-list"
import WorkspaceGlobalView from "./workspace-global-view"

const mocks = vi.hoisted(() => ({ data: {} as Record<string, unknown>, reload: vi.fn(), open: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "me" } }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ profile: { id: "team", name: "Hustly Team", role: "OWNER" }, workspaceId: "sep", loading: false, error: null }),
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
vi.mock("@/components/dashboard/project/task-filter-popover", async original => ({ ...await original<typeof import("./project/task-filter-popover")>(), default: () => null }))
vi.mock("@/components/dashboard/team-performance-view", () => ({ default: () => <p>Folder workload</p> }))
vi.mock("@/components/dashboard/project-level-board", () => ({ default: () => <p>Folder project board</p> }))
const task = (id: string, workspaceId: string) => ({ id, title: id, workspaceId, clientId: null, status: "Đang đợi giao", type: "Short form", createdAt: "2026-10-16T00:00:00Z" } as TaskListItemResponse)
beforeEach(() => {
  const contexts = ["oct", "sep"].map((id): GlobalFolderContext => ({
    folder: {
      id, name: id === "oct" ? "October/2026" : "September/2026", myRole: id === "oct" ? "OWNER" : "MEMBER",
      description: null, profileId: "team", marketplaceOpen: false, status: "ACTIVE",
      cycleMonth: id === "oct" ? 10 : 9, cycleYear: 2026, createdAt: "2026-10-16T00:00:00Z",
    },
    access: {
      role: id === "oct" ? "OWNER" : "MEMBER", businessRole: id === "oct" ? "OWNER" : "EDITOR",
      managedProjectIds: [], delegation: null,
      permissions: {
        VIEW_MONEY: { mode: id === "oct" ? "WORKSPACE" : "OFF", clientIds: [], source: "ROLE_DEFAULT" },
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
  }))
  mocks.data = { contexts, tasks: [task("October cut", "oct"), task("September cut", "sep")], media: {}, unread: {}, loading: false, error: null, reload: mocks.reload }
})
it("shows both months with source-aware rights and default information columns", () => {
  render(<WorkspaceGlobalView />)
  expect(screen.getByText("2 folders · 2 tasks")).toBeInTheDocument()
  expect(screen.getByText("October cut · October/2026")).toHaveAttribute("data-manage", "true")
  expect(screen.getByText("October cut · October/2026")).toHaveAttribute("data-money", "true")
  expect(screen.getByText("September cut · September/2026")).toHaveAttribute("data-manage", "false")
  expect(screen.getByText("September cut · September/2026")).toHaveAttribute("data-money", "false")
  expect(screen.getByLabelText("Task table")).toHaveTextContent("raw,manager,tags,notes,brolls,collect,submission,references,script,delivery")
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
