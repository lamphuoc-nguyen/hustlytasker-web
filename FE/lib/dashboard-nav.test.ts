import { describe, expect, it } from "vitest"

import type { AccessMode, AccessPermission, MyAccessResponse } from "@/lib/api"
import {
  allNavItems,
  isNavVisible,
  joinWithOr,
  lockedSentence,
  navItemsInGroup,
  pageAccess,
  supportNav,
  workspaceNav,
  type NavItem,
  type PageAccess,
  type PageViewer,
} from "./dashboard-nav"

/**
 * WP2.C `pageAccess` (PLAN §5, owner decisions D1/D2/D5): every page entry is open, locked (with a reason), My pay
 * (Salary for a non-reader) or not known yet — read only from the menu rule (`isNavVisible`, unchanged), the board
 * access (`canSeeView`/`canSeeMoney`) and the payroll reader rule. It may lock; it may never open what those keep shut.
 * Salary is the one exception, approved by the owner (CO-40 B): it follows its route's reader rule alone.
 */

type Modes = Partial<Record<AccessPermission, AccessMode>>

function access(modes: Modes): MyAccessResponse {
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

function viewer(overrides: Partial<PageViewer>): PageViewer {
  return {
    hasFullAccess: false,
    canManageWorkspace: false,
    isTeamAdmin: false,
    access: access({}),
    payrollReader: false,
    boardName: "Tháng 9/2026",
    askNames: [],
    ...overrides,
  }
}

function item(label: string): NavItem {
  const found = allNavItems.find((entry) => entry.label === label)
  if (!found) throw new Error(`No nav item "${label}"`)
  return found
}

function kinds(who: PageViewer): Record<string, PageAccess["kind"]> {
  return Object.fromEntries(allNavItems.map((entry) => [entry.label, pageAccess(entry, who).kind]))
}

function lockedReason(label: string, who: PageViewer): string {
  const result = pageAccess(item(label), who)
  if (result.kind !== "locked") throw new Error(`${label} is ${result.kind}, not locked`)
  return result.reason
}

describe("HQ groups (D5)", () => {
  it("Production holds Global View, Task Requests, Brands, Files and Calendar, in that order", () => {
    expect(navItemsInGroup("production").map((entry) => entry.label)).toEqual([
      "Global View",
      "Task Requests",
      "Brands",
      "Files",
      "Calendar",
    ])
  })

  it("Admin holds every other page; no page is in both or in neither", () => {
    const admin = navItemsInGroup("admin").map((entry) => entry.label)
    expect(admin).toEqual([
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
    expect(admin.length + navItemsInGroup("production").length).toBe(allNavItems.length)
    expect(allNavItems).toEqual([...workspaceNav, ...supportNav])
    for (const entry of allNavItems) expect(entry.group).toMatch(/^(production|admin)$/)
  })
})

describe("pageAccess — the viewer matrix", () => {
  it("a full-access agency Owner who manages the board and has every view opens every page (Salary included)", () => {
    const who = viewer({
      hasFullAccess: true,
      canManageWorkspace: true,
      isTeamAdmin: true,
      access: ALL_ON,
      payrollReader: true,
    })
    expect(new Set(Object.values(kinds(who)))).toEqual(new Set(["open"]))
  })

  it("the board's Owner on an ordinary account opens the manager pages, and Salary when a payroll reader", () => {
    const who = viewer({ canManageWorkspace: true, isTeamAdmin: true, access: ALL_ON, payrollReader: true })
    expect(new Set(Object.values(kinds(who)))).toEqual(new Set(["open"]))
  })

  it("an Editor: the manager pages lock with the menu rule, Salary is My pay, the rest stays open", () => {
    // Workload and Reports follow access (BUG-S1-007/008): this Editor has Calendar only, so both lock by access.
    const who = viewer({ access: access({ VIEW_CALENDAR: "OWN" }), askNames: ["Minh"] })
    expect(kinds(who)).toEqual({
      "Global View": "open",
      "Task Requests": "locked",
      "Members": "open",
      "Workload": "locked",
      Invitations: "locked",
      Salary: "myPay",
      Brands: "locked",
      Files: "locked",
      "Reports & analytics": "locked",
      Calendar: "open",
      Availability: "open",
      "Folder settings": "open",
      "Agency settings": "open",
      "Activity log": "locked",
      "Plans & Billing": "open",
    })
    expect(lockedReason("Task Requests", who)).toBe("Locked: open to the Owners and Supervisors of Tháng 9/2026.")
    expect(lockedReason("Activity log", who)).toBe(
      "Locked: open to the Owners and Supervisors of Tháng 9/2026, and to agency Owners and Admins."
    )
    expect(pageAccess(item("Brands"), who)).toEqual({
      kind: "locked",
      reason: "Locked: open to the Owners and Supervisors of Tháng 9/2026.",
      askNames: ["Minh"],
    })
  })

  it("a view page locks on the board access, with the access key's name as the reason", () => {
    const who = viewer({ access: access({ VIEW_CALENDAR: "OFF" }) })
    expect(lockedReason("Calendar", who)).toBe("Locked: open to people with Calendar access on Tháng 9/2026.")

    // OWN, PROJECTS and WORKSPACE all open a view (ScopedViewGate).
    for (const mode of ["OWN", "PROJECTS", "WORKSPACE"] as const) {
      expect(pageAccess(item("Calendar"), viewer({ access: access({ VIEW_CALENDAR: mode }) })).kind).toBe("open")
    }
  })

  it("a Supervisor without Workload locks Workload; Money opens Reports for a board manager", () => {
    const who = viewer({ canManageWorkspace: true, access: access({ VIEW_MONEY: "WORKSPACE" }) })
    expect(lockedReason("Workload", who)).toBe("Locked: open to people with Workload access on Tháng 9/2026.")
    expect(pageAccess(item("Reports & analytics"), who).kind).toBe("open")
    // Not an agency admin: never a payroll reader, so My pay — even with Money.
    expect(pageAccess(item("Salary"), who).kind).toBe("myPay")
  })

  it("Reports locks without Analytics and without Money-as-a-manager, and says both ways in", () => {
    // Money on selected projects is Money access, but not on the whole board: the reason must say which one opens it.
    for (const money of ["OWN", "PROJECTS"] as const) {
      const who = viewer({ canManageWorkspace: true, access: access({ VIEW_MONEY: money }) })
      expect(lockedReason("Reports & analytics", who)).toBe(
        "Locked: open to people with Analytics access on Tháng 9/2026, and to its Owners and Supervisors or agency " +
          "Owners and Admins with Money access on the whole folder."
      )
    }
    // Analytics alone opens it.
    expect(
      pageAccess(item("Reports & analytics"), viewer({ canManageWorkspace: true, access: access({ VIEW_ANALYTICS: "OWN" }) }))
        .kind
    ).toBe("open")
  })

  it("an agency Admin with Money who doesn't manage the folder is a payroll reader: Salary opens (read-only, CO-40 B)", () => {
    const who = viewer({ isTeamAdmin: true, access: access({ VIEW_MONEY: "WORKSPACE" }), payrollReader: true })
    // The route opens the full Salary page read-only for this reader (salary-route.tsx), so no menu locks it.
    expect(pageAccess(item("Salary"), who)).toEqual({ kind: "open" })
    expect(pageAccess(item("Salary"), { ...who, hasFullAccess: "unknown" }).kind).toBe("open")
    expect(pageAccess(item("Activity log"), who).kind).toBe("open")
    // The page's Finance and Monthly rank tabs open for this reader (reports-view.tsx), so the tile opens too.
    expect(pageAccess(item("Reports & analytics"), who).kind).toBe("open")
  })

  it("Workload and Reports follow the person's access, not their role (BUG-S1-007/008)", () => {
    // An Editor with Own tasks on Workload and Analytics: both tiles open, as their routes already do.
    const editor = viewer({ access: access({ VIEW_WORKLOAD: "OWN", VIEW_ANALYTICS: "OWN", VIEW_CALENDAR: "OWN" }) })
    expect(pageAccess(item("Workload"), editor).kind).toBe("open")
    expect(pageAccess(item("Reports & analytics"), editor).kind).toBe("open")
    // Switch the access off and the tile locks, for the access key's reason: no role sentence.
    const off = viewer({ access: access({ VIEW_WORKLOAD: "OFF", VIEW_ANALYTICS: "OFF", VIEW_CALENDAR: "OWN" }), askNames: ["Minh"] })
    expect(lockedReason("Workload", off)).toBe("Locked: open to people with Workload access on Tháng 9/2026.")
    expect(pageAccess(item("Reports & analytics"), off).kind).toBe("locked")
    // The others keep their role rule.
    expect(pageAccess(item("Task Requests"), editor).kind).toBe("locked")
    expect(pageAccess(item("Brands"), editor).kind).toBe("locked")
  })

  it("says \"this folder\" when the folder's name isn't known", () => {
    expect(lockedReason("Invitations", viewer({ boardName: null }))).toBe(
      "Locked: open to the Owners and Supervisors of this folder."
    )
  })

  it("not known yet is neither open nor locked: account loading, board access loading, payroll undecided", () => {
    const loading = viewer({ hasFullAccess: "unknown", access: null, payrollReader: "unknown" })
    const result = kinds(loading)
    // Pages with no rule at all are open right away.
    for (const label of ["Global View", "Members", "Availability", "Folder settings", "Agency settings", "Plans & Billing"]) {
      expect(result[label]).toBe("open")
    }
    for (const label of ["Task Requests", "Invitations", "Brands", "Files", "Activity log", "Salary"]) {
      expect(result[label]).toBe("unknown")
    }
    // A full-access account still waits for the board access before a view page opens or locks.
    const fullAccess = viewer({ hasFullAccess: true, access: undefined, payrollReader: false })
    expect(pageAccess(item("Calendar"), fullAccess).kind).toBe("unknown")
    expect(pageAccess(item("Workload"), fullAccess).kind).toBe("unknown")
    expect(pageAccess(item("Brands"), fullAccess).kind).toBe("open")
  })
})

describe("pageAccess never opens what the menu rule or the page's own check keeps shut (D1)", () => {
  const BOOLS = [true, false]
  const MODES: AccessMode[] = ["OFF", "OWN", "PROJECTS", "WORKSPACE"]

  it("for every page × account × board role × agency role × view and Money mode", () => {
    let checked = 0
    for (const entry of allNavItems) {
      for (const hasFullAccess of BOOLS) {
        for (const canManageWorkspace of BOOLS) {
          for (const isTeamAdmin of BOOLS) {
            for (const view of MODES) {
              for (const money of MODES) {
                const boardAccess = access({
                  VIEW_WORKLOAD: view,
                  VIEW_CALENDAR: view,
                  VIEW_ANALYTICS: view,
                  VIEW_MONEY: money,
                })
                const reader = isTeamAdmin && money === "WORKSPACE"
                const who = viewer({ hasFullAccess, canManageWorkspace, isTeamAdmin, access: boardAccess, payrollReader: reader })
                const result = pageAccess(entry, who)
                const menuOpens = isNavVisible(entry, { hasFullAccess, canManageWorkspace, isTeamAdmin })
                const viewOpens = view !== "OFF"
                const moneyOpens = money === "WORKSPACE" && (canManageWorkspace || isTeamAdmin)

                if (entry.payroll) {
                  // CO-40 B (the one owner-approved page-gate change): Salary follows its route alone — open for every
                  // payroll reader (read-only without a folder Supervisor/Owner role), My pay for everyone else.
                  expect(result.kind).toBe(reader ? "open" : "myPay")
                } else if (result.kind === "open") {
                  expect(menuOpens).toBe(true)
                  if (entry.gate) expect(viewOpens || (!!entry.gate.money && moneyOpens)).toBe(true)
                }
                // My pay only ever stands in for Salary, for a non-reader.
                if (result.kind === "myPay") expect(entry.payroll && !reader).toBe(true)
                // Known inputs never give "unknown".
                expect(result.kind).not.toBe("unknown")
                checked++
              }
            }
          }
        }
      }
    }
    expect(checked).toBe(allNavItems.length * 2 * 2 * 2 * 4 * 4)
  })
})

describe("the locked tip sentence", () => {
  it("is the reason, then the page's own note, then who to ask", () => {
    const who = viewer({ askNames: ["Minh", "Lan"] })
    const files = item("Files")
    const result = pageAccess(files, who)
    if (result.kind !== "locked") throw new Error("Files should be locked for an Editor")
    expect(lockedSentence(files, result)).toBe(
      "Locked: open to the Owners and Supervisors of Tháng 9/2026. Your own files open from Files in the navigation. Ask Minh or Lan."
    )
  })

  it("leaves out \"Ask\" when no name is known", () => {
    const brands = item("Brands")
    const result = pageAccess(brands, viewer({ askNames: [] }))
    if (result.kind !== "locked") throw new Error("Brands should be locked for an Editor")
    expect(lockedSentence(brands, result)).toBe("Locked: open to the Owners and Supervisors of Tháng 9/2026.")
  })

  it("joins names with commas and a final \"or\"", () => {
    expect(joinWithOr([])).toBe("")
    expect(joinWithOr(["A"])).toBe("A")
    expect(joinWithOr(["A", "B"])).toBe("A or B")
    expect(joinWithOr(["A", "B", "C"])).toBe("A, B or C")
  })
})
