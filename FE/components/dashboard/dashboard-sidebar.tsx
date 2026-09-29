"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Building,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Menu,
  MessagesSquare,
  Trash2,
  LayoutDashboard,
  KanbanSquare,
  Inbox,
  Users,
  MailPlus,
  MailCheck,
  Building2,
  BarChart3,
  Gauge,
  FolderOpen,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  ScrollText,
  Settings2,
  UsersRound,
  Wallet,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { BrandMark, NavLink, type ShellNavItem, type ShellNavSection } from "@/components/shell/app-sidebar"
import { SIDEBAR_TOGGLE_SHORTCUT, useSidebarMinimized } from "@/lib/hooks/use-sidebar-minimized"
import { useHoverPeek } from "@/lib/hooks/use-hover-peek"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useLastProject } from "@/lib/hooks/use-last-project"
import ShellRail, { ShellBottomBar, type RailItem } from "@/components/shell/shell-rail"
import HqBoardTree from "@/components/dashboard/hq/hq-board-tree"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import ProjectTreePanel from "@/components/dashboard/project-tree-panel"

interface NavItem extends ShellNavItem {
  /** Hidden from restricted accounts (everything except UserRole.ADMIN). */
  fullAccessOnly?: boolean
  /**
   * Also visible to the OWNER/ADMIN of the active *workspace*, even on a
   * non-ADMIN account — for a page whose backend actually authorizes by
   * WorkspaceRole rather than the global UserRole (only Invitations today;
   * the other fullAccessOnly pages are still mock-data previews with no
   * workspace-level permission model of their own).
   */
  workspaceManagerAllowed?: boolean
  /** Also visible to the OWNER/ADMIN of the active *team* (ProfileRole), for pages guarded at team level. */
  teamAdminAllowed?: boolean
}

const TASK_REQUESTS_HREF = "/dashboard/task-requests"
const FILES_HREF = "/dashboard/files"

const workspaceNav: NavItem[] = [
  { label: "Task Board", href: "/dashboard/tasks", icon: KanbanSquare },
  // Every client-request endpoint is guarded WorkspaceRole ADMIN+ server-side.
  { label: "Task Requests", href: TASK_REQUESTS_HREF, icon: Inbox, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Team Members", href: "/dashboard/members", icon: Users },
  { label: "Team Performance", href: "/dashboard/team-performance", icon: Gauge, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Invitations", href: "/dashboard/invitations", icon: MailPlus, fullAccessOnly: true, workspaceManagerAllowed: true },
  // Payroll's own data read is guarded Profile-ADMIN+ server-side (a separate
  // hierarchy from WorkspaceRole) — a workspace OWNER/ADMIN who isn't also a
  // Profile admin will still hit a permission error opening this page. Nav
  // visibility is granted anyway since that's the common case in practice.
  { label: "Salary", href: "/dashboard/salary", icon: Wallet, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Brands", href: "/dashboard/clients", icon: Building2, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Files", href: FILES_HREF, icon: FolderOpen, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Reports & Analytics", href: "/dashboard/reports", icon: BarChart3, fullAccessOnly: true, workspaceManagerAllowed: true },
]

const supportNav: NavItem[] = [
  { label: "Calendar", href: "/dashboard/calendar", icon: CalendarClock },
  // Everyone sets their own; workspace admins also see the team's week.
  { label: "Availability", href: "/dashboard/availability", icon: CalendarCheck },
  { label: "Workspace", href: "/dashboard/settings/workspace", icon: Settings2 },
  // Any member can view the team's settings; only its owner can change them.
  { label: "Team", href: "/dashboard/settings/team", icon: UsersRound },
  // Team OWNER/ADMIN read the team's log; workspace OWNER/ADMIN read their workspace's (both guarded server-side).
  {
    label: "Audit log",
    href: "/dashboard/audit-log",
    icon: ScrollText,
    fullAccessOnly: true,
    teamAdminAllowed: true,
    workspaceManagerAllowed: true,
  },
  { label: "Billing", href: "/dashboard/settings/billing", icon: CreditCard },
]

// "/dashboard" is a path prefix of every other page here, so it can't use the
// same nested-route fallback the rest of the nav relies on — that would light
// it up on every page, not just its own.
const HQ_HREF = "/dashboard/hq"
/** Velox Discussions (VX-D30) — project channels, client conversations, direct messages. */
const DISCUSSIONS_HREF = "/dashboard/discussions"
// The agency's internal boards — first in the HQ panel, above the workspace pages it still lists.
const HQ_NAV_ITEM: NavItem = {
  label: "Headquarters",
  href: HQ_HREF,
  icon: Building,
}
const DASHBOARD_NAV_ITEM: NavItem = {
  label: "Dashboard",
  href: "/dashboard",
  icon: LayoutDashboard,
  exact: true,
}
const MY_INVITATIONS_NAV_ITEM: NavItem = {
  label: "My Invitations",
  href: "/dashboard/my-invitations",
  icon: MailCheck,
}

const BRAND = "velox."

const TRASH_HREF = "/dashboard/trash"

const PANEL_ID = "dashboard-side-panel"
const EXPAND_BUTTON_ID = "dashboard-side-panel-expand"

type RailSection = "projects" | "hq" | "discussion" | "storage" | "trash"

function sectionFor(pathname: string): RailSection {
  // A brand folder's page is part of the project tree too — opening one must not swap the tree for the pages list.
  if (
    pathname === "/dashboard/tasks" ||
    pathname.startsWith("/dashboard/tasks/") ||
    pathname.startsWith("/dashboard/projects") ||
    pathname.startsWith("/dashboard/brand-folders")
  ) {
    return "projects"
  }
  if (pathname.startsWith(DISCUSSIONS_HREF)) return "discussion"
  if (pathname.startsWith(FILES_HREF)) return "storage"
  if (pathname.startsWith(TRASH_HREF)) return "trash"
  return "hq"
}

interface DashboardSidebarProps {
  /** Full-access accounts (UserRole.ADMIN) see every item; everyone else only sees the rest. */
  hasFullAccess: boolean
  /** Whether the caller is OWNER/ADMIN of the active workspace — unlocks workspaceManagerAllowed items. */
  canManageWorkspace: boolean
  /** The account menu, pinned to the foot of the rail. */
  account: React.ReactNode
}

/**
 * The Velox sidebar: a fixed 60px icon rail plus a 246px panel (306px open, 60px minimized). The panel
 * follows the rail — the client tree under Projects, the workspace pages everywhere else — so every page
 * the old hover rail linked to is still one click away until HQ gets its own design.
 */
export default function DashboardSidebar({
  hasFullAccess,
  canManageWorkspace,
  account,
}: DashboardSidebarProps) {
  const pathname = usePathname()
  const { invitations: myInvitations } = useMyInvitations()
  const { workspaceId, profile } = useActiveWorkspace()
  const isTeamAdmin = profile?.role === "OWNER" || profile?.role === "ADMIN"
  // The inbox count is workspace ADMIN+ server-side — the same gate the Task Requests page is shown under.
  const pendingClientRequests = usePendingClientRequestCount(workspaceId, canManageWorkspace)
  const [minimized, setMinimized] = useSidebarMinimized()
  // Focus follows a toggle — collapsing lands on the Expand control, expanding on the panel's first control — so a
  // keyboard user never ends up on <body>. Only on a toggle, never on a page load that restores the stored state.
  const toggleMinimized = useCallback(
    (next: boolean) => {
      setMinimized(next)
      // After React commits the toggle (a timeout, not rAF — rAF never fires in a hidden tab).
      setTimeout(() => {
        const target = next
          ? document.getElementById(EXPAND_BUTTON_ID)
          : document.querySelector<HTMLElement>(`#${PANEL_ID} a, #${PANEL_ID} button, #${PANEL_ID} input`)
        target?.focus()
      }, 0)
    },
    [setMinimized]
  )

  // Ctrl+\ (Cmd+\ on a Mac) collapses and expands from anywhere — except while typing.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "\\" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable='true']")) return
      e.preventDefault()
      toggleMinimized(!minimized)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [minimized, toggleMinimized])
  // While minimized, hovering the rail peeks the panel open over the page. Never while it's pinned
  // open — there'd be nothing to peek — and never stored, so a peek can't become a state you're stuck in.
  const peek = useHoverPeek(minimized)
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)
  // Following a link inside the phone panel closes it — adjusted during render, no effect needed.
  const [panelPathname, setPanelPathname] = useState(pathname)
  if (pathname !== panelPathname) {
    setPanelPathname(pathname)
    setMobilePanelOpen(false)
    peek.close()
  }

  const isVisible = (item: NavItem) =>
    hasFullAccess ||
    !item.fullAccessOnly ||
    (item.workspaceManagerAllowed && canManageWorkspace) ||
    (item.teamAdminAllowed && isTeamAdmin)

  const section = sectionFor(pathname)
  const lastProject = useLastProject()
  const { byId: clientsById, loading: clientsLoading, enabled: clientsEnabled } = useClientTree()
  // Trust the remembered project only once the tree says it's still there (deleted, moved agency, lost access).
  const lastProjectExists =
    lastProject.projectId != null && clientsEnabled && !clientsLoading && clientsById.has(lastProject.projectId)
  const canSeeFiles = workspaceNav.some((item) => item.href === FILES_HREF && isVisible(item))
  // Trash reads the same workspace-manager endpoints as Files (cancelled tasks, client and file trash).
  const canSeeTrash = canSeeFiles

  // VX-D31: Projects reopens the project you were last in (if it still exists), not the task list.
  const railItems: RailItem[] = [
    {
      key: "projects",
      label: "Projects",
      icon: FolderKanban,
      href: lastProject.path && lastProjectExists ? lastProject.path : "/dashboard/tasks",
      active: section === "projects",
    },
    { key: "hq", label: "HQ", icon: Building, href: HQ_HREF, active: section === "hq", badge: pendingClientRequests },
    {
      key: "discussion",
      label: "Discussion",
      icon: MessagesSquare,
      href: DISCUSSIONS_HREF,
      active: section === "discussion",
    },
  ]
  const railBottomItems: RailItem[] = [
    { key: "storage", label: "Storage", icon: FolderOpen, href: canSeeFiles ? FILES_HREF : undefined, active: section === "storage" },
    { key: "trash", label: "Trash", icon: Trash2, href: canSeeTrash ? TRASH_HREF : undefined, active: section === "trash" },
  ]

  const navSections: ShellNavSection[] = [
    { items: [HQ_NAV_ITEM, DASHBOARD_NAV_ITEM] },
    {
      heading: "Workspace",
      items: workspaceNav
        .filter(isVisible)
        .map((item) =>
          item.href === TASK_REQUESTS_HREF ? { ...item, badge: pendingClientRequests } : item
        ),
    },
    {
      heading: "Supporting Features",
      items: [{ ...MY_INVITATIONS_NAV_ITEM, badge: myInvitations.length }, ...supportNav.filter(isVisible)],
    },
  ]

  // Discussion (its conversations), Storage (its folders) and Trash bring their own lists where this panel would be,
  // as on the reference — a second column of unrelated pages beside them only pushed the page off the screen.
  const hasPanel = section === "projects" || section === "hq"

  const panel = (onMinimize: () => void) =>
    section === "projects" ? (
      <ProjectTreePanel brand={BRAND} onMinimize={onMinimize} />
    ) : (
      <NavPanel
        sections={navSections}
        pathname={pathname}
        onMinimize={onMinimize}
        // VX-E20: under HQ, the boards as a tree right below Headquarters.
        boards={section === "hq" && profile ? <HqBoardTree profileId={profile.id} pathname={pathname} /> : null}
      />
    )

  return (
    <>
      {/* Phone layout (below md): the same sections along the bottom, the panel as a sheet from the left. */}
      <ShellBottomBar
        items={[
          ...railItems,
          ...railBottomItems,
          { key: "browse", label: "Browse", icon: Menu, onClick: () => setMobilePanelOpen(true) },
        ]}
        footer={account}
      />
      <Sheet open={mobilePanelOpen} onOpenChange={setMobilePanelOpen}>
        <SheetContent side="left" showCloseButton={false} className="w-[246px] p-0 md:hidden">
          <SheetTitle className="sr-only">{section === "projects" ? "Projects" : "Pages"}</SheetTitle>
          {panel(() => setMobilePanelOpen(false))}
        </SheetContent>
      </Sheet>

      <aside
        className="sticky top-0 z-20 hidden h-dvh shrink-0 md:flex"
        // The whole region holds the peek open: the rail, the strip, and the panel floating beside them.
        {...peek.handlers}
      >
        <ShellRail
          logo={
            <Link href="/dashboard" title={BRAND}>
              <BrandMark />
            </Link>
          }
          items={railItems}
          bottomItems={railBottomItems}
          footer={account}
        />
        {!hasPanel ? null : minimized ? (
          <>
            {/* The rail stays; this edge strip is the way back — a real button, labelled, reachable by Tab. */}
            <div className="flex w-6 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar pt-3">
              <button
                id={EXPAND_BUTTON_ID}
                type="button"
                onClick={() => toggleMinimized(false)}
                aria-expanded={peek.open}
                aria-controls={PANEL_ID}
                aria-keyshortcuts={SIDEBAR_TOGGLE_SHORTCUT.aria}
                title={`Keep ${section === "projects" ? "projects" : "pages"} open (${SIDEBAR_TOGGLE_SHORTCUT.label})`}
                className="flex flex-col items-center gap-1.5 rounded-md px-0.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
                <span className="[writing-mode:vertical-rl]">
                  Expand {section === "projects" ? "projects" : "pages"}
                </span>
              </button>
            </div>

            {/*
              The peeked panel is absolutely positioned so the page underneath never reflows: a panel
              that pushed the content aside on hover would shift the very thing you were reading every
              time the pointer crossed the rail. It is always mounted (so its tree, scroll position and
              open rows survive a peek) and slid out of sight when shut — `invisible` rather than
              `hidden` so nothing inside it is focusable while it's away.
            */}
            <div
              id={PANEL_ID}
              data-peek={peek.open ? "open" : "closed"}
              className={cn(
                "absolute top-0 left-full z-30 flex h-dvh",
                "motion-safe:transition-[transform,opacity] motion-safe:duration-150",
                peek.open
                  ? "translate-x-0 opacity-100 shadow-xl shadow-black/20"
                  : "pointer-events-none invisible -translate-x-2 opacity-0"
              )}
            >
              {panel(() => peek.close())}
            </div>
          </>
        ) : (
          <div id={PANEL_ID} className="flex">
            {panel(() => toggleMinimized(true))}
          </div>
        )}
      </aside>
    </>
  )
}

/** The workspace pages as a plain list — the same items and visibility rules the hover rail had. */
function NavPanel({
  sections,
  pathname,
  onMinimize,
  boards,
}: {
  sections: ShellNavSection[]
  pathname: string
  onMinimize: () => void
  boards?: React.ReactNode
}) {
  return (
    <div className="flex h-full w-[246px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex h-12 items-center px-4">
        <Link href="/dashboard" className="font-heading text-lg font-bold tracking-tight">
          {BRAND}
        </Link>
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3">
        {sections.map((section, index) => (
          <div key={section.heading ?? index} className="contents">
            <div className="flex flex-col gap-0.5">
              {section.heading && (
                <span className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{section.heading}</span>
              )}
              {section.items.map((item) => (
                <NavLink key={item.href} item={item} expanded pathname={pathname} />
              ))}
            </div>
            {index === 0 && boards}
          </div>
        ))}
      </nav>
      <div className="mx-3 flex justify-end border-t border-sidebar-border py-3 text-xs">
        <button
          type="button"
          onClick={onMinimize}
          aria-expanded
          aria-keyshortcuts={SIDEBAR_TOGGLE_SHORTCUT.aria}
          title={`Collapse to the icon rail (${SIDEBAR_TOGGLE_SHORTCUT.label})`}
          className="flex items-center gap-0.5 text-muted-foreground hover:text-foreground"
        >
          Minimize
          <ChevronLeft className="size-3" />
        </button>
      </div>
    </div>
  )
}
