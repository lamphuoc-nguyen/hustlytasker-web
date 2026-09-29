"use client"

import { useRef, useState } from "react"
import { usePathname } from "next/navigation"
import {
  BarChart3,
  Bell,
  Building2,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  FolderOpen,
  Gauge,
  Inbox,
  KanbanSquare,
  MailCheck,
  MailPlus,
  ScrollText,
  Settings2,
  UserRound,
  Users,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog"
import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import AuditLogView from "@/components/dashboard/audit-log-view"
import AvailabilityView from "@/components/dashboard/availability-view"
import BillingView from "@/components/dashboard/billing-view"
import CalendarView from "@/components/dashboard/calendar-view"
import ClientsView from "@/components/dashboard/clients-view"
import FilesView from "@/components/dashboard/files-view"
import TaskRequestsView from "@/components/dashboard/task-requests-view"
import TasksView from "@/components/dashboard/tasks-view"
import TeamPerformanceView from "@/components/dashboard/team-performance-view"
import InvitationsView from "@/components/dashboard/invitations-view"
import MembersView from "@/components/dashboard/members-view"
import MyInvitationsView from "@/components/dashboard/my-invitations-view"
import NotificationPreferencesView from "@/components/dashboard/notification-preferences-view"
import NotificationsView from "@/components/dashboard/notifications-view"
import ProfileSettings from "@/components/dashboard/profile-settings"
import ReportsView, { type ReportsTab } from "@/components/dashboard/reports/reports-view"
import SalaryView from "@/components/dashboard/salary-view"
import TeamSettingsView from "@/components/dashboard/team-settings-view"
import WorkspaceSettingsView, { type WorkspaceSettingsTab } from "@/components/dashboard/workspace-settings-view"

export type SettingsSection =
  | "task-board"
  | "task-requests"
  | "team-performance"
  | "brands"
  | "files"
  | "calendar"
  | "general"
  | "notifications"
  | "notification-preferences"
  | "my-invitations"
  | "availability"
  | "agency"
  | "team"
  | "members"
  | "invitations"
  | "billing"
  | "audit-log"
  | "salary"
  | "reports"

/** Where Files opens — carried in by a `/files?folder=&asset=&section=trash` link, as its page reads them. */
interface FilesPlace {
  folderId?: string
  assetId?: string
  trash?: boolean
}

/** Who's looking — the same three facts the sidebar decided its links by. */
export interface SettingsAccess {
  /** A full-access account (UserRole.ADMIN). */
  hasFullAccess: boolean
  /** OWNER/ADMIN of the active workspace. */
  canManageWorkspace: boolean
  /** OWNER/ADMIN of the active team (ProfileRole). */
  isTeamAdmin: boolean
}

interface SectionDef {
  id: SettingsSection
  label: string
  icon: LucideIcon
  /** The full page the section also lives at — a link to it inside the modal switches section instead of leaving. */
  path: string
  visible?: (access: SettingsAccess) => boolean
}

// Same rules the sidebar used for these pages; each admin page also keeps its own gate below, as its route does.
const workspaceManager = (a: SettingsAccess) => a.hasFullAccess || a.canManageWorkspace

const GROUPS: { heading: string; sections: SectionDef[] }[] = [
  {
    heading: "Account",
    sections: [
      { id: "general", label: "General", icon: UserRound, path: "/profile" },
      { id: "notifications", label: "Notifications", icon: Bell, path: "/notifications" },
      { id: "my-invitations", label: "My invitations", icon: MailCheck, path: "/my-invitations" },
      { id: "availability", label: "Availability", icon: CalendarCheck, path: "/availability" },
    ],
  },
  {
    heading: "Workspace",
    sections: [
      { id: "task-board", label: "Task board", icon: KanbanSquare, path: "/tasks" },
      // Every client-request endpoint is guarded WorkspaceRole ADMIN+ server-side.
      { id: "task-requests", label: "Task requests", icon: Inbox, path: "/task-requests", visible: workspaceManager },
      {
        id: "team-performance",
        label: "Team performance",
        icon: Gauge,
        path: "/team-performance",
        visible: workspaceManager,
      },
      { id: "brands", label: "Brands", icon: Building2, path: "/clients", visible: workspaceManager },
      { id: "files", label: "Files", icon: FolderOpen, path: "/files", visible: workspaceManager },
      { id: "calendar", label: "Calendar", icon: CalendarClock, path: "/calendar" },
    ],
  },
  {
    heading: "Agency",
    sections: [
      { id: "agency", label: "Agency settings", icon: Settings2, path: "/settings/workspace" },
      { id: "team", label: "Team", icon: UsersRound, path: "/settings/team" },
      { id: "members", label: "Team members", icon: Users, path: "/members" },
      {
        id: "invitations",
        label: "Invitations",
        icon: MailPlus,
        path: "/invitations",
        visible: workspaceManager,
      },
      { id: "billing", label: "Billing", icon: CreditCard, path: "/settings/billing" },
      {
        id: "audit-log",
        label: "Audit log",
        icon: ScrollText,
        path: "/audit-log",
        visible: (a) => workspaceManager(a) || a.isTeamAdmin,
      },
    ],
  },
  {
    heading: "Money & reports",
    sections: [
      { id: "salary", label: "Salary & payroll", icon: Wallet, path: "/salary", visible: workspaceManager },
      { id: "reports", label: "Reports & analytics", icon: BarChart3, path: "/reports", visible: workspaceManager },
    ],
  },
]

// Reached from the Notifications section's own link, so it has a path but no row of its own in the list.
const EXTRA_PATHS: Record<string, SettingsSection> = {
  "/notifications/preferences": "notification-preferences",
}

/** Which row lights up for a section — Notification preferences sits under Notifications. */
const ROW_FOR: Partial<Record<SettingsSection, SettingsSection>> = { "notification-preferences": "notifications" }

function sectionForPath(pathname: string): SettingsSection | null {
  if (EXTRA_PATHS[pathname]) return EXTRA_PATHS[pathname]
  for (const group of GROUPS) for (const s of group.sections) if (s.path === pathname) return s.id
  return null
}

/**
 * Settings: the account's own pages, the workspace's work pages (Task board, Task requests, Team performance, Brands,
 * Files, Calendar) and the agency's, in one modal opened from the account menu, instead of links spread across the
 * sidebar and that menu. Each section is the page's own view, so the modal and the page (which still works — links
 * in emails, OAuth callbacks and the rail's Projects/Storage point there) can't drift apart.
 *
 * A link inside a section that points at another section switches section rather than navigating; any other link
 * navigates as usual, and the modal closes once the page behind it changes.
 */
export default function SettingsDialog({
  section,
  onSectionChange,
  onClose,
  access,
}: {
  /** The open section, or null when the modal is shut. */
  section: SettingsSection | null
  onSectionChange: (section: SettingsSection) => void
  onClose: () => void
  access: SettingsAccess
}) {
  const pathname = usePathname()
  const { invitations: myInvitations } = useMyInvitations()
  const { workspaceId } = useActiveWorkspace()
  // Asked only while the modal is open — the HQ rail badge already keeps the count while it's shut.
  const pendingRequests = usePendingClientRequestCount(workspaceId, section !== null && access.canManageWorkspace)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Section-local choices a link can carry in (`?tab=` / `?view=` / `?folder=`) — reset whenever the section changes.
  const [agencyTab, setAgencyTab] = useState<WorkspaceSettingsTab | undefined>(undefined)
  const [reportsTab, setReportsTab] = useState<ReportsTab>("production")
  const [filesPlace, setFilesPlace] = useState<FilesPlace>({})

  // Leaving for another page closes the modal — adjusted during render, no effect needed.
  const [openedOn, setOpenedOn] = useState(pathname)
  if (pathname !== openedOn) {
    setOpenedOn(pathname)
    if (section) onClose()
  }

  const groups = GROUPS.map((g) => ({ ...g, sections: g.sections.filter((s) => !s.visible || s.visible(access)) })).filter(
    (g) => g.sections.length > 0
  )

  function go(next: SettingsSection) {
    onSectionChange(next)
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }

  function interceptLinks(e: React.MouseEvent) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const anchor = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null
    if (!anchor || anchor.target === "_blank") return
    const url = new URL(anchor.href, window.location.href)
    if (url.origin !== window.location.origin) return
    const next = sectionForPath(url.pathname)
    if (!next) return
    e.preventDefault()
    e.stopPropagation()
    const params = url.searchParams
    const tab = params.get("tab")
    setAgencyTab(next === "agency" && tab ? (tab as WorkspaceSettingsTab) : undefined)
    if (next === "reports") setReportsTab(params.get("view") === "finance" ? "finance" : "production")
    if (next === "files") {
      setFilesPlace({
        folderId: params.get("folder") ?? undefined,
        assetId: params.get("asset") ?? undefined,
        trash: params.get("section") === "trash",
      })
    }
    go(next)
  }

  const activeRow = section ? (ROW_FOR[section] ?? section) : null

  return (
    <Dialog open={section !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showClose={false}
        className={cn(
          "flex max-w-none flex-col gap-0 overflow-hidden p-0 md:flex-row",
          "h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] md:h-[min(880px,calc(100dvh-4rem))] md:w-[min(1200px,calc(100vw-4rem))]"
        )}
      >
        {/* The list: a column on a desktop, a strip that scrolls sideways on a phone. */}
        <nav
          aria-label="Settings sections"
          className="flex shrink-0 flex-col border-b border-border bg-muted/30 md:w-60 md:border-r md:border-b-0"
        >
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <DialogTitle className="font-heading text-lg font-semibold">Settings</DialogTitle>
            <DialogClose
              aria-label="Close settings"
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
            >
              <X className="size-4" />
            </DialogClose>
          </div>
          <div className="flex gap-4 overflow-x-auto px-2 pb-3 md:flex-col md:overflow-x-visible md:overflow-y-auto">
            {groups.map((group) => (
              <div key={group.heading} className="flex shrink-0 gap-0.5 md:flex-col">
                <span className="hidden px-2.5 pt-1 pb-1 text-xs font-medium text-muted-foreground md:block">
                  {group.heading}
                </span>
                {group.sections.map(({ id, label, icon: Icon }) => {
                  const badge =
                    id === "my-invitations" ? myInvitations.length : id === "task-requests" ? pendingRequests : 0
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-current={activeRow === id ? "page" : undefined}
                      onClick={() => {
                        setAgencyTab(undefined)
                        setFilesPlace({})
                        go(id)
                      }}
                      className={cn(
                        "flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm whitespace-nowrap transition-colors",
                        activeRow === id
                          ? "bg-accent font-medium text-accent-foreground"
                          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1">{label}</span>
                      {badge > 0 && (
                        <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground tabular-nums">
                          {badge}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </nav>

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <DialogClose
            aria-label="Close settings"
            className="absolute top-3 right-3 z-10 hidden rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground md:block"
          >
            <X className="size-4" />
          </DialogClose>
          <div ref={scrollRef} onClickCapture={interceptLinks} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 md:pr-12">
            {/* Keyed by section so each one opens fresh — its own loading, its own scroll, no state from the last. */}
            {section && (
              <SectionBody
                key={section}
                section={section}
                agencyTab={agencyTab}
                reportsTab={reportsTab}
                onReportsTab={setReportsTab}
                filesPlace={filesPlace}
              />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** A section's content — the same view, and the same gate, as its page. */
function SectionBody({
  section,
  agencyTab,
  reportsTab,
  onReportsTab,
  filesPlace,
}: {
  section: SettingsSection
  agencyTab: WorkspaceSettingsTab | undefined
  reportsTab: ReportsTab
  onReportsTab: (tab: ReportsTab) => void
  filesPlace: FilesPlace
}) {
  switch (section) {
    case "task-board":
      return <TasksView />
    case "task-requests":
      return (
        <AdminOnlyGate allowWorkspaceManager>
          <TaskRequestsView />
        </AdminOnlyGate>
      )
    case "team-performance":
      return (
        <AdminOnlyGate allowWorkspaceManager>
          <TeamPerformanceView />
        </AdminOnlyGate>
      )
    case "brands":
      return (
        <AdminOnlyGate allowWorkspaceManager>
          <ClientsView />
        </AdminOnlyGate>
      )
    case "files":
      return (
        <AdminOnlyGate allowWorkspaceManager>
          {/* Keyed like the page's, so a link to another folder reopens Files there. */}
          <FilesView
            key={filesPlace.folderId ?? (filesPlace.trash ? "trash" : "root")}
            initialFolderId={filesPlace.folderId}
            initialAssetId={filesPlace.assetId}
            initialTrash={filesPlace.trash}
            fill
          />
        </AdminOnlyGate>
      )
    case "calendar":
      return <CalendarView />
    case "general":
      return <ProfileSettings />
    case "notifications":
      return <NotificationsView />
    case "notification-preferences":
      return <NotificationPreferencesView />
    case "my-invitations":
      return <MyInvitationsView />
    case "availability":
      return <AvailabilityView />
    case "agency":
      return <WorkspaceSettingsView initialTab={agencyTab} />
    case "team":
      return <TeamSettingsView />
    case "members":
      return <MembersView />
    case "invitations":
      return (
        <AdminOnlyGate allowWorkspaceManager>
          <InvitationsView />
        </AdminOnlyGate>
      )
    case "billing":
      return <BillingView />
    case "audit-log":
      return (
        <AdminOnlyGate allowTeamAdmin allowWorkspaceManager>
          <AuditLogView />
        </AdminOnlyGate>
      )
    case "salary":
      return (
        <AdminOnlyGate allowWorkspaceManager>
          <SalaryView />
        </AdminOnlyGate>
      )
    case "reports":
      return (
        <AdminOnlyGate allowWorkspaceManager>
          <ReportsView tab={reportsTab} onTabChange={onReportsTab} />
        </AdminOnlyGate>
      )
  }
}
