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

/**
 * The workspace's back-office pages — once the HQ panel's list, now the "Back office" tiles on the HQ page (Timeliner's
 * HQ has no side panel). One list, one visibility rule, for every place that links to them.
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
}

export const TASK_REQUESTS_HREF = "/dashboard/task-requests"
export const FILES_HREF = "/dashboard/files"

export const workspaceNav: NavItem[] = [
  { label: "Task Board", href: "/dashboard/tasks", icon: KanbanSquare, hint: "Every task, stage by stage" },
  // Every client-request endpoint is guarded WorkspaceRole ADMIN+ server-side.
  {
    label: "Task Requests",
    href: TASK_REQUESTS_HREF,
    icon: Inbox,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "What clients asked for",
  },
  { label: "Team Members", href: "/dashboard/members", icon: Users, hint: "Who's on the team and their roles" },
  {
    label: "Team Performance",
    href: "/dashboard/team-performance",
    icon: Gauge,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Output, on-time rate, revisions",
  },
  {
    label: "Invitations",
    href: "/dashboard/invitations",
    icon: MailPlus,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Invite editors and managers",
  },
  // Payroll's own data read is guarded Profile-ADMIN+ server-side (a separate hierarchy from WorkspaceRole) — a
  // workspace OWNER/ADMIN who isn't also a Profile admin still hits a permission error opening it.
  {
    label: "Salary",
    href: "/dashboard/salary",
    icon: Wallet,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Payroll by period",
  },
  {
    label: "Brands",
    href: "/dashboard/clients",
    icon: Building2,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Clients, approvers and portal access",
  },
  {
    label: "Files",
    href: FILES_HREF,
    icon: FolderOpen,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Storage Management",
  },
  {
    label: "Reports & Analytics",
    href: "/dashboard/reports",
    icon: BarChart3,
    fullAccessOnly: true,
    workspaceManagerAllowed: true,
    hint: "Production, finance and the monthly rank",
  },
]

export const supportNav: NavItem[] = [
  { label: "Calendar", href: "/dashboard/calendar", icon: CalendarClock, hint: "Deadlines on a calendar" },
  // Everyone sets their own; workspace admins also see the team's week.
  { label: "Availability", href: "/dashboard/availability", icon: CalendarCheck, hint: "Who's free this week" },
  { label: "Workspace", href: "/dashboard/settings/workspace", icon: Settings2, hint: "Workspace settings" },
  // Any member can view the team's settings; only its owner can change them.
  { label: "Team", href: "/dashboard/settings/team", icon: UsersRound, hint: "Agency settings and policies" },
  // Team OWNER/ADMIN read the team's log; workspace OWNER/ADMIN read their workspace's (both guarded server-side).
  {
    label: "Audit log",
    href: "/dashboard/audit-log",
    icon: ScrollText,
    fullAccessOnly: true,
    teamAdminAllowed: true,
    workspaceManagerAllowed: true,
    hint: "Who changed what",
  },
  { label: "Billing", href: "/dashboard/settings/billing", icon: CreditCard, hint: "Plan, invoices and storage" },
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
