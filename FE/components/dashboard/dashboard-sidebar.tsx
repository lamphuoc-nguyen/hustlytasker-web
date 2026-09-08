"use client"

import { memo, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion } from "motion/react"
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
  Settings2,
  Wallet,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"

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
  { label: "Team Performance", href: "/dashboard/team-performance", icon: Gauge, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Invitations", href: "/dashboard/invitations", icon: MailPlus, fullAccessOnly: true, workspaceManagerAllowed: true },
  // Payroll's own data read is guarded Profile-ADMIN+ server-side (a separate
  // hierarchy from WorkspaceRole) — a workspace OWNER/ADMIN who isn't also a
  // Profile admin will still hit a permission error opening this page. Nav
  // visibility is granted anyway since that's the common case in practice.
  { label: "Salary", href: "/dashboard/salary", icon: Wallet, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Clients", href: "/dashboard/clients", icon: Building2, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Files", href: "/dashboard/files", icon: FolderOpen, fullAccessOnly: true, workspaceManagerAllowed: true },
  { label: "Reports & Analytics", href: "/dashboard/reports", icon: BarChart3, fullAccessOnly: true, workspaceManagerAllowed: true },
]

const supportNav: NavItem[] = [
  { label: "Calendar", href: "/dashboard/calendar", icon: CalendarClock },
  { label: "Workspace", href: "/dashboard/settings/workspace", icon: Settings2 },
  { label: "Billing", href: "/dashboard/settings/billing", icon: CreditCard },
]

// Hoisted like workspaceNav/supportNav above (rather than built inline in
// JSX) so NavLink's `item` prop is referentially stable across renders —
// matters now that NavLink is memoized below.
const DASHBOARD_NAV_ITEM: NavItem = { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }
const MY_INVITATIONS_NAV_ITEM: NavItem = {
  label: "My Invitations",
  href: "/dashboard/my-invitations",
  icon: MailCheck,
}

interface DashboardSidebarProps {
  /** Full-access accounts (UserRole.ADMIN) see every item; everyone else only sees the rest. */
  hasFullAccess: boolean
  /** Whether the caller is OWNER/ADMIN of the active workspace — unlocks workspaceManagerAllowed items. */
  canManageWorkspace: boolean
}

/**
 * Fades a label in/out alongside the sidebar's own width animation — same
 * technique as Aceternity's `ui/sidebar.tsx` (SidebarLink/Logo): animating
 * `display` alongside `opacity` so a collapsed label actually stops
 * reserving layout space once it's finished fading out, instead of sitting
 * around invisible-but-still-taking-width.
 */
const FadeLabel = memo(function FadeLabel({
  expanded,
  className,
  children,
}: {
  expanded: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <motion.span
      initial={false}
      animate={{
        display: expanded ? "inline-block" : "none",
        opacity: expanded ? 1 : 0,
      }}
      transition={{ duration: 0.2 }}
      className={className}
    >
      {children}
    </motion.span>
  )
})

/**
 * Same circular badge mark as the public site's navbar (components/layout/navbar.tsx
 * LogoMark) — reused here as an inline SVG rather than imported, since that
 * version hardcodes light/dark hex colors for the marketing page's section
 * backgrounds, whereas this one just uses `bg-foreground`/`currentColor` so
 * it tracks the dashboard's own light/dark theme automatically.
 */
function SidebarLogo({ expanded }: { expanded: boolean }) {
  return (
    <Link
      href="/dashboard"
      title="HustlyTasker"
      className={cn("flex min-w-0 items-center gap-2.5", !expanded && "justify-center")}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 0 0 1.946-.806 3.42 3.42 0 0 1 4.438 0 3.42 3.42 0 0 0 1.946.806 3.42 3.42 0 0 1 3.138 3.138 3.42 3.42 0 0 0 .806 1.946 3.42 3.42 0 0 1 0 4.438 3.42 3.42 0 0 0-.806 1.946 3.42 3.42 0 0 1-3.138 3.138 3.42 3.42 0 0 0-1.946.806 3.42 3.42 0 0 1-4.438 0 3.42 3.42 0 0 0-1.946-.806 3.42 3.42 0 0 1-3.138-3.138 3.42 3.42 0 0 0-.806-1.946 3.42 3.42 0 0 1 0-4.438 3.42 3.42 0 0 0 .806-1.946 3.42 3.42 0 0 1 3.138-3.138Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <FadeLabel expanded={expanded} className="truncate text-base font-semibold tracking-tight whitespace-nowrap text-foreground">
        hustlytasker.
      </FadeLabel>
    </Link>
  )
}

const NavLink = memo(function NavLink({
  item,
  expanded,
  pathname,
  badge,
}: {
  item: NavItem
  expanded: boolean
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
      title={expanded ? undefined : item.label}
      className={cn(
        "group/nav-link relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        !expanded && "justify-center px-0",
        isActive
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
    >
      <Icon className="size-[18px] shrink-0" />
      <FadeLabel expanded={expanded} className="flex-1 truncate">
        {item.label}
      </FadeLabel>
      {hasBadge &&
        (expanded ? (
          <span className="flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">
            {badge > 9 ? "9+" : badge}
          </span>
        ) : (
          <span className="absolute top-1 right-1.5 size-2 rounded-full bg-primary" />
        ))}
    </Link>
  )
})

export default function DashboardSidebar({
  hasFullAccess,
  canManageWorkspace,
}: DashboardSidebarProps) {
  const pathname = usePathname()
  const { invitations: myInvitations } = useMyInvitations()

  // Rail by default (see the reference this is adapted from) — hovering
  // expands it, moving the pointer away collapses it right back. No pinned
  // preference to persist, so this is the only state the sidebar needs.
  const [hovered, setHovered] = useState(false)
  const expanded = hovered

  const isVisible = (item: NavItem) =>
    hasFullAccess || !item.fullAccessOnly || (item.workspaceManagerAllowed && canManageWorkspace)

  const visibleWorkspaceNav = workspaceNav.filter(isVisible)
  const visibleSupportNav = supportNav.filter(isVisible)

  return (
    <motion.aside
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      initial={false}
      animate={{ width: expanded ? 256 : 76 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className="sticky top-0 z-20 flex h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar text-sidebar-foreground"
    >
      <div
        className={cn(
          "flex items-center border-b border-border px-4 py-5",
          !expanded && "px-2"
        )}
      >
        <SidebarLogo expanded={expanded} />
      </div>

      <nav className="flex flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto px-3 py-4">
        <NavLink item={DASHBOARD_NAV_ITEM} expanded={expanded} pathname={pathname} />

        <div className="flex flex-col gap-1">
          <FadeLabel expanded={expanded} className="px-2.5 pb-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
            Workspace
          </FadeLabel>
          {visibleWorkspaceNav.map((item) => (
            <NavLink key={item.label} item={item} expanded={expanded} pathname={pathname} />
          ))}
        </div>

        <div className="flex flex-col gap-1">
          <FadeLabel expanded={expanded} className="px-2.5 pb-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
            Supporting Features
          </FadeLabel>
          <NavLink
            item={MY_INVITATIONS_NAV_ITEM}
            expanded={expanded}
            pathname={pathname}
            badge={myInvitations.length}
          />
          {visibleSupportNav.map((item) => (
            <NavLink key={item.label} item={item} expanded={expanded} pathname={pathname} />
          ))}
        </div>
      </nav>
    </motion.aside>
  )
}
