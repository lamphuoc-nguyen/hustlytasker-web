import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { getProfileMembers, getTask, getWorkspaceMembers } from "@/lib/api"
import type { AccessMode, AccessPermission, AccessPermissionView, MyAccessResponse } from "@/lib/api"
import type { FolderResponse } from "@/lib/api/profile-folders"
import { TooltipProvider } from "@/components/ui/tooltip"
import AccountMenu from "@/components/dashboard/account-menu"
import TopBarRole, {
  accessLines,
  accessModeWords,
  agencyRoleSummary,
  askOwnersLine,
  isAgencyWidePage,
  resetTopBarRoleReads,
  topBarScope,
} from "./top-bar-role"

// WP2.B · "Where am I, and as whom": the board page shows that board's role, an agency-wide page one role or "Mixed
// roles", and the (?) is built only from `access.permissions` plus the names of the board's Owners (D1).

let pathname = "/dashboard/hq"
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

let workspace: Record<string, unknown> = {}
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => workspace }))

/** Access of a board other than the active one (a task page on another board reads it on its own). */
const otherAccess = new Map<string, MyAccessResponse>()
const effectiveAccessCalls: (string | null)[] = []
vi.mock("@/lib/hooks/use-effective-access", () => ({
  useEffectiveAccess: (id: string | null) => {
    effectiveAccessCalls.push(id)
    return { access: id ? otherAccess.get(id) ?? null : null, loading: false, refresh: vi.fn(), handleAccessError: () => false }
  },
}))

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getWorkspaceMembers: vi.fn(),
  getProfileMembers: vi.fn(),
  getTask: vi.fn(),
}))

const ok = <T,>(data: T) => ({ code: 0, message: "ok", data })

function view(mode: AccessMode, clientIds: number[] = []): AccessPermissionView {
  return { mode, clientIds, source: "ROLE_DEFAULT" }
}

function accessOf(role: MyAccessResponse["role"], modes: Partial<Record<AccessPermission, AccessPermissionView>>): MyAccessResponse {
  const off = view("OFF")
  return {
    role,
    businessRole: role === "OWNER" ? "OWNER" : role === "ADMIN" ? "SUPERVISOR" : "EDITOR",
    permissions: {
      VIEW_WORKLOAD: off,
      VIEW_CALENDAR: off,
      VIEW_ANALYTICS: off,
      VIEW_MONEY: off,
      EDIT_BRIEF: off,
      EDIT_LINKS: off,
      EDIT_CONTACTS: off,
      ...modes,
    },
    managedProjectIds: [],
    delegation: null,
  }
}

const EDITOR_ACCESS = accessOf("MEMBER", { VIEW_WORKLOAD: view("OWN"), VIEW_CALENDAR: view("OWN") })
const SUPERVISOR_ACCESS = accessOf("ADMIN", {
  VIEW_WORKLOAD: view("WORKSPACE"),
  VIEW_CALENDAR: view("PROJECTS", [4]),
  EDIT_BRIEF: view("WORKSPACE"),
})

function board(id: string, name: string, myRole: FolderResponse["myRole"]): FolderResponse {
  return {
    id,
    name,
    myRole,
    profileId: "p1",
    description: null,
    marketplaceOpen: false,
    status: "ACTIVE",
    createdAt: "2026-09-01T00:00:00Z",
    cycleMonth: null,
    cycleYear: null,
  } as FolderResponse
}

const SEPT = board("b1", "Tháng 9/2026", "MEMBER")
const OCT = board("b2", "Tháng 10/2026", "ADMIN")

function givenWorkspace({
  boards,
  workspaceId = "b1",
  selectedFolderId = null,
  access = EDITOR_ACCESS,
}: {
  boards: FolderResponse[]
  workspaceId?: string | null
  selectedFolderId?: string | null
  access?: MyAccessResponse | null
}) {
  workspace = {
    profile: { id: "p1", name: "Velox Agency", role: "USER" },
    workspaces: boards,
    profileFolders: boards,
    workspaceId,
    workspaceRole: boards.find((b) => b.id === workspaceId)?.myRole ?? null,
    selectedFolderId,
    access,
  }
}

function givenMembers(byBoard: Record<string, { userId: string; role: "OWNER" | "ADMIN" | "MEMBER" }[]>) {
  vi.mocked(getWorkspaceMembers).mockImplementation(async (id: string) =>
    ok(
      (byBoard[id] ?? []).map((m, i) => ({ id: `m${i}`, workspaceId: id, joinedAt: "2026-09-01", ...m }))
    ) as Awaited<ReturnType<typeof getWorkspaceMembers>>
  )
  vi.mocked(getProfileMembers).mockResolvedValue(
    ok([
      { userId: "u-linh", role: "OWNER", grantedAt: "", username: "linh", displayName: "Linh Tran", avatarUrl: null },
      { userId: "u-minh", role: "ADMIN", grantedAt: "", username: "minh", displayName: "Minh Pham", avatarUrl: null },
      { userId: "u-an", role: "USER", grantedAt: "", username: "an", displayName: "", avatarUrl: null },
      { userId: "u-me", role: "USER", grantedAt: "", username: "me", displayName: "Me", avatarUrl: null },
    ]) as Awaited<ReturnType<typeof getProfileMembers>>
  )
}

function renderRole() {
  return render(
    <TooltipProvider>
      <TopBarRole />
    </TooltipProvider>
  )
}

/** The tag's pill (its visible words), without the (?) and its hidden description beside it. */
function roleTag(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-slot="role-tag"] > span:first-child')
}

beforeEach(() => {
  vi.clearAllMocks()
  resetTopBarRoleReads()
  otherAccess.clear()
  effectiveAccessCalls.length = 0
  vi.mocked(getTask).mockReset()
  givenMembers({
    b1: [
      { userId: "u-linh", role: "OWNER" },
      { userId: "u-minh", role: "ADMIN" },
      { userId: "u-me", role: "MEMBER" },
    ],
    b2: [
      { userId: "u-linh", role: "OWNER" },
      { userId: "u-an", role: "OWNER" },
      { userId: "u-me", role: "ADMIN" },
    ],
  })
})

describe("permissions → words (only the keys the API sends)", () => {
  it("names every mode in words", () => {
    expect(accessModeWords(view("OFF"))).toBe("Off")
    expect(accessModeWords(view("OWN"))).toBe("Own tasks")
    expect(accessModeWords(view("OWN", [3]))).toBe("Own tasks in the selected projects")
    expect(accessModeWords(view("PROJECTS", [3]))).toBe("Selected projects")
    expect(accessModeWords(view("WORKSPACE"))).toBe("Whole folder")
    expect(accessModeWords({ mode: "SOMETHING_NEW" as AccessMode, clientIds: [], source: "OWNER" })).toBeNull()
  })

  it("groups views, then money, then edits, with the Owner panel's names", () => {
    expect(accessLines(SUPERVISOR_ACCESS)).toEqual([
      "Workload: Whole folder · Calendar: Selected projects · Analytics: Off",
      "Money: Off",
      "Edit Brief: Whole folder · Edit Links: Off · Edit Client contacts: Off",
    ])
  })

  it("lists no key the API did not send, and nothing without access", () => {
    const partial = { ...EDITOR_ACCESS, permissions: { VIEW_MONEY: view("WORKSPACE") } } as unknown as MyAccessResponse
    expect(accessLines(partial)).toEqual(["Money: Whole folder"])
    expect(accessLines(null)).toEqual([])
    expect(accessLines({ ...EDITOR_ACCESS, permissions: undefined } as unknown as MyAccessResponse)).toEqual([])
  })
})

describe("whom to ask (the board's Owners, by name)", () => {
  it("names one, two or three Owners, once each", () => {
    expect(askOwnersLine(["Linh Tran"])).toBe("Ask Linh Tran to change your access.")
    expect(askOwnersLine(["Linh Tran", "An", "Linh Tran"])).toBe("Ask Linh Tran or An to change your access.")
    expect(askOwnersLine(["A", "B", "C"])).toBe("Ask A, B or C to change your access.")
    expect(askOwnersLine(["Linh Tran"], "Tháng 9/2026")).toBe("Ask Linh Tran to change your access on Tháng 9/2026.")
  })

  it("says nothing without a name", () => {
    expect(askOwnersLine([])).toBeNull()
    expect(askOwnersLine(["", "  "])).toBeNull()
  })
})

describe("the agency-wide tag (review #20)", () => {
  it("same role on every board: that role, 'All folders', the boards in the (?)", () => {
    expect(agencyRoleSummary([SEPT, board("b3", "Tháng 11/2026", "MEMBER")])).toEqual({
      role: "Editor",
      scope: "All folders",
      boardsLine: "Editor in Tháng 9/2026, Tháng 11/2026",
    })
  })

  it("different roles: 'Mixed roles', each role with its boards", () => {
    expect(agencyRoleSummary([SEPT, OCT, board("b3", "Tháng 11/2026", "MEMBER")])).toEqual({
      role: "Mixed roles",
      scope: null,
      boardsLine: "Editor in Tháng 9/2026, Tháng 11/2026 · Supervisor in Tháng 10/2026",
    })
  })

  it("one board: its name (the person may not be on the agency's other boards)", () => {
    expect(agencyRoleSummary([SEPT])).toEqual({ role: "Editor", scope: "Tháng 9/2026", boardsLine: null })
  })

  it("maps OWNER → Owner, ADMIN → Supervisor, MEMBER → Editor; no board, no tag", () => {
    expect(agencyRoleSummary([board("x", "X", "OWNER")])?.role).toBe("Owner")
    expect(agencyRoleSummary([board("x", "X", "ADMIN")])?.role).toBe("Supervisor")
    expect(agencyRoleSummary([])).toBeNull()
  })
})

describe("which kind of page", () => {
  it.each([
    "/dashboard",
    "/dashboard/tasks",
    "/dashboard/tasks/t1",
    "/dashboard/hq",
    "/dashboard/hq/board-7",
    "/dashboard/files",
    "/dashboard/salary",
    "/dashboard/inbox",
    "/dashboard/discussions",
    "/dashboard/settings/team",
    "/dashboard/profile",
  ])("%s is agency-wide", (path) => {
    expect(isAgencyWidePage(path)).toBe(true)
    expect(topBarScope(path, null, "b1")).toEqual({ kind: "agency" })
  })

  it.each(["/dashboard/members", "/dashboard/calendar", "/dashboard/settings/workspace", "/dashboard/audit-log"])(
    "%s acts on the active board",
    (path) => {
      expect(isAgencyWidePage(path)).toBe(false)
      expect(topBarScope(path, null, "b1")).toEqual({ kind: "board", boardId: "b1" })
    }
  )

  it("a board named by the address wins; the task page is the task's board", () => {
    expect(topBarScope("/dashboard/folders/b2", "b2", "b1")).toEqual({ kind: "board", boardId: "b2" })
    expect(topBarScope("/dashboard/tasks", "b2", "b1")).toEqual({ kind: "board", boardId: "b2" })
    expect(topBarScope("/dashboard/tasks/t%201/review", null, "b1")).toEqual({ kind: "task", taskId: "t 1" })
    // Without any board a non-agency page has nothing to stand in.
    expect(topBarScope("/dashboard/members", null, null)).toEqual({ kind: "agency" })
  })
})

describe("TopBarRole", () => {
  it("board page: that board's role, its access in words and whom to ask", async () => {
    pathname = "/dashboard/folders/b1"
    givenWorkspace({ boards: [SEPT, OCT], selectedFolderId: "b1" })
    const { container } = renderRole()

    expect(roleTag(container)).toHaveTextContent("Editor · Tháng 9/2026")
    const tip = screen.getByRole("button", { name: "About the Editor role" })
    await waitFor(() => expect(tip).toHaveAccessibleDescription(/Ask Linh Tran to change your access\.$/))
    expect(tip).toHaveAccessibleDescription(
      "Your access on Tháng 9/2026: Workload: Own tasks · Calendar: Own tasks · Analytics: Off Money: Off " +
        "Edit Brief: Off · Edit Links: Off · Edit Client contacts: Off Ask Linh Tran to change your access."
    )
    // Supervisors (ADMIN) aren't named: the Owner is the one to ask.
    expect(tip).not.toHaveAccessibleDescription(/Minh Pham/)
  })

  it("agency-wide page with mixed roles: 'Mixed roles', the boards, the active board's access", async () => {
    pathname = "/dashboard/hq"
    givenWorkspace({ boards: [SEPT, OCT] })
    const { container } = renderRole()

    expect(roleTag(container)).toHaveTextContent(/^Mixed roles$/)
    const tip = screen.getByRole("button", { name: "About mixed roles" })
    await waitFor(() => expect(tip).toHaveAccessibleDescription(/Ask Linh Tran to change your access on Tháng 9\/2026\.$/))
    expect(tip).toHaveAccessibleDescription(
      /^Editor in Tháng 9\/2026 · Supervisor in Tháng 10\/2026 Your access on Tháng 9\/2026: Workload: Own tasks/
    )
  })

  it("agency-wide page with the same role everywhere: 'Editor · All folders'", () => {
    pathname = "/dashboard/salary"
    givenWorkspace({ boards: [SEPT, board("b3", "Tháng 11/2026", "MEMBER")] })
    const { container } = renderRole()
    expect(roleTag(container)).toHaveTextContent("Editor · All folders")
  })

  it("the task page names the task's board and reads that board's own access", async () => {
    pathname = "/dashboard/tasks/t9/review"
    givenWorkspace({ boards: [SEPT, OCT] })
    otherAccess.set("b2", SUPERVISOR_ACCESS)
    vi.mocked(getTask).mockResolvedValue(ok({ id: "t9", workspaceId: "b2" }) as Awaited<ReturnType<typeof getTask>>)
    const { container } = renderRole()

    // Nothing is guessed while the task's board is unknown.
    expect(roleTag(container)).toBeNull()
    await waitFor(() => expect(roleTag(container)).toHaveTextContent("Supervisor · Tháng 10/2026"))
    expect(effectiveAccessCalls).toContain("b2")
    const tip = screen.getByRole("button", { name: "About the Supervisor role" })
    await waitFor(() => expect(tip).toHaveAccessibleDescription(/Ask Linh Tran or an to change your access\.$/))
    expect(tip).toHaveAccessibleDescription(/^Your access on Tháng 10\/2026: Workload: Whole folder · Calendar: Selected projects/)
  })

  it("an Owner is not told to ask anyone", async () => {
    pathname = "/dashboard/folders/b4"
    const own = board("b4", "Tháng 12/2026", "OWNER")
    givenWorkspace({ boards: [own], workspaceId: "b4", selectedFolderId: "b4", access: accessOf("OWNER", { VIEW_MONEY: view("WORKSPACE") }) })
    givenMembers({ b4: [{ userId: "u-me", role: "OWNER" }] })
    const { container } = renderRole()

    expect(roleTag(container)).toHaveTextContent("Owner · Tháng 12/2026")
    const tip = screen.getByRole("button", { name: "About the Owner role" })
    expect(tip).toHaveAccessibleDescription(/Money: Whole folder/)
    expect(tip).not.toHaveAccessibleDescription(/Ask/)
  })

  it("no board, or a board the person isn't on: no tag", () => {
    pathname = "/dashboard/hq"
    givenWorkspace({ boards: [], workspaceId: null, access: null })
    const first = renderRole()
    expect(roleTag(first.container)).toBeNull()
    first.unmount()

    pathname = "/dashboard/folders/zz"
    givenWorkspace({ boards: [SEPT], workspaceId: null, selectedFolderId: "zz", access: null })
    const second = renderRole()
    expect(roleTag(second.container)).toBeNull()
  })

  it("reads each board's Owners once for the top bar and the account menu together", async () => {
    pathname = "/dashboard/folders/b1"
    givenWorkspace({ boards: [SEPT, OCT], selectedFolderId: "b1" })
    render(
      <TooltipProvider>
        <TopBarRole />
        <TopBarRole />
      </TooltipProvider>
    )
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "About the Editor role" })[1]).toHaveAccessibleDescription(/Ask Linh Tran/)
    )
    expect(getWorkspaceMembers).toHaveBeenCalledTimes(1)
  })
})

describe("AccountMenu · the role in its header below lg", () => {
  it("shows the page's role under the name (hidden from lg up, where the top bar has it) and labels the theme", async () => {
    pathname = "/dashboard/hq"
    givenWorkspace({ boards: [SEPT, OCT] })
    render(
      <TooltipProvider>
        <AccountMenu
          user={{ name: "Me", email: "me@example.test" }}
          onLogout={vi.fn()}
          presenceStatus="ONLINE"
          onPresenceStatusChange={vi.fn()}
        />
      </TooltipProvider>
    )
    // Nothing is read while the menu is shut.
    expect(getWorkspaceMembers).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Account" }))
    const menu = await screen.findByRole("menu")
    const header = menu.querySelector<HTMLElement>('[data-slot="account-menu-role"]')
    expect(header).toHaveClass("lg:hidden")
    expect(header).not.toHaveClass("md:hidden")
    expect(within(header!).getByText("Mixed roles")).toBeInTheDocument()
    expect(within(header!).getByRole("button", { name: "About mixed roles" })).toBeInTheDocument()
    // The theme is set here now (the top bar's labelled flip went): every option is named, not just drawn.
    const theme = within(menu).getByRole("group", { name: "Theme" })
    expect(within(theme).getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "Light",
      "Dark",
      "System",
    ])
    expect(within(theme).getByRole("tab", { name: "System" })).toHaveAttribute("aria-selected", "true")
  })
})
