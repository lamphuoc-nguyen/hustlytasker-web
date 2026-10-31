import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { getProfileMembers, getWorkspaceMembers } from "@/lib/api"
import type { MyAccessResponse } from "@/lib/api"
import type { FolderResponse } from "@/lib/api/profile-folders"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import { TooltipProvider } from "@/components/ui/tooltip"
import { resetTopBarRoleReads } from "@/components/dashboard/top-bar-role"
import DashboardNavbar from "./dashboard-navbar"

// WP2.B · The top bar: the trail follows the levels (Agency › Board › Brand › Project), agency-wide pages name no
// board, the role sits after the trail, the two logs are one menu and the Owner sees at most 6 controls on the right.
// Who sees the logs is unchanged (board managers).

let pathname = "/dashboard/tasks"
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

let workspace: Record<string, unknown> = {}
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => workspace }))
vi.mock("@/lib/hooks/use-effective-access", () => ({
  useEffectiveAccess: () => ({ access: null, loading: false, refresh: vi.fn(), handleAccessError: () => false }),
}))

let tree: { byId: Map<number, ClientNode>; brandFolders: { id: string; name: string }[] } = {
  byId: new Map(),
  brandFolders: [],
}
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => tree,
}))
vi.mock("@/lib/hooks/use-notifications", () => ({
  useNotifications: () => ({ items: [], unreadCount: 0, markRead: vi.fn(), markAllRead: vi.fn() }),
}))
vi.mock("@/lib/hooks/use-my-invitations", () => ({ useMyInvitations: () => ({ invitations: [] }) }))
vi.mock("@/lib/hooks/use-pending-client-request-count", () => ({ usePendingClientRequestCount: () => 2 }))

// Other packages' parts, reduced to what the top bar decides about them.
vi.mock("@/components/dashboard/getting-started-card", () => ({
  GettingStartedChip: () => <button type="button">Getting started</button>,
}))
vi.mock("@/components/dashboard/nav-search-dialog", () => ({ default: () => null }))
vi.mock("@/components/dashboard/notification-log-dialog", () => ({
  default: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="Notification log" /> : null),
}))

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getWorkspaceMembers: vi.fn(),
  getProfileMembers: vi.fn(),
  getTask: vi.fn(),
}))

function board(id: string, name: string, myRole: FolderResponse["myRole"]): FolderResponse {
  return { id, name, myRole, profileId: "p1", createdAt: "2026-09-01T00:00:00Z" } as FolderResponse
}

const SEPT = board("b1", "Tháng 9/2026", "MEMBER")
const OCT = board("b2", "Tháng 10/2026", "ADMIN")

function givenWorkspace({
  profileRole,
  boards,
  workspaceId = "b1",
  selectedFolderId = null,
}: {
  profileRole: "OWNER" | "ADMIN" | "USER"
  boards: FolderResponse[]
  workspaceId?: string | null
  selectedFolderId?: string | null
}) {
  const profile = { id: "p1", name: "Velox Agency", role: profileRole }
  const role = boards.find((b) => b.id === workspaceId)?.myRole ?? null
  workspace = {
    profile,
    profiles: [profile],
    workspaces: boards,
    profileFolders: boards,
    workspaceId,
    workspaceRole: role,
    selectedFolderId,
    access: null as MyAccessResponse | null,
    loading: false,
    selectTeam: vi.fn(),
  }
}

function renderNavbar() {
  return render(
    <TooltipProvider>
      <DashboardNavbar workspaceName="Tháng 9/2026" whatsNewHintHidden />
    </TooltipProvider>
  )
}

/** Every control in the top bar's right-hand group. */
function rightControls(container: HTMLElement) {
  const right = container.querySelector("header > div:last-child")
  if (!right) throw new Error("no right group")
  return [...right.querySelectorAll<HTMLElement>("button, a[href]")]
}

function breadcrumb() {
  return screen.getByRole("navigation", { name: "Breadcrumb" })
}

function roleTagText(container: HTMLElement) {
  return container.querySelector('header [data-slot="role-tag"] > span:first-child')?.textContent ?? null
}

beforeEach(() => {
  vi.clearAllMocks()
  resetTopBarRoleReads()
  tree = { byId: new Map(), brandFolders: [] }
  vi.mocked(getWorkspaceMembers).mockResolvedValue({ code: 0, message: "ok", data: [] })
  vi.mocked(getProfileMembers).mockResolvedValue({ code: 0, message: "ok", data: [] })
})

describe("DashboardNavbar · weight", () => {
  it("the Owner's right side has at most 6 controls, with both logs in one menu", () => {
    pathname = "/dashboard/tasks"
    givenWorkspace({ profileRole: "OWNER", boards: [board("b1", "Tháng 9/2026", "OWNER")] })
    const { container } = renderNavbar()

    const controls = rightControls(container)
    expect(controls.length).toBeLessThanOrEqual(6)
    expect(controls.map((c) => c.getAttribute("aria-label") ?? c.textContent?.trim())).toEqual([
      "Getting started",
      "Search brands and projects",
      "Notifications",
      expect.stringMatching(/^What's New/),
      "Logs",
      "Action Items (2)",
    ])
    expect(screen.queryByRole("button", { name: "Notification log" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Activity log" })).toBeNull()
    // The theme is set from the Account menu (one control fewer here).
    expect(screen.queryByRole("button", { name: "Toggle light/dark theme" })).toBeNull()
  })

  it("Logs holds the Activity log page and the Notification log", async () => {
    pathname = "/dashboard/tasks"
    givenWorkspace({ profileRole: "OWNER", boards: [board("b1", "Tháng 9/2026", "OWNER")] })
    renderNavbar()

    fireEvent.click(screen.getByRole("button", { name: "Logs" }))
    const menu = await screen.findByRole("menu")
    expect(within(menu).getByRole("menuitem", { name: "Activity log" })).toHaveAttribute("href", "/dashboard/audit-log")
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Notification log" }))
    expect(await screen.findByRole("dialog", { name: "Notification log" })).toBeInTheDocument()
  })

  it("shows Logs as current on the Activity log page", () => {
    pathname = "/dashboard/audit-log"
    givenWorkspace({ profileRole: "ADMIN", boards: [board("b1", "Tháng 9/2026", "ADMIN")] })
    renderNavbar()
    expect(screen.getByRole("button", { name: "Logs" })).toHaveClass("bg-secondary")
  })

  it("an Editor keeps what they had (no logs, as before): notifications, What's New and Action Items", () => {
    pathname = "/dashboard/tasks"
    givenWorkspace({ profileRole: "USER", boards: [SEPT] })
    const { container } = renderNavbar()

    expect(screen.queryByRole("button", { name: "Logs" })).toBeNull()
    expect(screen.queryByText("Getting started")).toBeNull()
    expect(rightControls(container).map((c) => c.getAttribute("aria-label"))).toEqual([
      null, // the search pill, named by its text
      "Notifications",
      expect.stringMatching(/^What's New/),
      "Action Items (2)",
    ])
  })
})

describe("DashboardNavbar · where am I, and as whom", () => {
  it("an agency-wide page stops at the agency: no board crumb, the agency-wide role", () => {
    pathname = "/dashboard/hq"
    givenWorkspace({ profileRole: "USER", boards: [SEPT, OCT] })
    const { container } = renderNavbar()

    const nav = breadcrumb()
    expect(within(nav).getByRole("button", { name: "Switch agency: Velox Agency" })).toBeInTheDocument()
    // The agency's name keeps the foreground colour; only the crumbs after it are muted.
    expect(nav).not.toHaveClass("text-muted-foreground")
    expect(within(nav).queryByRole("link")).toBeNull()
    expect(nav).not.toHaveTextContent("Tháng 9/2026")
    expect(nav).not.toHaveTextContent("Global View")
    expect(roleTagText(container)).toBe("Mixed roles")
  })

  it.each(["/dashboard/salary", "/dashboard/files", "/dashboard/inbox", "/dashboard/discussions", "/dashboard/tasks"])(
    "%s names no board",
    (path) => {
      pathname = path
      givenWorkspace({ profileRole: "USER", boards: [SEPT] })
      renderNavbar()
      expect(within(breadcrumb()).queryByRole("link")).toBeNull()
    }
  )

  it("a board page names the board after the agency, and the role on it", () => {
    pathname = "/dashboard/folders/b2"
    givenWorkspace({ profileRole: "USER", boards: [SEPT, OCT], workspaceId: "b2", selectedFolderId: "b2" })
    const { container } = renderNavbar()

    const crumb = within(breadcrumb()).getByRole("link", { name: "Tháng 10/2026" })
    expect(crumb).toHaveAttribute("href", "/dashboard/folders/b2")
    expect(crumb).toHaveClass("text-foreground")
    expect(crumb).toHaveAttribute("aria-current", "page")
    expect(roleTagText(container)).toBe("Supervisor · Tháng 10/2026")
    // Below lg the role moves to the Account menu's header: beside the search and icons the switcher would run over it.
    // From lg it may truncate (min-w-0) rather than hold its width and push the trail under it.
    const tag = container.querySelector<HTMLElement>('header [data-slot="role-tag"]')
    expect(tag).toHaveClass("hidden", "lg:inline-flex", "min-w-0")
    expect(tag).not.toHaveClass("md:inline-flex")
    expect(tag).not.toHaveClass("shrink-0")
  })

  it("a page that acts on the active board names it, as before (not as the current page)", () => {
    pathname = "/dashboard/members"
    givenWorkspace({ profileRole: "USER", boards: [SEPT, OCT] })
    const { container } = renderNavbar()
    const crumb = within(breadcrumb()).getByRole("link", { name: "Tháng 9/2026" })
    expect(crumb).toHaveAttribute("href", "/dashboard/folders/b1")
    expect(crumb).not.toHaveAttribute("aria-current")
    expect(roleTagText(container)).toBe("Editor · Tháng 9/2026")
  })

  it("a project page continues the trail: Board › Brand › Project", () => {
    pathname = "/dashboard/projects/12"
    const brand = { id: 11, name: "Acme", parentId: null, brandFolderId: null, children: [] } as unknown as ClientNode
    const project = { id: 12, name: "September campaign", parentId: 11, brandFolderId: null, children: [] } as unknown as ClientNode
    tree = { byId: new Map([[11, brand], [12, project]]), brandFolders: [] }
    givenWorkspace({ profileRole: "USER", boards: [SEPT], selectedFolderId: "b1" })
    renderNavbar()

    const links = within(breadcrumb()).getAllByRole("link")
    expect(links.map((l) => l.textContent)).toEqual(["Tháng 9/2026", "Acme", "September campaign"])
    expect(links[0]).not.toHaveClass("text-foreground")
    expect(links[2]).toHaveClass("text-foreground")
    expect(links[2].getAttribute("href")).toBe("/dashboard/projects/12?folderScope=b1")
    // Only the project itself is this page.
    expect(links.map((l) => l.getAttribute("aria-current"))).toEqual([null, null, "page"])
  })

  it("waits for the boards before naming anything", () => {
    pathname = "/dashboard/tasks"
    givenWorkspace({ profileRole: "USER", boards: [SEPT] })
    render(
      <TooltipProvider>
        <DashboardNavbar workspaceName={null} workspacesLoading />
      </TooltipProvider>
    )
    expect(screen.getByText("Loading…")).toBeInTheDocument()
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull()
  })

  it("reads the board's Owners for the role's (?)", async () => {
    pathname = "/dashboard/folders/b1"
    givenWorkspace({ profileRole: "USER", boards: [SEPT], selectedFolderId: "b1" })
    renderNavbar()
    await waitFor(() => expect(getWorkspaceMembers).toHaveBeenCalledWith("b1"))
    expect(getProfileMembers).toHaveBeenCalledWith("p1")
  })
})
