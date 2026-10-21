import {
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  FolderOpen,
  Gauge,
  Inbox,
  KanbanSquare,
  MailPlus,
  ScrollText,
  Settings2,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react"

import type { ShellNavItem } from "@/components/shell/app-sidebar"
import { canSeeMoney, canSeeView, type AccessView } from "@/lib/access"
import type { MyAccessResponse } from "@/lib/api"
import type { PayrollReadAccess } from "@/lib/payroll-access"

/**
 * HQ's two page groups (owner decision D5): Production (Global View, Task Requests, Brands, Files, Calendar) is always
 * open; Admin holds the rest and starts collapsed for everyone but the agency's Owner.
 */
export type NavGroup = "production" | "admin"

/**
 * A page's own check beyond the menu rule, copied from its route (PLAN §5 WP2.C: `canSeeView`/`canSeeMoney` for view
 * pages). It opens when any listed view is on for the caller (`ScopedViewGate`), or — with `money` — when the caller
 * sees Money on the whole folder and manages the folder or the agency (Reports' Finance and Monthly rank tabs,
 * `components/dashboard/reports/reports-view.tsx`).
 */
export interface PageGate {
  views: AccessView[]
  money?: boolean
}

/**
 * The workspace's back-office pages — once the HQ panel's list, now the tiles on the HQ page (Timeliner's HQ has no
 * side panel). One list, one visibility rule, for every place that links to them.
 */
export interface NavItem extends ShellNavItem {
  /** Hidden from restricted accounts (everything except UserRole.ADMIN). */
  fullAccessOnly?: boolean
  /**
   * Also visible to the OWNER/ADMIN of the active *workspace*, even on a non-ADMIN account — for a page whose backend
   * authorizes by WorkspaceRole rather than the global UserRole.
   */
  workspaceManagerAllowed?: boolean
  /** Also visible to the OWNER/ADMIN of the active *team* (ProfileRole), for pages guarded at team level. */
  teamAdminAllowed?: boolean
  /** One line on the HQ page's tile. */
  hint?: string
  /** HQ group (D5). Unset reads as "admin". */
  group?: NavGroup
  /** The page's own access check (see {@link PageGate}); only {@link pageAccess} reads it. */
  gate?: PageGate
  /** The Salary route: a non-reader gets My pay there (D2), so the entry becomes "My pay" instead of a lock. */
  payroll?: boolean
  /** One more true sentence for the locked tip, when the page is also reached some other way. */
  lockedNote?: string
}

export const TASK_REQUESTS_HREF = "/dashboard/task-requests"
export const FILES_HREF = "/dashboard/files"

export const workspaceNav: NavItem[] = [
  {
    label: "Global View",
    href: "/dashboard/tasks",
    icon: KanbanSquare,
    hint: "Every task, stage by stage",
    group: "production",
  },
  // Every client-request endpoint is guarded WorkspaceRole ADMIN+ server-side.
  {
    label: "Task Requests",
    href: TASK_REQUESTS_HREF,
    icon: Inbox,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "What clients asked for",
    group: "production",
  },
  {
    label: "Members",
    href: "/dashboard/members",
    icon: Users,
    hint: "Who's in this folder and their roles",
    group: "admin",
  },
  // The page itself is `ScopedViewGate view="WORKLOAD"`. No role flag: who may open it is the person's Workload access
  // (D1/D2), so an Editor with Own tasks opens it and sees only their own work, as the page already allows.
  {
    label: "Workload",
    href: "/dashboard/team-performance",
    icon: Gauge,
    hint: "Output, on-time rate, revisions",
    group: "admin",
    gate: { views: ["WORKLOAD"] },
  },
  {
    label: "Invitations",
    href: "/dashboard/invitations",
    icon: MailPlus,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Invite editors and managers",
    group: "admin",
  },
  // The route (`components/dashboard/my-pay/salary-route.tsx`) shows the full Salary page to every payroll reader
  // (agency OWNER/ADMIN with Money on the whole folder, `canReadPayroll`), read-only for one who isn't a Supervisor or
  // Owner of the folder (CO-40 B); everyone else gets their own pay there (My pay, D2). `pageAccess` follows that rule
  // alone for this entry (open or "My pay"); the menu flags below are not read for it.
  {
    label: "Salary",
    href: "/dashboard/salary",
    icon: Wallet,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Payroll by period",
    group: "admin",
    payroll: true,
  },
  {
    label: "Brands",
    href: "/dashboard/clients",
    icon: Building2,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Clients, approvers and portal access",
    group: "production",
  },
  // The route opens for every member (an editor reads the files of their own tasks, from "Files" in the rail); this
  // entry is the manager's view of every file and keeps its manager rule (it also decides who sees Trash).
  {
    label: "Files",
    href: FILES_HREF,
    icon: FolderOpen,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Every file, brand by brand",
    group: "production",
    lockedNote: "Your own files open from Files in the navigation.",
  },
  // No role flag (D1/D2): the Production tab follows Analytics access, Finance and the monthly rank follow Money (see
  // `reports-view.tsx`), and `gate` says the same for the tile.
  {
    label: "Reports & analytics",
    href: "/dashboard/reports",
    icon: BarChart3,
    hint: "Production, finance and the monthly rank",
    group: "admin",
    gate: { views: ["ANALYTICS"], money: true },
  },
]

export const supportNav: NavItem[] = [
  // The page itself is `ScopedViewGate view="CALENDAR"`.
  {
    label: "Calendar",
    href: "/dashboard/calendar",
    icon: CalendarClock,
    hint: "Deadlines on a calendar",
    group: "production",
    gate: { views: ["CALENDAR"] },
  },
  // Everyone sets their own; the folder's Owners and Supervisors also see everyone's week.
  {
    label: "Availability",
    href: "/dashboard/availability",
    icon: CalendarCheck,
    hint: "Who's free this week",
    group: "admin",
  },
  {
    label: "Folder settings",
    href: "/dashboard/settings/workspace",
    icon: Settings2,
    hint: "Workflow, permissions and portal for this folder",
    group: "admin",
  },
  // Any member can view the agency's settings; only its Owner can change them.
  {
    label: "Agency settings",
    href: "/dashboard/settings/team",
    icon: UsersRound,
    hint: "The agency's name, logo and banner",
    group: "admin",
  },
  // Agency OWNER/ADMIN read the agency's log; folder OWNER/ADMIN read their folder's (both guarded server-side).
  {
    label: "Activity log",
    href: "/dashboard/audit-log",
    icon: ScrollText,
    fullAccessOnly: true,
    teamAdminAllowed: true,
    workspaceManagerAllowed: true,
    hint: "Who changed what",
    group: "admin",
  },
  {
    label: "Plans & Billing",
    href: "/dashboard/settings/billing",
    icon: CreditCard,
    hint: "Plan, invoices and storage",
    group: "admin",
  },
]

export function isNavVisible(
  item: NavItem,
  who: { hasFullAccess: boolean; canManageWorkspace: boolean; isTeamAdmin: boolean }
) {
  return (
    who.hasFullAccess ||
    !item.fullAccessOnly ||
    (!!item.workspaceManagerAllowed && who.canManageWorkspace) ||
    (!!item.teamAdminAllowed && who.isTeamAdmin)
  )
}

/** Every page entry of the menus, in menu order. */
export const allNavItems: NavItem[] = [...workspaceNav, ...supportNav]

/** The entries of one HQ group (D5), in menu order: Production reads Global View, Task Requests, Brands, Files, Calendar. */
export function navItemsInGroup(group: NavGroup, items: NavItem[] = allNavItems): NavItem[] {
  return items.filter((item) => (item.group ?? "admin") === group)
}

// ---- Locked pages (owner decision D2) ----
// A page someone may not open stays in its menu as a locked entry instead of disappearing, or of opening onto a
// refusal. Who may open it is read from what the API already sent — the menu rule (`isNavVisible`, unchanged), the
// caller's folder access (`canSeeView`/`canSeeMoney`) and the payroll reader rule (`canReadPayroll`). This never opens
// anything `isNavVisible` keeps shut; it only turns "hidden" into "locked" (PLAN §2.3: presentation may lock, never
// enable). The one exception is Salary, which follows its route's own reader rule (CO-40 B, owner-approved). Role words in the reasons are display text for the flags above (API mapping OWNER → Owner, ADMIN →
// Supervisor); the page still refuses a direct URL and the server is unchanged.

/** What one viewer gets from one page entry. */
export type PageAccess =
  | { kind: "open" }
  /** The Salary entry for a non-reader: the same route shows their own pay (D2), never a lock. */
  | { kind: "myPay" }
  /** `reason` is one sentence ("Locked: open to …"); `askNames` are display names, possibly none. */
  | { kind: "locked"; reason: string; askNames: string[] }
  /** Not known yet (account or folder access still loading, or unreadable): show no lock, no reason, no link. */
  | { kind: "unknown" }

export interface PageViewer {
  /** UserRole.ADMIN; "unknown" while the account is still loading. */
  hasFullAccess: boolean | "unknown"
  /** OWNER/ADMIN of the active folder (`canManageWorkspace(workspaceRole)`). */
  canManageWorkspace: boolean
  /** OWNER/ADMIN of the agency (`profile.role`). */
  isTeamAdmin: boolean
  /** The caller's access on the active folder (`GET …/me/access`); null or undefined while not known. */
  access: MyAccessResponse | null | undefined
  /** `canReadPayroll(...)` (WP0.7). */
  payrollReader: PayrollReadAccess
  /** The active folder's name, for the reason ("… of Tháng 9/2026"); "this folder" when not known. */
  boardName?: string | null
  /** Who to ask: the folder's Owners by display name (the viewer left out). Display only; may be empty. */
  askNames?: string[]
}

export const MY_PAY_LABEL = "My pay"
export const MY_PAY_HINT = "Your own pay by period, the tasks behind it and your payments"

/** The access keys by the names Folder settings gives them (`components/dashboard/settings/member-permissions-panel.tsx`). */
const VIEW_WORDS: Record<AccessView, string> = { WORKLOAD: "Workload", CALENDAR: "Calendar", ANALYTICS: "Analytics" }

/** "A", "A or B", "A, B or C". */
export function joinWithOr(words: string[]): string {
  if (words.length <= 1) return words[0] ?? ""
  return `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`
}

function folderOf(who: PageViewer): string {
  return who.boardName?.trim() || "this folder"
}

/** The menu rule in words — the same flags `isNavVisible` reads (WorkspaceRole OWNER/ADMIN = Owner/Supervisor). */
function roleReason(item: NavItem, who: PageViewer): string {
  const folder = item.workspaceManagerAllowed ? `the Owners and Supervisors of ${folderOf(who)}` : null
  const agency = item.teamAdminAllowed ? "agency Owners and Admins" : null
  if (folder && agency) return `Locked: open to ${folder}, and to ${agency}.`
  if (folder || agency) return `Locked: open to ${folder ?? agency}.`
  return "Locked: not open on your account."
}

/**
 * The page's own check in words. With `money`, the second way in is Money access on the whole folder for someone who
 * manages the folder (Owner, Supervisor) or the agency (Owner, Admin) — what Reports' Finance and Monthly rank check.
 * "On the whole folder" matters: Money on selected projects or own tasks doesn't open it (`canSeeMoney` without a
 * project = WORKSPACE only), so a Supervisor with project-level Money must not read the reason as already met.
 */
function gateReason(gate: PageGate, who: PageViewer): string {
  const views = `Locked: open to people with ${joinWithOr(gate.views.map((view) => VIEW_WORDS[view]))} access on ${folderOf(who)}`
  return gate.money
    ? `${views}, and to its Owners and Supervisors or agency Owners and Admins with Money access on the whole folder.`
    : `${views}.`
}

function gateOpens(gate: PageGate, who: PageViewer): boolean | "unknown" {
  if (!who.access) return "unknown"
  if (gate.views.some((view) => canSeeView(who.access, view))) return true
  return !!gate.money && canSeeMoney(who.access) && (who.canManageWorkspace || who.isTeamAdmin)
}

const OPEN: PageAccess = { kind: "open" }
const UNKNOWN: PageAccess = { kind: "unknown" }

/**
 * Open, My pay, locked or not known yet — for one page entry and one viewer (PLAN §5 WP2.C). Inputs:
 * - `isNavVisible` (unchanged): a page it hides is locked, with the menu rule as the reason;
 * - the page's `gate` (`canSeeView`/`canSeeMoney`, as its route checks): off → locked, with the access key as the reason;
 * - `canReadPayroll` for Salary, which follows its route alone: a reader opens it, a non-reader gets My pay. CO-40 B
 *   (the owner-approved page-gate change) dropped the route's `AdminOnlyGate allowWorkspaceManager`: a reader who isn't
 *   a Supervisor or Owner of the folder gets the page read-only (`salary-route.tsx`), so the menu rule isn't read here.
 */
export function pageAccess(item: NavItem, who: PageViewer): PageAccess {
  if (item.payroll) {
    if (who.payrollReader === "unknown") return UNKNOWN
    return who.payrollReader ? OPEN : { kind: "myPay" }
  }
  // isNavVisible with full access on is always true, so only the restricted answer can lock.
  const restricted = { hasFullAccess: false, canManageWorkspace: who.canManageWorkspace, isTeamAdmin: who.isTeamAdmin }
  if (!isNavVisible(item, restricted)) {
    if (who.hasFullAccess === "unknown") return UNKNOWN
    if (!who.hasFullAccess) return { kind: "locked", reason: roleReason(item, who), askNames: who.askNames ?? [] }
  }
  if (item.gate) {
    const opens = gateOpens(item.gate, who)
    if (opens === "unknown") return UNKNOWN
    if (!opens) return { kind: "locked", reason: gateReason(item.gate, who), askNames: who.askNames ?? [] }
  }
  return OPEN
}

/** The locked entry's tip line: "Locked: open to <who>. <note> Ask <names>." */
export function lockedSentence(item: NavItem, access: Extract<PageAccess, { kind: "locked" }>): string {
  return [access.reason, item.lockedNote, access.askNames.length > 0 ? `Ask ${joinWithOr(access.askNames)}.` : null]
    .filter((part): part is string => !!part)
    .join(" ")
}
