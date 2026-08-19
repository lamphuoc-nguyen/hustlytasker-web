"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  KanbanSquare,
  FolderKanban,
  Clock3,
  Users,
  MailPlus,
  Building2,
  Receipt,
  BarChart3,
  Gauge,
  Bell,
  CalendarClock,
  BookOpen,
  Settings2,
  UserCog,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

interface NavItem {
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  badge?: number
  children?: { label: string; href: string }[]
}

const workspaceNav: NavItem[] = [
  { label: "Task Board", href: "/dashboard/tasks", icon: KanbanSquare, badge: 8 },
  {
    label: "Projects",
    href: "/dashboard/projects",
    icon: FolderKanban,
    children: [
      { label: "Active", href: "/dashboard/projects?status=active" },
      { label: "Archived", href: "/dashboard/projects?status=archived" },
    ],
  },
  { label: "Time Tracking", href: "/dashboard/time-tracking", icon: Clock3 },
  { label: "Team Members", href: "/dashboard/members", icon: Users, badge: 5 },
  { label: "Team Performance", href: "/dashboard/team-performance", icon: Gauge },
  { label: "Invitations", href: "/dashboard/invitations", icon: MailPlus, badge: 7 },
  { label: "Clients", href: "/dashboard/clients", icon: Building2 },
  { label: "Invoices & Payments", href: "/dashboard/invoices", icon: Receipt },
  { label: "Reports & Analytics", href: "/dashboard/reports", icon: BarChart3 },
]

const supportNav: NavItem[] = [
  { label: "Notifications", href: "/dashboard/notifications", icon: Bell, badge: 3 },
  { label: "Calendar & Scheduling", href: "/dashboard/calendar", icon: CalendarClock },
  { label: "Wiki & Docs", href: "/dashboard/wiki", icon: BookOpen },
  {
    label: "Workspace Settings",
    href: "/dashboard/settings",
    icon: Settings2,
    children: [
      { label: "General", href: "/dashboard/settings/general" },
      { label: "Integrations", href: "/dashboard/settings/integrations" },
      { label: "Billing", href: "/dashboard/settings/billing" },
    ],
  },
  { label: "Member Management", href: "/dashboard/members/manage", icon: UserCog },
]

interface DashboardSidebarProps {
  collapsed: boolean
  onToggle: () => void
  user: { name: string; email: string; avatarUrl?: string }
}

function NavLink({
  item,
  collapsed,
  pathname,
}: {
  item: NavItem
  collapsed: boolean
  pathname: string
}) {
  const [open, setOpen] = useState(false)
  const Icon = item.icon
  const isActive = pathname === item.href || pathname.startsWith(item.href + "/")
  const hasChildren = !!item.children?.length

  return (
    <div>
      <Link
        href={item.href}
        onClick={(e) => {
          if (hasChildren && !collapsed) {
            e.preventDefault()
            setOpen((v) => !v)
          }
        }}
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
        {!collapsed && item.badge !== undefined && (
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground tabular-nums">
            {item.badge}
          </span>
        )}
        {!collapsed && hasChildren && (
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90"
            )}
          />
        )}
        {collapsed && item.badge !== undefined && (
          <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary" />
        )}
      </Link>

      {!collapsed && hasChildren && open && (
        <div className="mt-0.5 ml-[27px] flex flex-col gap-0.5 border-l border-border pl-3">
          {item.children!.map((child) => (
            <Link
              key={child.label}
              href={child.href}
              className="rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {child.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export default function DashboardSidebar({
  collapsed,
  onToggle,
  user,
}: DashboardSidebarProps) {
  const pathname = usePathname()
  const initials = getInitials(user.name)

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
          item={{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, badge: 5 }}
          collapsed={collapsed}
          pathname={pathname}
        />

        <div className="flex flex-col gap-1">
          {!collapsed && (
            <span className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
              Workspace
            </span>
          )}
          {workspaceNav.map((item) => (
            <NavLink key={item.label} item={item} collapsed={collapsed} pathname={pathname} />
          ))}
        </div>

        <div className="flex flex-col gap-1">
          {!collapsed && (
            <span className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
              Supporting Features
            </span>
          )}
          {supportNav.map((item) => (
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
