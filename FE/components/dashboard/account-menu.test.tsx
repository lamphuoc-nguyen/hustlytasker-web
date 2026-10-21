import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react"

import type { AccessMode, AccessPermission, MyAccessResponse, UserResponse } from "@/lib/api"
import { allNavItems, pageAccess, type PageViewer } from "@/lib/dashboard-nav"
import { useWorkspaceMembers, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { TooltipProvider } from "@/components/ui/tooltip"
import AccountMenu, { ACCESS_CHECK_FAILED, useMenuPages, type MenuPages } from "./account-menu"

/**
 * WP3.B (PLAN §5, owner decision D2): the account menu lists its agency pages exactly as HQ's tiles decide them
 * (`pageAccess`, WP2.C) — open as a link, Salary as "My pay" for someone who isn't a payroll reader (never locked), a page
 * the viewer may not open locked in its place (not a link, aria-disabled, reachable, "<Page>, locked", the corner lock,
 * the reason as a tooltip and as its description), and an undecided one as its name alone. `useMenuPages` builds the
 * viewer from the same inputs as HQ and reads the board's Owners only once a surface asked and something is locked.
 */

vi.mock("@/components/dashboard/top-bar-role", () => ({
  useTopBarRole: () => ({ tag: null }),
  TopBarRoleTagView: () => null,
}))

const workspace = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => workspace.current }))
vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()
  return { ...actual, useWorkspaceMembers: vi.fn() }
})

function access(modes: Partial<Record<AccessPermission, AccessMode>>): MyAccessResponse {
  const keys: AccessPermission[] = [
    "VIEW_WORKLOAD",
    "VIEW_CALENDAR",
    "VIEW_ANALYTICS",
    "VIEW_MONEY",
    "EDIT_BRIEF",
    "EDIT_LINKS",
    "EDIT_CONTACTS",
  ]
  return {
    role: "MEMBER",
    businessRole: "EDITOR",
    permissions: Object.fromEntries(
      keys.map((key) => [key, { mode: modes[key] ?? "OFF", clientIds: [], source: "ROLE_DEFAULT" }])
    ) as unknown as MyAccessResponse["permissions"],
    managedProjectIds: [],
    delegation: null,
  }
}

const ALL_ON = access({ VIEW_WORKLOAD: "WORKSPACE", VIEW_CALENDAR: "WORKSPACE", VIEW_ANALYTICS: "WORKSPACE", VIEW_MONEY: "WORKSPACE" })
/** An Editor's defaults: their own tasks on the three views, no Money (AccessResolver.roleDefault). */
const EDITOR_ACCESS = access({ VIEW_WORKLOAD: "OWN", VIEW_CALENDAR: "OWN", VIEW_ANALYTICS: "OWN" })

const EDITOR: PageViewer = {
  hasFullAccess: false,
  canManageWorkspace: false,
  isTeamAdmin: false,
  access: EDITOR_ACCESS,
  payrollReader: false,
  boardName: "Tháng 9/2026",
  askNames: ["Minh Tran"],
}

/** An Editor whose Analytics access was switched off: Reports & analytics is locked for them, by that access alone (D1/D2). */
const EDITOR_NO_ANALYTICS: PageViewer = {
  ...EDITOR,
  access: access({ VIEW_WORKLOAD: "OWN", VIEW_CALENDAR: "OWN", VIEW_ANALYTICS: "OFF" }),
}
const REPORTS_LOCKED_REASON =
  "Locked: open to people with Analytics access on Tháng 9/2026, and to its Owners and Supervisors or agency Owners and Admins " +
  "with Money access on the whole folder. Ask Minh Tran."

const OWNER: PageViewer = {
  hasFullAccess: false,
  canManageWorkspace: true,
  isTeamAdmin: true,
  access: ALL_ON,
  payrollReader: true,
  boardName: "Tháng 9/2026",
  askNames: [],
}

function pagesFor(viewer: PageViewer, extra: Partial<MenuPages> = {}): MenuPages {
  return { viewer, checkFailed: false, ...extra }
}

function renderMenu(pages?: MenuPages) {
  return render(
    <TooltipProvider>
      <AccountMenu
        user={{ name: "Me", email: "me@example.test" }}
        onLogout={vi.fn()}
        presenceStatus="ONLINE"
        onPresenceStatusChange={vi.fn()}
        pages={pages}
      />
    </TooltipProvider>
  )
}

async function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "Account" }))
  return screen.findByRole("menu")
}

/** The open tooltip, if any (the sentence also lives in a hidden element for screen readers). */
function tooltip() {
  return document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
}

/** The agency group's entries, in menu order, by accessible name. */
function agencyEntries(menu: HTMLElement) {
  const group = within(menu).getByRole("menuitem", { name: "Members" }).closest('[role="group"]') as HTMLElement
  return within(group)
    .getAllByRole("menuitem")
    .map((item) => item.textContent)
}

describe("AccountMenu — agency pages by pageAccess (D2)", () => {
  it("an Editor with Own-tasks Analytics: Reports & analytics is a link, by their access and not their role (BUG-S1-008)", async () => {
    renderMenu(pagesFor(EDITOR))
    const menu = await openMenu()
    const reports = within(menu).getByRole("menuitem", { name: "Reports & analytics" })
    expect(reports).toHaveAttribute("href", "/dashboard/reports")
    expect(reports).toHaveAttribute("data-access", "open")
    expect(menu.querySelector('[data-slot="lock-badge"]')).toBeNull()
  })

  it("an Editor without Analytics: Salary is \"My pay\" (a link, never locked); Reports is locked in its place; the rest open", async () => {
    renderMenu(pagesFor(EDITOR_NO_ANALYTICS))
    const menu = await openMenu()

    expect(agencyEntries(menu)).toEqual([
      "Folder settings",
      "Members",
      "My pay",
      "Reports & analytics, locked",
      "Notifications",
    ])

    const myPay = within(menu).getByRole("menuitem", { name: "My pay" })
    expect(myPay).toHaveAttribute("href", "/dashboard/salary")
    expect(myPay).not.toHaveAttribute("aria-disabled")
    expect(myPay.querySelector('[data-slot="lock-badge"]')).toBeNull()
    expect(within(menu).queryByText("Salary")).not.toBeInTheDocument()

    const reports = within(menu).getByRole("menuitem", { name: "Reports & analytics, locked" })
    expect(reports).toHaveAttribute("aria-disabled", "true")
    expect(reports).toHaveAttribute("data-access", "locked")
    expect(reports).not.toHaveAttribute("href")
    expect(reports.tagName).not.toBe("A")
    expect(reports.querySelector("a")).toBeNull()
    // The same reason and "Ask" line as the page's HQ tile.
    expect(reports).toHaveAccessibleDescription(REPORTS_LOCKED_REASON)
    // The shared locked look: muted name, not-allowed pointer, card paper with a dashed edge, the glowing corner lock.
    for (const cls of ["text-muted-foreground", "cursor-not-allowed", "bg-card", "border-dashed", "group/lock"]) {
      expect(reports.className).toContain(cls)
    }
    const badge = reports.querySelector('[data-slot="lock-badge"]')!
    expect(badge).toHaveAttribute("aria-hidden", "true")

    // Pages without a rule stay plain links.
    expect(within(menu).getByRole("menuitem", { name: "Folder settings" })).toHaveAttribute("href", "/dashboard/settings/workspace")
    expect(within(menu).getByRole("menuitem", { name: "Members" })).toHaveAttribute("href", "/dashboard/members")
  })

  it("decides each entry exactly as HQ's tile for the same page and viewer", async () => {
    renderMenu(pagesFor(EDITOR))
    const menu = await openMenu()
    const byHref: Record<string, string> = {
      "/dashboard/settings/workspace": "Folder settings",
      "/dashboard/members": "Members",
      "/dashboard/salary": "My pay",
      "/dashboard/reports": "Reports & analytics",
    }
    for (const [href, name] of Object.entries(byHref)) {
      const item = allNavItems.find((entry) => entry.href === href)!
      const entry = within(menu).getByRole("menuitem", { name: new RegExp(`^${name.replace("&", "\\&")}`) })
      expect(entry).toHaveAttribute("data-access", pageAccess(item, EDITOR).kind)
    }
  })

  it("pressing a locked entry goes nowhere, keeps the menu open and shows why; a tap toggles the reason", async () => {
    renderMenu(pagesFor(EDITOR_NO_ANALYTICS))
    const menu = await openMenu()
    const reports = within(menu).getByRole("menuitem", { name: "Reports & analytics, locked" })

    fireEvent.pointerDown(reports, { pointerType: "mouse" })
    fireEvent.click(reports)
    await waitFor(() =>
      expect(tooltip()).toHaveTextContent(REPORTS_LOCKED_REASON)
    )
    expect(screen.getByRole("menu")).toBeInTheDocument()

    fireEvent.pointerDown(reports, { pointerType: "touch" })
    fireEvent.click(reports)
    await waitFor(() => expect(tooltip()).toBeNull())
    fireEvent.pointerDown(reports, { pointerType: "touch" })
    fireEvent.click(reports)
    await waitFor(() => expect(tooltip()).not.toBeNull())
  })

  it("is reached like its neighbours and Enter on it shows the reason instead of going anywhere", async () => {
    renderMenu(pagesFor(EDITOR_NO_ANALYTICS))
    const menu = await openMenu()
    const reports = within(menu).getByRole("menuitem", { name: "Reports & analytics, locked" })
    // A menu item, so the menu's arrow keys reach it (Base UI's roving focus over every item).
    expect(reports).toHaveAttribute("role", "menuitem")
    act(() => reports.focus())
    expect(reports).toHaveFocus()
    fireEvent.keyDown(reports, { key: "Enter" })
    await waitFor(() => expect(tooltip()).toHaveTextContent(/^Locked: open to people with Analytics access/))
    expect(screen.getByRole("menu")).toBeInTheDocument()
    expect(document.querySelector('[data-access="locked"] a, a[href="/dashboard/reports"]')).toBeNull()
  })

  it("a payroll reader who manages the board: Salary and Reports are links, and nothing is locked", async () => {
    renderMenu(pagesFor(OWNER))
    const menu = await openMenu()
    expect(within(menu).getByRole("menuitem", { name: "Salary" })).toHaveAttribute("href", "/dashboard/salary")
    expect(within(menu).getByRole("menuitem", { name: "Reports & analytics" })).toHaveAttribute("href", "/dashboard/reports")
    expect(within(menu).queryByRole("menuitem", { name: "My pay" })).not.toBeInTheDocument()
    expect(menu.querySelector('[data-slot="lock-badge"]')).toBeNull()
    expect(menu.querySelector('[aria-disabled="true"]')).toBeNull()
  })

  it("CO-40 B: an agency Admin with Money who is only an Editor in the folder gets Salary as a link, not a lock", async () => {
    // The route opens the Salary page read-only for this reader, so the menu must not call it locked.
    renderMenu(pagesFor({ ...EDITOR, isTeamAdmin: true, access: access({ VIEW_MONEY: "WORKSPACE" }), payrollReader: true }))
    const menu = await openMenu()
    const salary = within(menu).getByRole("menuitem", { name: "Salary" })
    expect(salary).toHaveAttribute("href", "/dashboard/salary")
    expect(salary).toHaveAttribute("data-access", "open")
    expect(within(menu).queryByRole("menuitem", { name: "My pay" })).not.toBeInTheDocument()
  })

  it("an agency Owner without Money on the board is not a payroll reader: My pay, not a lock", async () => {
    renderMenu(pagesFor({ ...OWNER, access: access({ VIEW_ANALYTICS: "WORKSPACE" }), payrollReader: false }))
    const menu = await openMenu()
    expect(within(menu).getByRole("menuitem", { name: "My pay" })).toHaveAttribute("href", "/dashboard/salary")
  })

  it("not known yet: a page with a rule shows neither a link nor a lock; once the read failed, it says so", async () => {
    const { unmount } = renderMenu()
    let menu = await openMenu()
    for (const name of ["Salary", "Reports & analytics"]) {
      const entry = within(menu).getByRole("menuitem", { name })
      expect(entry).toHaveAttribute("data-access", "unknown")
      expect(entry).toHaveAttribute("aria-disabled", "true")
      expect(entry).not.toHaveAttribute("href")
      expect(entry.querySelector('[data-slot="lock-badge"]')).toBeNull()
      expect(entry).not.toHaveAccessibleDescription(/./)
    }
    // A page without a rule opens right away.
    expect(within(menu).getByRole("menuitem", { name: "Members" })).toHaveAttribute("href", "/dashboard/members")
    unmount()

    const unknown: PageViewer = { ...EDITOR, hasFullAccess: "unknown", access: null, payrollReader: "unknown" }
    renderMenu(pagesFor(unknown, { checkFailed: true }))
    menu = await openMenu()
    expect(within(menu).getByRole("menuitem", { name: "Salary" })).toHaveAccessibleDescription(
      ACCESS_CHECK_FAILED
    )
  })

  it("asks for the Owners' names only once the menu is opened", async () => {
    const onAskNamesWanted = vi.fn()
    renderMenu(pagesFor(EDITOR, { onAskNamesWanted }))
    expect(onAskNamesWanted).not.toHaveBeenCalled()
    await openMenu()
    expect(onAskNamesWanted).toHaveBeenCalled()
  })
})

// ---- useMenuPages ----

const OWNERS: WorkspaceMemberRow[] = [
  { userId: "u-1", role: "OWNER", username: "minh", displayName: "Minh Tran", avatarUrl: null },
  { userId: "u-2", role: "ADMIN", username: "lan", displayName: "Lan Pham", avatarUrl: null },
]

function user(role: UserResponse["role"], id = "u-ed"): UserResponse {
  return { id, role, username: id, displayName: id } as UserResponse
}

function givenWorkspace(overrides: Record<string, unknown> = {}) {
  workspace.current = {
    profile: { id: "p-1", name: "Northstar Studio", role: "USER" },
    workspaces: [{ id: "ws-9", name: "Tháng 9/2026" }],
    workspaceId: "ws-9",
    workspaceRole: "MEMBER",
    access: EDITOR_ACCESS,
    accessLoading: false,
    ...overrides,
  }
}

describe("useMenuPages — the menus' viewer", () => {
  beforeEach(() => {
    vi.mocked(useWorkspaceMembers).mockReset()
    vi.mocked(useWorkspaceMembers).mockImplementation((profileId, workspaceId) => ({
      members: profileId && workspaceId ? OWNERS : [],
      loading: false,
      error: null,
    }))
  })

  it("is built from the same inputs as HQ's: account role, board role and access, agency role, payroll rule, board name", () => {
    givenWorkspace()
    const { result } = renderHook(() => useMenuPages({ user: user("USER"), userLoading: false }))
    expect(result.current.viewer).toEqual({
      hasFullAccess: false,
      canManageWorkspace: false,
      isTeamAdmin: false,
      access: EDITOR_ACCESS,
      payrollReader: false,
      boardName: "Tháng 9/2026",
      askNames: [],
    })
    expect(result.current.checkFailed).toBe(false)

    givenWorkspace({ profile: { id: "p-1", name: "Northstar Studio", role: "OWNER" }, workspaceRole: "OWNER", access: ALL_ON })
    const owner = renderHook(() => useMenuPages({ user: user("ADMIN", "u-1"), userLoading: false }))
    expect(owner.result.current.viewer).toMatchObject({
      hasFullAccess: true,
      canManageWorkspace: true,
      isTeamAdmin: true,
      payrollReader: true,
    })
  })

  it("not known yet while loading; a failed account or access read is a failed check", () => {
    givenWorkspace({ access: null, accessLoading: true })
    const loading = renderHook(() => useMenuPages({ user: null, userLoading: true }))
    expect(loading.result.current.viewer.hasFullAccess).toBe("unknown")
    expect(loading.result.current.checkFailed).toBe(false)

    givenWorkspace({ access: null, accessLoading: false })
    const failed = renderHook(() => useMenuPages({ user: user("USER"), userLoading: false }))
    expect(failed.result.current.checkFailed).toBe(true)

    givenWorkspace()
    const noAccount = renderHook(() => useMenuPages({ user: null, userLoading: false }))
    expect(noAccount.result.current.checkFailed).toBe(true)
  })

  it("reads the board's Owners only after a surface asked, and names Owners only, never the viewer", () => {
    givenWorkspace()
    const { result } = renderHook(() => useMenuPages({ user: user("USER"), userLoading: false }))
    expect(useWorkspaceMembers).toHaveBeenLastCalledWith(null, null)
    expect(result.current.viewer.askNames).toEqual([])

    act(() => result.current.onAskNamesWanted?.())
    expect(useWorkspaceMembers).toHaveBeenLastCalledWith("p-1", "ws-9")
    expect(result.current.viewer.askNames).toEqual(["Minh Tran"])

    // The viewer is an Owner of the board too: never asked to ask themselves.
    const asOwner = renderHook(() => useMenuPages({ user: user("USER", "u-1"), userLoading: false }))
    act(() => asOwner.result.current.onAskNamesWanted?.())
    expect(asOwner.result.current.viewer.askNames).toEqual([])
  })

  it("costs no member request when nothing is locked, even once asked", () => {
    givenWorkspace({ profile: { id: "p-1", name: "Northstar Studio", role: "OWNER" }, workspaceRole: "OWNER", access: ALL_ON })
    const { result } = renderHook(() => useMenuPages({ user: user("ADMIN", "u-1"), userLoading: false }))
    act(() => result.current.onAskNamesWanted?.())
    expect(useWorkspaceMembers).toHaveBeenLastCalledWith(null, null)
    expect(allNavItems.every((item) => pageAccess(item, result.current.viewer).kind === "open")).toBe(true)
  })
})
