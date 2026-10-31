import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { AccessMode, AccessPermission, MyAccessResponse } from "@/lib/api"
import { allNavItems, navItemsInGroup, pageAccess, type PageViewer } from "@/lib/dashboard-nav"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ACCESS_CHECK_FAILED, type MenuPages } from "@/components/dashboard/account-menu"
import DashboardSidebar, { TRASH_NAV_ITEM } from "./dashboard-sidebar"

/**
 * WP3.B (PLAN §5, owner decision D2): the rail and the phone's Browse sheet decide every page entry with the same
 * `pageAccess` as HQ's tiles. A page the viewer may not open stays in its place, locked — not a link, aria-disabled,
 * focusable, read as "<Page>, locked", the glowing corner lock, the reason in a (?) (Browse) or a tooltip (rail) — and
 * Salary is "My pay" for someone who isn't a payroll reader. The rail's Trash, once hidden from non-managers, is locked.
 */

const state = vi.hoisted(() => ({ pathname: "/dashboard/hq", minimized: false, peekOpen: false }))
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaceId: "ws-9", profile: { id: "p-1", name: "Northstar Studio", role: "USER" } }),
}))
vi.mock("@/lib/hooks/use-my-invitations", () => ({ useMyInvitations: () => ({ invitations: [] }) }))
vi.mock("@/lib/hooks/use-pending-client-request-count", () => ({ usePendingClientRequestCount: vi.fn(() => 0) }))
vi.mock("@/lib/hooks/use-sidebar-minimized", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-sidebar-minimized")>()),
  useSidebarMinimized: () => [state.minimized, vi.fn()],
}))
vi.mock("@/lib/hooks/use-hover-peek", () => ({
  useHoverPeek: () => ({ open: state.peekOpen, handlers: {}, close: vi.fn() }),
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ byId: new Map(), loading: false, enabled: true }),
}))
vi.mock("@/lib/hooks/use-last-project", () => ({ useLastProject: () => ({ projectId: null, path: null }) }))
vi.mock("@/components/dashboard/hq/hq-board-tree", () => ({ default: () => null }))
vi.mock("@/components/dashboard/project-tree-panel", () => ({ default: () => <div data-testid="project-tree" /> }))
vi.mock("@/components/dashboard/top-bar-role", () => ({
  useTopBarRole: () => ({ tag: null }),
  TopBarRoleTagView: () => null,
}))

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

/** An Editor on an ordinary account: board MEMBER, agency USER, Calendar on for their own tasks (as HQ's tests). */
const EDITOR: PageViewer = {
  hasFullAccess: false,
  canManageWorkspace: false,
  isTeamAdmin: false,
  access: access({ VIEW_CALENDAR: "OWN" }),
  payrollReader: false,
  boardName: "Tháng 9/2026",
  askNames: ["Minh Tran"],
}

/** A Supervisor of the board on an ordinary account who isn't an agency admin. */
const SUPERVISOR: PageViewer = {
  ...EDITOR,
  canManageWorkspace: true,
  access: access({ VIEW_WORKLOAD: "WORKSPACE", VIEW_CALENDAR: "WORKSPACE", VIEW_ANALYTICS: "OWN" }),
}

const onAskNamesWanted = vi.fn()

function renderSidebar(viewer: PageViewer, extra: Partial<MenuPages> = {}) {
  const pages: MenuPages = { viewer, checkFailed: false, onAskNamesWanted, ...extra }
  return render(
    <TooltipProvider>
      <DashboardSidebar pages={pages} account={<span>Account slot</span>} />
    </TooltipProvider>
  )
}

/** [phone bar, desktop rail] — both are in the DOM; CSS shows one. */
function navs() {
  const [bar, rail] = screen.getAllByRole("navigation", { name: "Sections" })
  return { bar, rail }
}

/** The visible names of a nav's entries, in order. */
function entryNames(nav: HTMLElement) {
  return [...nav.querySelectorAll<HTMLElement>('[data-slot="rail-label"]')].map((label) => label.textContent)
}

function tooltip() {
  return document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
}

const TRASH_REASON = "Locked: open to the Owners and Supervisors of Tháng 9/2026. Ask Minh Tran."

beforeEach(() => {
  state.pathname = "/dashboard/hq"
  onAskNamesWanted.mockReset()
})

describe("Rail — Trash (D2: hidden becomes locked)", () => {
  it("an Editor sees Trash locked in its place: not a link, aria-disabled, focusable, the reason as its description", () => {
    renderSidebar(EDITOR)
    const { bar, rail } = navs()
    for (const nav of [bar, rail]) {
      const trash = within(nav).getByRole("link", { name: "Trash, locked" })
      expect(trash).toHaveAttribute("aria-disabled", "true")
      expect(trash).toHaveAttribute("data-access", "locked")
      expect(trash).toHaveAttribute("tabindex", "0")
      expect(trash).not.toHaveAttribute("href")
      expect(trash.tagName).not.toBe("A")
      expect(trash).toHaveAccessibleDescription(TRASH_REASON)
      expect(trash.querySelector('[data-slot="lock-badge"]')).toHaveAttribute("aria-hidden", "true")
      for (const cls of ["text-muted-foreground", "cursor-not-allowed", "bg-card", "border-dashed", "group/lock"]) {
        expect(trash.className).toContain(cls)
      }
    }
    expect(document.querySelector('a[href="/dashboard/trash"]')).toBeNull()
    // Where an open Trash sits: under Files on the rail; before the account on the phone bar (after Browse).
    expect(entryNames(rail)).toEqual(["Projects", "HQ", "Chat", "Files", "Trash, locked"])
    expect(entryNames(bar)).toEqual(["Projects", "HQ", "Chat", "Files", "Browse", "Trash, locked"])
    expect(rail.textContent).toMatch(/Trash, locked.*Account slot$/)
  })

  it("a board manager gets Trash as a link, in the same place", () => {
    renderSidebar(SUPERVISOR)
    const { bar, rail } = navs()
    for (const nav of [bar, rail]) {
      expect(within(nav).getByRole("link", { name: "Trash" })).toHaveAttribute("href", "/dashboard/trash")
    }
    expect(entryNames(rail)).toEqual(["Projects", "HQ", "Chat", "Files", "Trash"])
    expect(entryNames(bar)).toEqual(["Projects", "HQ", "Chat", "Files", "Browse", "Trash"])
    expect(document.querySelector('[data-slot="lock-badge"]')).toBeNull()
  })

  it("pressing the locked Trash goes nowhere and shows why (and the names may be read now)", async () => {
    renderSidebar(EDITOR)
    const trash = within(navs().rail).getByRole("link", { name: "Trash, locked" })
    fireEvent.pointerDown(trash, { pointerType: "mouse" })
    fireEvent.click(trash)
    await waitFor(() => expect(tooltip()).toHaveTextContent(TRASH_REASON))
    expect(onAskNamesWanted).toHaveBeenCalled()
    expect(state.pathname).toBe("/dashboard/hq")
  })

  it("Enter on the focused locked Trash shows the reason", async () => {
    renderSidebar(EDITOR)
    const trash = within(navs().rail).getByRole("link", { name: "Trash, locked" })
    trash.focus()
    expect(trash).toHaveFocus()
    fireEvent.keyDown(trash, { key: "Enter" })
    await waitFor(() => expect(tooltip()).toHaveTextContent(TRASH_REASON))
  })

  it("decides Trash with pageAccess, like every other page", () => {
    expect(pageAccess(TRASH_NAV_ITEM, EDITOR).kind).toBe("locked")
    expect(pageAccess(TRASH_NAV_ITEM, SUPERVISOR).kind).toBe("open")
    // Trash's rule is Files' rule (same board-manager endpoints).
    const files = allNavItems.find((item) => item.label === "Files")!
    for (const viewer of [EDITOR, SUPERVISOR, { ...EDITOR, hasFullAccess: true } satisfies PageViewer]) {
      expect(pageAccess(TRASH_NAV_ITEM, viewer).kind).toBe(pageAccess(files, viewer).kind)
    }
  })

  it("while the account isn't known, Trash is neither a link nor a lock", () => {
    renderSidebar({ ...EDITOR, hasFullAccess: "unknown" })
    expect(screen.queryByRole("link", { name: /^Trash/ })).not.toBeInTheDocument()
    expect(document.querySelector('[data-slot="lock-badge"]')).toBeNull()
  })
})

describe("Browse sheet — the same pages as HQ (D2, D5)", () => {
  async function openBrowse() {
    fireEvent.click(within(navs().bar).getByRole("button", { name: "Browse" }))
    return screen.findByRole("dialog")
  }

  it("lists HQ's Production and Admin groups with every page, each one decided as its HQ tile is", async () => {
    renderSidebar(EDITOR)
    const sheet = await openBrowse()
    expect(onAskNamesWanted).toHaveBeenCalled()

    for (const [group, heading] of [
      ["production", "Production"],
      ["admin", "Admin"],
    ] as const) {
      const list = within(sheet).getByRole("group", { name: heading })
      const rows = [...list.querySelectorAll<HTMLElement>("[data-access], a")]
      const items = navItemsInGroup(group)
      expect(rows).toHaveLength(items.length)
      items.forEach((item, index) => {
        const kind = pageAccess(item, EDITOR).kind
        const row = rows[index]
        if (kind === "locked") {
          expect(row).toHaveAttribute("data-access", "locked")
          expect(within(row).getByRole("link", { name: `${item.label}, locked` })).toBeInTheDocument()
        } else {
          expect(row.tagName).toBe("A")
          expect(row).toHaveAttribute("href", item.href)
          expect(row).toHaveTextContent(kind === "myPay" ? "My pay" : item.label)
        }
      })
    }
  })

  it("a locked row is not a link, is focusable, carries the corner lock and its (?) holds the hint and the reason", async () => {
    renderSidebar(EDITOR)
    const sheet = await openBrowse()
    const locked = within(sheet).getByRole("link", { name: "Task Requests, locked" })
    expect(locked).toHaveAttribute("aria-disabled", "true")
    expect(locked).toHaveAttribute("tabindex", "0")
    expect(locked).not.toHaveAttribute("href")
    const row = locked.closest<HTMLElement>('[data-access="locked"]')!
    expect(row.querySelector("a")).toBeNull()
    expect(row.querySelector('[data-slot="lock-badge"]')).toHaveAttribute("aria-hidden", "true")
    for (const cls of ["bg-card", "border-dashed", "cursor-not-allowed", "group/lock"]) expect(row.className).toContain(cls)

    const expected = "What clients asked for Locked: open to the Owners and Supervisors of Tháng 9/2026. Ask Minh Tran."
    const tips = within(row).getAllByRole("button", { name: /^About / })
    expect(tips).toHaveLength(1)
    expect(tips[0]).toHaveAccessibleName("About Task Requests")
    expect(tips[0]).toHaveAccessibleDescription(expected)
    expect(locked).toHaveAccessibleDescription(expected)
    // A second way in is said, as on HQ.
    expect(within(sheet).getByRole("link", { name: "Files, locked" })).toHaveAccessibleDescription(
      /Your own files open from Files in the navigation\. Ask Minh Tran\.$/
    )
  })

  it("Salary is \"My pay\" for someone who isn't a payroll reader — a link, never locked", async () => {
    renderSidebar(EDITOR)
    const sheet = await openBrowse()
    const myPay = within(sheet).getByRole("link", { name: "My pay" })
    expect(myPay).toHaveAttribute("href", "/dashboard/salary")
    expect(myPay).not.toHaveAttribute("aria-disabled")
    expect(within(sheet).queryByText("Salary")).not.toBeInTheDocument()
  })

  it("a payroll reader who manages the board sees every page open and no lock", async () => {
    renderSidebar({
      ...SUPERVISOR,
      isTeamAdmin: true,
      payrollReader: true,
      access: access({ VIEW_WORKLOAD: "WORKSPACE", VIEW_CALENDAR: "WORKSPACE", VIEW_ANALYTICS: "WORKSPACE", VIEW_MONEY: "WORKSPACE" }),
    })
    const sheet = await openBrowse()
    expect(sheet.querySelector('[data-slot="lock-badge"]')).toBeNull()
    expect(within(sheet).getByRole("link", { name: "Salary" })).toHaveAttribute("href", "/dashboard/salary")
    for (const item of allNavItems) {
      expect(within(sheet).getByRole("link", { name: item.label })).toHaveAttribute("href", item.href)
    }
    // HQ and the invitations stay first, open for everyone.
    expect(within(sheet).getByRole("link", { name: "Headquarters" })).toHaveAttribute("href", "/dashboard/hq")
    expect(within(sheet).getByRole("link", { name: "My Invitations" })).toHaveAttribute("href", "/dashboard/my-invitations")
  })

  it("not known yet: a gated page is its name alone; once the read failed, its (?) says so", async () => {
    renderSidebar({ ...EDITOR, access: null, payrollReader: "unknown" }, { checkFailed: true })
    const sheet = await openBrowse()
    const calendar = within(sheet).getByText("Calendar").closest<HTMLElement>("[data-access]")!
    expect(calendar).toHaveAttribute("data-access", "unknown")
    expect(calendar.querySelector("a")).toBeNull()
    expect(calendar.querySelector('[data-slot="lock-badge"]')).toBeNull()
    expect(within(calendar).getByRole("button", { name: "About Calendar" })).toHaveAccessibleDescription(
      `Deadlines on a calendar ${ACCESS_CHECK_FAILED}`
    )
    // The menu rule needs no board access: a manager page still locks with its reason.
    expect(within(sheet).getByRole("link", { name: "Task Requests, locked" })).toBeInTheDocument()
  })
})

describe("Collapsed panel — like the client rail", () => {
  it("collapses to a slim edge with a labelled button, no vertical Expand text", () => {
    state.pathname = "/dashboard/tasks"
    state.minimized = true
    renderSidebar(EDITOR)

    const keepOpen = screen.getByRole("button", { name: "Keep projects open" })
    expect(keepOpen).toHaveAttribute("aria-controls")
    expect(screen.queryByText("Expand projects")).toBeNull()
  })

  it("a peeked panel sits above the navbar (z-40) and the list's scrollbar, and goes back down once shut", () => {
    state.pathname = "/dashboard/tasks"
    state.minimized = true
    state.peekOpen = true
    const peeked = renderSidebar(EDITOR)
    expect(peeked.container.querySelector("aside")).toHaveClass("z-45")
    peeked.unmount()

    state.peekOpen = false
    const shut = renderSidebar(EDITOR)
    expect(shut.container.querySelector("aside")).toHaveClass("z-20")
    expect(shut.container.querySelector("aside")).not.toHaveClass("z-45")
  })
})
