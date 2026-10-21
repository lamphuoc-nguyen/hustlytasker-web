import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, within } from "@testing-library/react"

import type { AccessMode, AccessPermission, ApiResponse, HqBoard, HqOverview, MyAccessResponse } from "@/lib/api"
import { getHq } from "@/lib/api"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { MY_PAY_HINT } from "@/lib/dashboard-nav"
import HqView from "./hq-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md) and the owner's card rule: HQ shows names, access and counts. The page's
 * subtitle, each board's description and each page tile's hint sit behind a (?) after the name, and a press on a
 * tile's (?) never opens the tile.
 *
 * WP2.C (PLAN §5, owner decisions D2/D5): the page tiles sit in Production (open) and Admin (open for the agency's
 * Owner, collapsed for everyone else, remembered per browser); a page the viewer may not open is a locked tile — no
 * link, aria-disabled, focusable, read as "<Page>, locked", the reason in its (?), a corner lock badge — and Salary is
 * a "My pay" tile for anyone who isn't a payroll reader.
 */

type Role = "OWNER" | "ADMIN" | "MEMBER" | "USER"

const state = vi.hoisted(() => ({
  user: { id: "u-1", role: "ADMIN" } as { id: string; role: string } | null,
  profileRole: "OWNER" as string,
  workspaceRole: "OWNER" as string | null,
  access: null as unknown,
  userLoading: false,
  accessLoading: false,
}))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar Studio", role: state.profileRole },
    workspaceId: "ws-9",
    workspaces: [{ id: "ws-9", name: "Tháng 9/2026" }],
    workspaceRole: state.workspaceRole,
    access: state.access,
    accessLoading: state.accessLoading,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: state.user, loading: state.userLoading, error: null }),
}))
vi.mock("@/lib/hooks/use-pending-client-request-count", () => ({ usePendingClientRequestCount: vi.fn(() => 0) }))
vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()
  return { ...actual, useWorkspaceMembers: vi.fn() }
})
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getHq: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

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

const ALL_ON = access({
  VIEW_WORKLOAD: "WORKSPACE",
  VIEW_CALENDAR: "WORKSPACE",
  VIEW_ANALYTICS: "WORKSPACE",
  VIEW_MONEY: "WORKSPACE",
})

function asOwner() {
  state.user = { id: "u-1", role: "ADMIN" }
  state.profileRole = "OWNER"
  state.workspaceRole = "OWNER"
  state.access = ALL_ON
}

/** An Editor on an ordinary account: board MEMBER, agency USER, Calendar on for their own tasks. */
function asEditor(modes: Partial<Record<AccessPermission, AccessMode>> = { VIEW_CALENDAR: "OWN" }) {
  state.user = { id: "u-ed", role: "USER" }
  state.profileRole = "USER" satisfies Role
  state.workspaceRole = "MEMBER"
  state.access = access(modes)
}

function board(overrides: Partial<HqBoard>): HqBoard {
  return {
    id: "b-1",
    name: "Production handbook",
    description: null,
    folderId: null,
    createdBy: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    itemCount: 3,
    canEdit: true,
    visibility: "TEAM",
    memberCount: 0,
    ...overrides,
  }
}

const OVERVIEW: HqOverview = {
  folders: [],
  boards: [
    board({ id: "b-1", name: "Production handbook", description: "SOPs, checklists and editing standards" }),
    board({ id: "b-2", name: "Weekly ops", visibility: "MEMBERS", memberCount: 2 }),
  ],
}

const OWNERS = [
  { userId: "u-ed", role: "MEMBER" as const, username: "ed", displayName: "Eddie Editor", avatarUrl: null },
  { userId: "u-own", role: "OWNER" as const, username: "minh", displayName: "Minh Tran", avatarUrl: null },
  { userId: "u-sup", role: "ADMIN" as const, username: "lan", displayName: "Lan Pham", avatarUrl: null },
]

beforeEach(() => {
  asOwner()
  state.userLoading = false
  state.accessLoading = false
  localStorage.clear()
  vi.mocked(getHq).mockResolvedValue(ok(OVERVIEW))
  vi.mocked(usePendingClientRequestCount).mockReturnValue(0)
  vi.mocked(useWorkspaceMembers).mockImplementation((profileId, workspaceId) => ({
    members: profileId && workspaceId ? OWNERS : [],
    loading: false,
    error: null,
  }))
})

afterEach(() => {
  vi.clearAllMocks()
})

async function renderHq() {
  render(<HqView />)
  await screen.findByRole("link", { name: "Production handbook" })
}

function tileOf(element: HTMLElement): HTMLElement {
  return element.closest("li")!
}

describe("HQ — help tips", () => {
  it("moves the page's subtitle into the title's tip; the scope chip stays", async () => {
    await renderHq()

    expect(screen.getByRole("heading", { name: "Your headquarters." })).toBeVisible()
    expect(screen.getByRole("button", { name: "About HQ" })).toHaveAccessibleDescription(
      "Your agency's back-office. Nothing here is ever visible to clients or guests."
    )
    expect(screen.getByText(/^Your agency's back-office\./)).not.toBeVisible()
    expect(screen.getByText("Private · team only")).toBeVisible()
  })

  it("a board tile shows name, access and counts; its description is in the (?), which doesn't open the board", async () => {
    await renderHq()
    const link = screen.getByRole("link", { name: "Production handbook" })
    const tile = tileOf(link)

    const tip = within(tile).getByRole("button", { name: "About Production handbook" })
    expect(tip).toHaveAccessibleDescription("SOPs, checklists and editing standards")
    expect(within(tile).getByText("SOPs, checklists and editing standards")).not.toBeVisible()
    expect(within(tile).getByText(/3 items · Updated/)).toBeVisible()
    expect(link).toHaveAttribute("href", "/dashboard/hq/b-1")

    // The (?) sits beside the link that opens the board (stretched over the card), never inside it.
    expect(link).not.toContainElement(tip)
    const onLink = vi.fn()
    link.addEventListener("click", onLink)
    fireEvent.click(tip)
    expect(onLink).not.toHaveBeenCalled()

    // No description: no tip, and no "No description" filler on the face.
    const other = tileOf(screen.getByRole("link", { name: /^Weekly ops/ }))
    expect(within(other).queryByRole("button", { name: /^About / })).not.toBeInTheDocument()
    expect(screen.queryByText("No description")).not.toBeInTheDocument()
    expect(within(other).getByText("Members only")).toBeVisible()
  })

  it("each page tile shows its name, with its one-line hint behind a (?)", async () => {
    await renderHq()
    const production = screen.getByRole("region", { name: "Production" })

    const taskBoard = within(production).getByRole("link", { name: "Global View" })
    expect(taskBoard).toHaveAttribute("href", "/dashboard/tasks")
    const tip = within(production).getByRole("button", { name: "About Global View" })
    expect(tip).toHaveAccessibleDescription("Every task, stage by stage")
    expect(within(production).getByText("Every task, stage by stage")).not.toBeVisible()

    const onLink = vi.fn()
    taskBoard.addEventListener("click", onLink)
    fireEvent.click(tip)
    expect(onLink).not.toHaveBeenCalled()

    // Every tile is a name plus a (?) — same shape, so they line up.
    for (const region of [production, screen.getByRole("region", { name: "Admin" })]) {
      for (const item of within(region).getAllByRole("listitem")) {
        expect(within(item).getAllByRole("link")).toHaveLength(1)
        expect(within(item).getAllByRole("button", { name: /^About / })).toHaveLength(1)
      }
    }
  })
})

describe("HQ — groups (D5)", () => {
  it("Production lists Global View, Task Requests, Brands, Files and Calendar, in that order, and is always open", async () => {
    await renderHq()
    const production = screen.getByRole("region", { name: "Production" })
    expect(within(production).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Global View",
      "Task Requests",
      "Brands",
      "Files",
      "Calendar",
    ])
    // Not a disclosure: nothing to collapse.
    expect(within(production).queryByRole("button", { name: "Production" })).not.toBeInTheDocument()
  })

  it("Admin is open for the agency's Owner and holds every other page", async () => {
    await renderHq()
    const admin = screen.getByRole("region", { name: "Admin" })
    const toggle = within(admin).getByRole("button", { name: "Admin" })
    expect(toggle).toHaveAttribute("aria-expanded", "true")
    expect(within(admin).getByText("10 pages")).toBeVisible()
    expect(within(admin).getByRole("list")).toBeVisible()
    expect(within(admin).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Members",
      "Workload",
      "Invitations",
      "Salary",
      "Reports & analytics",
      "Availability",
      "Folder settings",
      "Agency settings",
      "Activity log",
      "Plans & Billing",
    ])
  })

  it("Admin starts collapsed for anyone else; their toggle is remembered in this browser", async () => {
    asEditor()
    await renderHq()
    const admin = screen.getByRole("region", { name: "Admin" })
    const toggle = within(admin).getByRole("button", { name: "Admin" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    const list = document.getElementById(toggle.getAttribute("aria-controls")!)!
    expect(list).not.toBeVisible()
    // The closed group still says what it holds.
    expect(within(admin).getByText("10 pages")).toBeVisible()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute("aria-expanded", "true")
    expect(list).toBeVisible()
    expect(localStorage.getItem("velox-hq-admin-group:p-1")).toBe("open")
  })

  it("an Owner's collapse is remembered too, and a stored choice wins over the default", async () => {
    localStorage.setItem("velox-hq-admin-group:p-1", "closed")
    await renderHq()
    const toggle = within(screen.getByRole("region", { name: "Admin" })).getByRole("button", { name: "Admin" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(toggle)
    expect(localStorage.getItem("velox-hq-admin-group:p-1")).toBe("open")
  })

  it("still works when storage throws (private mode): the toggle applies for this visit", async () => {
    asEditor()
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    try {
      await renderHq()
      const toggle = within(screen.getByRole("region", { name: "Admin" })).getByRole("button", { name: "Admin" })
      // The hook's in-memory fallback is shared by this test file, so read the state rather than assume it.
      const before = toggle.getAttribute("aria-expanded")
      act(() => {
        fireEvent.click(toggle)
      })
      expect(toggle).toHaveAttribute("aria-expanded", before === "true" ? "false" : "true")
      act(() => {
        fireEvent.click(toggle)
      })
      expect(toggle).toHaveAttribute("aria-expanded", before)
    } finally {
      getItem.mockRestore()
      setItem.mockRestore()
    }
  })
})

describe("HQ — locked tiles (D2)", () => {
  it("a page the viewer may not open stays in its group as a locked tile: no link, aria-disabled, a corner lock", async () => {
    asEditor()
    await renderHq()
    const production = screen.getByRole("region", { name: "Production" })

    expect(within(production).queryByRole("link", { name: "Task Requests" })).not.toBeInTheDocument()
    const locked = within(production).getByRole("link", { name: "Task Requests, locked" })
    expect(locked).toHaveAttribute("aria-disabled", "true")
    expect(locked).not.toHaveAttribute("href")
    expect(locked.tagName).not.toBe("A")
    expect(locked.className).toContain("text-muted-foreground")
    expect(locked.className).toContain("cursor-not-allowed")

    const tile = tileOf(locked)
    expect(tile).toHaveAttribute("data-access", "locked")
    expect(tile.className).toContain("group/lock")
    expect(tile.className).toContain("border-dashed")
    const badge = tile.querySelector('[data-slot="lock-badge"]')!
    expect(badge).toHaveAttribute("aria-hidden", "true")
    expect(badge.className).toContain("absolute")

    // Locked tiles keep their place: Production still reads in its order.
    const names = within(production)
      .getAllByRole("link")
      .map((link) => link.textContent)
    expect(names).toEqual(["Global View", "Task Requests, locked", "Brands, locked", "Files, locked", "Calendar"])
  })

  it("the tile's one (?) holds the hint, the reason and who to ask; the locked name carries the same description", async () => {
    asEditor()
    await renderHq()
    const locked = screen.getByRole("link", { name: "Task Requests, locked" })
    const tile = tileOf(locked)
    const tips = within(tile).getAllByRole("button", { name: /^About / })
    expect(tips).toHaveLength(1)
    const expected =
      "What clients asked for Locked: open to the Owners and Supervisors of Tháng 9/2026. Ask Minh Tran."
    expect(tips[0]).toHaveAccessibleName("About Task Requests")
    expect(tips[0]).toHaveAccessibleDescription(expected)
    expect(locked).toHaveAccessibleDescription(expected)

    // A page with a second way in says so.
    const files = screen.getByRole("link", { name: "Files, locked" })
    expect(files).toHaveAccessibleDescription(
      "Every file, brand by brand Locked: open to the Owners and Supervisors of Tháng 9/2026. Your own files open " +
        "from Files in the navigation. Ask Minh Tran."
    )
  })

  it("only the board's Owners are named, never the viewer; names are read only when something is locked", async () => {
    asEditor()
    vi.mocked(useWorkspaceMembers).mockImplementation((profileId, workspaceId) => ({
      members: profileId && workspaceId ? [...OWNERS, { ...OWNERS[0], role: "OWNER" as const }] : [],
      loading: false,
      error: null,
    }))
    await renderHq()
    expect(useWorkspaceMembers).toHaveBeenLastCalledWith("p-1", "ws-9")
    expect(screen.getByRole("link", { name: "Brands, locked" })).toHaveAccessibleDescription(
      expect.stringMatching(/ Ask Minh Tran\.$/)
    )
  })

  it("an Owner who opens everything sees no lock and costs no member request", async () => {
    await renderHq()
    expect(document.querySelector('[data-slot="lock-badge"]')).toBeNull()
    expect(screen.queryByRole("link", { name: /, locked$/ })).not.toBeInTheDocument()
    expect(useWorkspaceMembers).toHaveBeenLastCalledWith(null, null)
  })

  it("a view page locks on board access with the access key as the reason (Calendar off)", async () => {
    asEditor({ VIEW_CALENDAR: "OFF" })
    await renderHq()
    expect(screen.getByRole("link", { name: "Calendar, locked" })).toHaveAccessibleDescription(
      "Deadlines on a calendar Locked: open to people with Calendar access on Tháng 9/2026. Ask Minh Tran."
    )
  })

  it("is keyboard-reachable, and neither Enter nor a click goes anywhere", async () => {
    asEditor()
    await renderHq()
    const locked = screen.getByRole("link", { name: "Brands, locked" })
    expect(locked).toHaveAttribute("tabindex", "0")
    locked.focus()
    expect(locked).toHaveFocus()

    const navigations = vi.fn()
    const onClick = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest("a[href]")) navigations()
    }
    document.addEventListener("click", onClick)
    try {
      fireEvent.keyDown(locked, { key: "Enter" })
      fireEvent.click(locked)
      fireEvent.click(tileOf(locked))
    } finally {
      document.removeEventListener("click", onClick)
    }
    expect(navigations).not.toHaveBeenCalled()
    expect(tileOf(locked).querySelector("a")).toBeNull()

    // Its (?) is the next stop and is a real button.
    const tip = within(tileOf(locked)).getByRole("button", { name: "About Brands" })
    expect(tip).toHaveAttribute("type", "button")
  })
})

describe("HQ — My pay (D2) and the Task Requests count", () => {
  it("Salary is a \"My pay\" tile for someone who isn't a payroll reader — open, never locked", async () => {
    asEditor()
    await renderHq()
    const admin = screen.getByRole("region", { name: "Admin" })
    fireEvent.click(within(admin).getByRole("button", { name: "Admin" }))

    const myPay = within(admin).getByRole("link", { name: "My pay" })
    expect(myPay).toHaveAttribute("href", "/dashboard/salary")
    expect(myPay).not.toHaveAttribute("aria-disabled")
    expect(tileOf(myPay)).toHaveAttribute("data-access", "myPay")
    expect(tileOf(myPay).querySelector('[data-slot="lock-badge"]')).toBeNull()
    expect(within(tileOf(myPay)).getByRole("button", { name: "About My pay" })).toHaveAccessibleDescription(MY_PAY_HINT)
    expect(within(admin).queryByText("Salary")).not.toBeInTheDocument()
  })

  it("a payroll reader who manages the board gets the Salary tile", async () => {
    await renderHq()
    const salary = within(screen.getByRole("region", { name: "Admin" })).getByRole("link", { name: "Salary" })
    expect(salary).toHaveAttribute("href", "/dashboard/salary")
    expect(screen.queryByRole("link", { name: "My pay" })).not.toBeInTheDocument()
  })

  it("an agency Owner without Money on the board is not a reader: My pay", async () => {
    state.access = access({ VIEW_WORKLOAD: "WORKSPACE", VIEW_CALENDAR: "WORKSPACE", VIEW_ANALYTICS: "WORKSPACE" })
    await renderHq()
    expect(screen.getByRole("link", { name: "My pay" })).toHaveAttribute("href", "/dashboard/salary")
  })

  it("when the HQ dot shows, the Task Requests tile shows the same count (same hook, same gate)", async () => {
    vi.mocked(usePendingClientRequestCount).mockReturnValue(4)
    await renderHq()
    expect(usePendingClientRequestCount).toHaveBeenCalledWith("ws-9", true)
    const tile = tileOf(screen.getByRole("link", { name: "Task Requests" }))
    expect(within(tile).getByText("4")).toBeVisible()
    expect(within(tile).getByText("4 requests waiting for a decision")).toHaveClass("sr-only")
    // Only that tile.
    expect(tileOf(screen.getByRole("link", { name: "Brands" })).textContent).not.toMatch(/\d/)
  })

  it("no count when there is nothing waiting, and the count isn't asked for someone who can't open the inbox", async () => {
    await renderHq()
    expect(within(tileOf(screen.getByRole("link", { name: "Task Requests" }))).queryByText(/waiting/)).toBeNull()

    vi.mocked(usePendingClientRequestCount).mockClear()
    asEditor()
    render(<HqView />)
    expect(usePendingClientRequestCount).toHaveBeenCalledWith("ws-9", false)
  })
})

describe("HQ — not known yet", () => {
  it("while the account or board access is loading, a gated tile shows neither a link nor a lock", async () => {
    state.user = null
    state.userLoading = true
    state.profileRole = "USER"
    state.workspaceRole = "MEMBER"
    state.access = null
    state.accessLoading = true
    await renderHq()
    const production = screen.getByRole("region", { name: "Production" })
    // No rule at all: open right away.
    expect(within(production).getByRole("link", { name: "Global View" })).toBeInTheDocument()
    for (const label of ["Task Requests", "Calendar"]) {
      expect(within(production).queryByRole("link", { name: new RegExp(`^${label}`) })).not.toBeInTheDocument()
      const tile = tileOf(within(production).getByText(label))
      expect(tile).toHaveAttribute("data-access", "unknown")
      expect(tile.querySelector('[data-slot="lock-badge"]')).toBeNull()
      // Still loading: only the hint, no failure sentence.
      expect(within(tile).getByRole("button", { name: `About ${label}` })).not.toHaveAccessibleDescription(
        /Couldn't check/
      )
    }
  })

  it("once the board access read has failed, a gated tile still opens nothing and its (?) says the check failed", async () => {
    asEditor()
    state.access = null
    state.accessLoading = false
    await renderHq()
    const production = screen.getByRole("region", { name: "Production" })
    const tile = tileOf(within(production).getByText("Calendar"))
    expect(tile).toHaveAttribute("data-access", "unknown")
    expect(within(tile).queryByRole("link")).toBeNull()
    expect(tile.querySelector('[data-slot="lock-badge"]')).toBeNull()
    expect(within(tile).getByRole("button", { name: "About Calendar" })).toHaveAccessibleDescription(
      "Deadlines on a calendar Couldn't check your access to this page. Reload to try again."
    )
    // The menu rule needs no board access: an Editor's manager pages still lock, with their reason.
    expect(within(production).getByRole("link", { name: "Task Requests, locked" })).toBeInTheDocument()
  })
})

describe("HQ — one lime fill", () => {
  it("with no boards yet, the empty state's New board is outline: the header's stays the view's one lime fill", async () => {
    vi.mocked(getHq).mockResolvedValue(ok({ folders: [], boards: [] }))
    render(<HqView />)
    await screen.findByText(/^No boards yet/)
    const newBoard = screen.getAllByRole("button", { name: "New board" })
    expect(newBoard).toHaveLength(2)
    const limeFilled = newBoard.filter((button) => /(^|\s)bg-primary(\s|$)/.test(button.className))
    expect(limeFilled).toHaveLength(1)
  })
})
