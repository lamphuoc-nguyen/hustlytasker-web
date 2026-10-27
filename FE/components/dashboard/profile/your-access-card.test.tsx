import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { AccessDelegation, AccessPermission, AccessPermissionView, MyAccessResponse, WorkspaceRole } from "@/lib/api"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import YourAccessCard, {
  ViewScopeLine,
  accessValueWords,
  projectNamesLine,
  viewScopeText,
  yourAccessHelp,
} from "./your-access-card"

const KEYS: AccessPermission[] = [
  "VIEW_WORKLOAD",
  "VIEW_CALENDAR",
  "VIEW_ANALYTICS",
  "VIEW_MONEY",
  "EDIT_BRIEF",
  "EDIT_LINKS",
  "EDIT_CONTACTS",
]

function scope(mode: AccessPermissionView["mode"], source: AccessPermissionView["source"] = "ROLE_DEFAULT", clientIds: number[] = []): AccessPermissionView {
  return { mode, clientIds, source }
}

/** The server's role defaults (AccessResolver rule 5), then any override. */
function access(
  role: WorkspaceRole,
  overrides: Partial<Record<AccessPermission, AccessPermissionView>> = {},
  extra: Partial<MyAccessResponse> = {}
): MyAccessResponse {
  const permissions = {} as Record<AccessPermission, AccessPermissionView>
  for (const key of KEYS) {
    const view = key.startsWith("VIEW_") && key !== "VIEW_MONEY"
    permissions[key] = role === "OWNER" ? scope("WORKSPACE") : view ? scope("OWN") : scope("OFF")
  }
  return {
    role,
    businessRole: role === "OWNER" ? "OWNER" : role === "ADMIN" ? "SUPERVISOR" : "EDITOR",
    permissions: { ...permissions, ...overrides },
    managedProjectIds: [],
    delegation: null,
    ...extra,
  }
}

function node(id: number, name: string, parentId: number | null = null): ClientNode {
  return { id, name, parentId, brandFolderId: null, children: [], raw: {} as ClientNode["raw"] }
}

const TREE = new Map<number, ClientNode>([
  [10, node(10, "Ronda")],
  [11, node(11, "September campaign", 10)],
  [20, node(20, "Lumen")],
  [30, node(30, "Kite")],
  [40, node(40, "Orbit")],
])

const ws = {
  workspaceId: "ws-1" as string | null,
  access: null as MyAccessResponse | null,
  accessLoading: false,
}
const refreshAccess = vi.fn()

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    workspaceId: ws.workspaceId,
    workspaces: [{ id: "ws-1", name: "Tháng 9/2026" }],
    access: ws.access,
    accessLoading: ws.accessLoading,
    refreshAccess,
  }),
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ byId: TREE }) }))

beforeEach(() => {
  ws.workspaceId = "ws-1"
  ws.access = null
  ws.accessLoading = false
  refreshAccess.mockReset()
})

/** The value (and its detail line) the card prints for one row label. */
function row(label: string) {
  const term = screen.getByText(label, { selector: "dt" })
  return term.parentElement!.querySelector("dd")!
}

describe("viewScopeText — the one scope line of Workload, Calendar and Analytics (AUDIT 2.9)", () => {
  it("says what each scope the API sent covers", () => {
    expect(viewScopeText(access("OWNER"), "WORKLOAD")).toBe("Your access covers the whole folder")
    expect(viewScopeText(access("ADMIN", { VIEW_CALENDAR: scope("PROJECTS", "ROLE_DEFAULT", [10, 11]) }, { managedProjectIds: [10] }), "CALENDAR")).toBe(
      "Showing only your managed projects"
    )
    expect(viewScopeText(access("MEMBER", { VIEW_ANALYTICS: scope("PROJECTS", "OWNER", [20]) }), "ANALYTICS")).toBe(
      "Showing only your selected projects"
    )
    expect(viewScopeText(access("MEMBER"), "WORKLOAD")).toBe("Showing only your own tasks")
    expect(viewScopeText(access("MEMBER", { VIEW_WORKLOAD: scope("OWN", "DELEGATED", [20]) }), "WORKLOAD")).toBe(
      "Showing only your own tasks in the selected projects"
    )
  })

  it("a Supervisor on the role default with no managed project: own tasks, and says why", () => {
    expect(viewScopeText(access("ADMIN"), "ANALYTICS")).toBe("Showing only your own tasks: no managed projects set")
    // Managed projects stored but all gone (the server falls back to own tasks): no false "none set".
    expect(viewScopeText(access("ADMIN", {}, { managedProjectIds: [99] }), "ANALYTICS")).toBe("Showing only your own tasks")
    // Own tasks set on purpose by the Owner: not the default, so no reason about managed projects.
    expect(viewScopeText(access("ADMIN", { VIEW_ANALYTICS: scope("OWN", "OWNER") }), "ANALYTICS")).toBe("Showing only your own tasks")
    // An Editor has no managed projects to speak of.
    expect(viewScopeText(access("MEMBER"), "ANALYTICS")).toBe("Showing only your own tasks")
  })

  it("says nothing while the access isn't known, or for a view that is off (its gate speaks)", () => {
    expect(viewScopeText(null, "WORKLOAD")).toBeNull()
    expect(viewScopeText(undefined, "CALENDAR")).toBeNull()
    expect(viewScopeText(access("MEMBER", { VIEW_CALENDAR: scope("OFF", "OWNER") }), "CALENDAR")).toBeNull()
  })

  it("ViewScopeLine prints the line at 12 px meta, or nothing", () => {
    const { container, rerender } = render(<ViewScopeLine access={access("ADMIN")} view="WORKLOAD" />)
    const line = screen.getByText("Showing only your own tasks: no managed projects set")
    expect(line).toHaveClass("type-meta", "text-muted-foreground")
    rerender(<ViewScopeLine access={null} view="WORKLOAD" />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe("projectNamesLine", () => {
  it("names the top of each branch, a lone sub-project with its parent, at most three, then +N more", () => {
    expect(projectNamesLine([10, 11], TREE)).toBe("Ronda")
    expect(projectNamesLine([11], TREE)).toBe("Ronda / September campaign")
    expect(projectNamesLine([10, 20, 30, 40], TREE)).toBe("Ronda, Lumen, Kite +1 more")
    // Projects the caller's tree doesn't hold are counted, never named.
    expect(projectNamesLine([20, 777], TREE)).toBe("Lumen +1 more")
    expect(projectNamesLine([777, 778], TREE)).toBe("2 projects")
    expect(projectNamesLine([], TREE)).toBeNull()
  })
})

describe("YourAccessCard (Profile)", () => {
  it("an Editor reads their own Workload, Calendar, Analytics and Money scope, with their role in the folder", () => {
    ws.access = access("MEMBER", { VIEW_ANALYTICS: scope("OFF", "OWNER") })
    render(<YourAccessCard />)

    expect(screen.getByText("Your access")).toBeInTheDocument()
    expect(screen.getByText("Editor · Tháng 9/2026")).toBeInTheDocument()
    expect(row("Workload")).toHaveTextContent("Own tasks")
    expect(row("Calendar")).toHaveTextContent("Own tasks")
    expect(row("Analytics")).toHaveTextContent("Off")
    expect(row("Money")).toHaveTextContent("Off")
    expect(row("Edit Brief")).toHaveTextContent("Off")
    expect(row("Edit Links")).toHaveTextContent("Off")
    expect(row("Edit Client contacts")).toHaveTextContent("Off")
    // Nothing a Supervisor has.
    expect(screen.queryByRole("region", { name: "Managing" })).not.toBeInTheDocument()
    expect(screen.queryByText("Managed projects", { selector: "dt" })).not.toBeInTheDocument()
  })

  it("a Supervisor with no managed project reads why their views show only their own tasks", () => {
    ws.access = access("ADMIN")
    render(<YourAccessCard />)
    expect(screen.getByText("Supervisor · Tháng 9/2026")).toBeInTheDocument()
    expect(row("Analytics")).toHaveTextContent("Own tasks · no managed projects set")
    expect(row("Managed projects")).toHaveTextContent("None set")
    expect(screen.getByRole("button", { name: "About Your access" })).toHaveAccessibleDescription(
      yourAccessHelp(ws.access, "Tháng 9/2026").join(" ")
    )
    expect(yourAccessHelp(ws.access, "Tháng 9/2026")).toContain(
      "Where nothing is set for you, a Supervisor's views cover their managed projects, or only their own tasks when none are set. Money and edits are then off."
    )
  })

  it("names listed and managed projects, and what a Supervisor may grant", () => {
    const delegation: AccessDelegation = {
      id: "d-1",
      allowedPermissions: ["VIEW_WORKLOAD", "EDIT_LINKS"],
      maxMode: "PROJECTS",
      clientIds: [20],
      allEditors: false,
      editorUserIds: ["u-1", "u-2"],
      grantedById: "u-owner",
      updatedAt: null,
    }
    ws.access = access(
      "ADMIN",
      {
        VIEW_WORKLOAD: scope("PROJECTS", "ROLE_DEFAULT", [10, 11]),
        VIEW_MONEY: scope("PROJECTS", "OWNER", [20, 30]),
        EDIT_BRIEF: scope("WORKSPACE", "OWNER"),
      },
      { managedProjectIds: [10], delegation }
    )
    render(<YourAccessCard />)

    expect(row("Workload")).toHaveTextContent("Managed projects")
    expect(row("Workload")).toHaveTextContent("Ronda")
    expect(row("Money")).toHaveTextContent("Selected projects")
    expect(row("Money")).toHaveTextContent("Lumen, Kite")
    expect(row("Edit Brief")).toHaveTextContent("Whole folder")
    expect(row("Managed projects")).toHaveTextContent("1 set")
    expect(row("Managed projects")).toHaveTextContent("Ronda")
    expect(row("May grant Editors")).toHaveTextContent("Workload, Edit Links")
    expect(row("May grant Editors")).toHaveTextContent("Up to Selected projects · Lumen · 2 Editors")
  })

  it("the folder's Owner reads the whole folder everywhere", () => {
    ws.access = access("OWNER")
    render(<YourAccessCard />)
    expect(screen.getByText("Owner · Tháng 9/2026")).toBeInTheDocument()
    for (const label of ["Workload", "Calendar", "Analytics", "Money", "Edit Brief", "Edit Links", "Edit Client contacts"]) {
      expect(row(label)).toHaveTextContent("Whole folder")
    }
    expect(yourAccessHelp(ws.access, "Tháng 9/2026")).toContain("As the folder's Owner, every key here covers the whole folder.")
  })

  it("prints only the keys the API sent (D1: no list of its own)", () => {
    const partial = access("MEMBER")
    delete (partial.permissions as Partial<Record<AccessPermission, AccessPermissionView>>).EDIT_CONTACTS
    ws.access = partial
    render(<YourAccessCard />)
    expect(screen.queryByText("Edit Client contacts")).not.toBeInTheDocument()
    expect(screen.getAllByRole("definition")).toHaveLength(6)
  })

  it("keeps the explanation behind its one (?) and the values in view", () => {
    ws.access = access("MEMBER")
    render(<YourAccessCard />)
    const help = yourAccessHelp(ws.access, "Tháng 9/2026")
    expect(help[0]).toBe("What you can see and change in Tháng 9/2026, the folder you have open. Switch folders to see another one's.")
    expect(screen.getAllByRole("button", { name: /^About/ })).toHaveLength(1)
    // The sentences live only in the tip's hidden description; the card face shows values.
    expect(screen.getByText(help.join(" "))).not.toBeVisible()
  })

  it("shows a skeleton while the access loads, never a guess", () => {
    ws.accessLoading = true
    const { container } = render(<YourAccessCard />)
    expect(container.querySelector("[aria-busy=true]")).not.toBeNull()
    expect(screen.queryByRole("definition")).not.toBeInTheDocument()
    expect(screen.queryByText(/· Tháng 9\/2026/)).not.toBeInTheDocument()
  })

  it("says when the access couldn't be read, with Retry", () => {
    render(<YourAccessCard />)
    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Couldn't load your access.")
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }))
    expect(refreshAccess).toHaveBeenCalledTimes(1)
  })

  it("isn't shown without an open folder", () => {
    ws.workspaceId = null
    const { container } = render(<YourAccessCard />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe("accessValueWords", () => {
  it("uses the card's words per mode", () => {
    const editor = access("MEMBER")
    expect(accessValueWords(editor, scope("OFF"))).toBe("Off")
    expect(accessValueWords(editor, scope("OWN"))).toBe("Own tasks")
    expect(accessValueWords(editor, scope("OWN", "DELEGATED", [20]))).toBe("Own tasks in the selected projects")
    expect(accessValueWords(editor, scope("PROJECTS", "OWNER", [20]))).toBe("Selected projects")
    expect(accessValueWords(access("ADMIN"), scope("PROJECTS", "ROLE_DEFAULT", [10]))).toBe("Managed projects")
    expect(accessValueWords(editor, scope("WORKSPACE", "OWNER"))).toBe("Whole folder")
  })
})
