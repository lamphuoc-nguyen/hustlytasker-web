"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  KanbanSquare,
  Users,
  MailPlus,
  MailCheck,
  Building2,
  BarChart3,
  Gauge,
  FolderOpen,
  CalendarClock,
  CreditCard,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

interface NavItem {
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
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
}

const workspaceNav: NavItem[] = [
  { label: "Task Board", href: "/dashboard/tasks", icon: KanbanSquare },
  { label: "Team Members", href: "/dashboard/members", icon: Users },
  { label: "Team Performance", href: "/dashboard/team-performance", icon: Gauge, fullAccessOnly: true },
  { label: "Invitations", href: "/dashboard/invitations", icon: MailPlus, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Clients", href: "/dashboard/clients", icon: Building2, fullAccessOnly: true },
  { label: "Files", href: "/dashboard/files", icon: FolderOpen, fullAccessOnly: true },
  { label: "Reports & Analytics", href: "/dashboard/reports", icon: BarChart3, fullAccessOnly: true },
]

const supportNav: NavItem[] = [
  { label: "Calendar", href: "/dashboard/calendar", icon: CalendarClock },
  { label: "Billing", href: "/dashboard/settings/billing", icon: CreditCard },
]

interface DashboardSidebarProps {
  collapsed: boolean
  onToggle: () => void
  user: { name: string; email: string; avatarUrl?: string }
  /** Full-access accounts (UserRole.ADMIN) see every item; everyone else only sees the rest. */
  hasFullAccess: boolean
  /** Whether the caller is OWNER/ADMIN of the active workspace — unlocks workspaceManagerAllowed items. */
  canManageWorkspace: boolean
}

function NavLink({
  item,
  collapsed,
  pathname,
  badge,
}: {
  item: NavItem
  collapsed: boolean
  pathname: string
  badge?: number
}) {
  const Icon = item.icon
  // "/dashboard" is a path prefix of every other page here, so it can't use
  // the same startsWith fallback the rest of the nav relies on for nested
  // routes — that would light it up on every page, not just its own.
  const isActive =
    item.href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === item.href || pathname.startsWith(item.href + "/")
  const hasBadge = !!badge && badge > 0

  return (
    <Link
      href={item.href}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group/nav-link relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        collapsed && "justify-center px-0",
        isActive
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
    >
      <Icon className="size-[18px] shrink-0" />
      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
      {hasBadge &&
        (collapsed ? (
          <span className="absolute top-1 right-1.5 size-2 rounded-full bg-primary" />
        ) : (
          <span className="flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">
            {badge > 9 ? "9+" : badge}
          </span>
        ))}
    </Link>
  )
}

export default function DashboardSidebar({
  collapsed,
  onToggle,
  user,
  hasFullAccess,
  canManageWorkspace,
}: DashboardSidebarProps) {
  const pathname = usePathname()
  const initials = getInitials(user.name)
  const { invitations: myInvitations } = useMyInvitations()

  const isVisible = (item: NavItem) =>
    hasFullAccess || !item.fullAccessOnly || (item.workspaceManagerAllowed && canManageWorkspace)

  const visibleWorkspaceNav = workspaceNav.filter(isVisible)
  const visibleSupportNav = supportNav.filter(isVisible)

  return (
    <aside
      className={cn(
        "sticky top-0 flex h-dvh shrink-0 flex-col border-r border-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-in-out",
        collapsed ? "w-[76px]" : "w-64"
      )}
    >
      <div
        className={cn(
          "flex flex-col items-center gap-2 border-b border-border px-4 pt-6 pb-4",
          collapsed && "px-2"
        )}
      >
        <Avatar className={collapsed ? "size-9" : "size-14"}>
          <AvatarImage src={user.avatarUrl} alt={user.name} />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        {!collapsed && (
          <div className="flex flex-col items-center gap-0.5 text-center">
            <span className="text-sm font-semibold text-foreground">
              {user.name}
            </span>
            <span className="text-xs text-muted-foreground">{user.email}</span>
          </div>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
        <NavLink
          item={{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }}
          collapsed={collapsed}
          pathname={pathname}
        />
        <NavLink
          item={{ label: "My Invitations", href: "/dashboard/my-invitations", icon: MailCheck }}
          collapsed={collapsed}
          pathname={pathname}
          badge={myInvitations.length}
        />

        <div className="flex flex-col gap-1">
          {!collapsed && (
            <span className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
              Workspace
            </span>
          )}
          {visibleWorkspaceNav.map((item) => (
            <NavLink key={item.label} item={item} collapsed={collapsed} pathname={pathname} />
          ))}
        </div>

        <div className="flex flex-col gap-1">
          {!collapsed && (
            <span className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
              Supporting Features
            </span>
          )}
          {visibleSupportNav.map((item) => (
            <NavLink key={item.label} item={item} collapsed={collapsed} pathname={pathname} />
          ))}
        </div>
      </nav>

      <div className="border-t border-border p-3">
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            collapsed && "justify-center px-0"
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-[18px] shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="size-[18px] shrink-0" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
  )
}
