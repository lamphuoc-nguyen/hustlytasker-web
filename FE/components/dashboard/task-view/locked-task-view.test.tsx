import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getWorkspaceSettings, startTask, type TaskResponse } from "@/lib/api"
import { useWorkspaceMembers, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { toast } from "@/components/ui/toast"
import LockedTaskView from "./locked-task-view"
import { STATUS_ASSIGNED, STATUS_IN_PROGRESS } from "./task-flow-rules"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  startTask: vi.fn(),
  getTask: vi.fn(),
  getWorkspaceSettings: vi.fn(),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaceRole: "MEMBER", workspaceId: "ws", profile: { id: "p1" }, access: null, workspaces: [] }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: { id: "editor", displayName: "Linh", username: "linh", avatarUrl: null } }),
}))
vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()),
  useWorkspaceMembers: vi.fn(),
}))
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => ({ byId: new Map(), foldersByClient: new Map(), loading: false }),
}))
vi.mock("@/lib/hooks/use-theme", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))

const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "editor", role: "MEMBER", username: "linh", displayName: "Linh", avatarUrl: null },
  { userId: "mgr", role: "ADMIN", username: "mia", displayName: "Mia", avatarUrl: null },
]

const locked = {
  id: "task-1", workspaceId: "ws", title: "Launch teaser", kind: "MEDIA", status: STATUS_ASSIGNED, version: 4,
  clientId: null, deadline: null, assigneeId: "editor", managerId: "mgr", isArchived: false, clientReview: null,
  contentLocked: true,
} as TaskResponse

const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })

beforeEach(() => {
  vi.mocked(startTask).mockReset()
  vi.mocked(toast.add).mockReset()
  vi.mocked(getWorkspaceSettings).mockReset().mockReturnValue(new Promise(() => {}))
  vi.mocked(useWorkspaceMembers).mockReturnValue({ members: MEMBERS, loading: false, error: null } as never)
})

describe("LockedTaskView", () => {
  it("keeps the top bar's name, status and Start, and drops Details and the task's content entries", async () => {
    render(<LockedTaskView task={locked} variant="overlay" onClose={vi.fn()} onStarted={vi.fn()} onRefresh={vi.fn()} />)

    const bar = screen.getByRole("banner")
    expect(within(bar).getByText("Launch teaser")).toBeInTheDocument()
    expect(within(bar).getByRole("button", { name: "Start" })).toBeInTheDocument()
    expect(within(bar).queryByRole("button", { name: /Details/ })).not.toBeInTheDocument()

    fireEvent.click(within(bar).getByRole("button", { name: "Task actions" }))
    const menu = await screen.findByRole("menu")
    expect(within(menu).queryByText("Chat")).not.toBeInTheDocument()
    expect(within(menu).queryByText("Status history")).not.toBeInTheDocument()
    expect(within(menu).getByText("Open as a page")).toBeInTheDocument()

    const card = screen.getByRole("region", { name: "Start task" })
    expect(within(card).getByText("Mia")).toBeInTheDocument()
    expect(within(card).getByText("No deadline")).toBeInTheDocument()
  })

  it("runs one Start for the top bar and the panel, and hands the started task over once", async () => {
    let resolve!: (value: Awaited<ReturnType<typeof startTask>>) => void
    vi.mocked(startTask).mockReturnValue(new Promise((done) => { resolve = done }))
    const onStarted = vi.fn()
    render(<LockedTaskView task={locked} variant="overlay" onClose={vi.fn()} onStarted={onStarted} onRefresh={vi.fn()} />)

    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Start" }))
    // The panel's Start is the same action: already busy, and a click on it sends nothing more.
    const panelStart = within(screen.getByRole("region", { name: "Start task" })).getByRole("button", { name: /Starting/ })
    expect(panelStart).toBeDisabled()
    fireEvent.click(panelStart)
    expect(startTask).toHaveBeenCalledOnce()

    const started = { ...locked, status: STATUS_IN_PROGRESS, contentLocked: false, version: 5 }
    await act(async () => resolve(ok(started)))
    expect(onStarted).toHaveBeenCalledExactlyOnceWith(started)
    expect(vi.mocked(toast.add).mock.calls.filter(([options]) => options.title === "Started")).toHaveLength(1)
  })

  it("shows the task's name and people above the panel on the review page", () => {
    render(<LockedTaskView task={locked} variant="page" onStarted={vi.fn()} onRefresh={vi.fn()} />)
    expect(screen.getByRole("heading", { level: 1, name: "Launch teaser" })).toBeInTheDocument()
    // One Start on the page: the panel's.
    expect(screen.getAllByRole("button", { name: "Start" })).toHaveLength(1)
  })
})
