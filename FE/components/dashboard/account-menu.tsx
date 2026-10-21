"use client"

import { useId } from "react"
import Link from "next/link"
import {
  BarChart3,
  Bell,
  Check,
  Eye,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import type { PresenceStatus } from "@/lib/api"
import { useTheme, type Theme } from "@/lib/hooks/use-theme"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TopBarRoleTagView, useTopBarRole } from "@/components/dashboard/top-bar-role"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

// The backend's presence heartbeat accepts only these two.
const statuses: { value: PresenceStatus; label: string; color: string }[] = [
  { value: "ONLINE", label: "Online", color: "bg-green-500" },
  { value: "AWAY", label: "Away", color: "bg-amber-500" },
]

export interface AccountWorkspace {
  id: string
  name: string
  avatarUrl?: string
}

export interface AccountMenuProps {
  user: { name: string; email: string; avatarUrl?: string }
  /** Null while there's no active workspace yet (none created, or still loading). */
  workspace?: AccountWorkspace | null
  workspaces?: AccountWorkspace[]
  onSelectWorkspace?: (workspace: AccountWorkspace) => void
  onCreateWorkspace?: () => void
  onLogout: () => void
  /** The status the user picked; the shell's heartbeat reports it to the backend. */
  presenceStatus: PresenceStatus
  onPresenceStatusChange: (status: PresenceStatus) => void
  /** Shows "View as user" — system admins only. */
  canSeeReports?: boolean
  canImpersonate?: boolean
  onImpersonate?: () => void
}

/**
 * Account, presence, settings and logout. Teams switch in the header; root folders live in Projects.
 */
export default function AccountMenu({
  user,
  onLogout,
  presenceStatus,
  onPresenceStatusChange,
  canSeeReports = false,
  canImpersonate = false,
  onImpersonate,
}: AccountMenuProps) {
  const initials = getInitials(user.name)
  const themeLabelId = useId()
  const activeStatus = statuses.find((s) => s.value === presenceStatus) ?? statuses[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account"
        className={cn(
          // The rail's label style (11 px semibold, components/shell/shell-rail.tsx), so "Account" reads like its neighbours.
          "flex w-12 flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] leading-[1.15] font-semibold text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground",
          "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        )}
      >
        <span className="relative">
          <Avatar className="size-7">
            <AvatarImage src={user.avatarUrl} alt={user.name} />
            <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">
              {initials}
            </AvatarFallback>
          </Avatar>
          <span
            className={cn(
              "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
              activeStatus.color
            )}
          />
        </span>
        Account
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-64" sideOffset={8}>
        <div className="flex items-center gap-3 px-1.5 pt-1.5">
          <Avatar className="size-8">
            <AvatarImage src={user.avatarUrl} alt={user.name} />
            <AvatarFallback className="text-xs">{initials}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-popover-foreground">{user.name}</span>
            <span className="truncate text-xs text-muted-foreground">{user.email}</span>
          </div>
        </div>
        <AccountMenuRole />

        {/* The one theme control on staff pages outside the task view (the top bar's flip went, WP2.B). */}
        <div role="group" aria-labelledby={themeLabelId} className="flex items-center gap-3 px-1.5 py-2.5">
          <span id={themeLabelId} className="shrink-0 type-meta text-muted-foreground">
            Theme
          </span>
          <ThemeChoice className="min-w-0 flex-1" />
        </div>

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <span className="flex items-center gap-2">
              <span className={cn("mx-1.25 size-2 rounded-full", activeStatus.color)} />
              {activeStatus.label}
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-40">
            {statuses.map((s) => (
              <DropdownMenuItem
                key={s.value}
                onClick={() => onPresenceStatusChange(s.value)}
                className="justify-between"
              >
                <span className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", s.color)} />
                  {s.label}
                </span>
                {presenceStatus === s.value && <Check className="size-4 text-muted-foreground" aria-hidden="true" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuSeparator />
        {/* VX-NAV-PROFILE-001 — running the agency, gathered where the account is: these five are the parts of the
            app that are about the agency rather than about a project, and each page keeps its own permission gate,
            so an editor who opens one is turned away by the page, not by a menu that lies about what exists. */}
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href="/dashboard/settings/workspace" />}>
            <Settings aria-hidden="true" />
            Agency settings
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/dashboard/members" />}>
            <Users aria-hidden="true" />
            Team members
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/dashboard/salary" />}>
            <Wallet aria-hidden="true" />
            Salary &amp; payroll periods
          </DropdownMenuItem>
          {canSeeReports && <DropdownMenuItem render={<Link href="/dashboard/reports" />}>
            <BarChart3 aria-hidden="true" />
            Reports &amp; analytics
          </DropdownMenuItem>}
          <DropdownMenuItem render={<Link href="/dashboard/notifications" />}>
            <Bell aria-hidden="true" />
            Notifications
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href="/dashboard/profile" />}>
            <User aria-hidden="true" />
            Profile
          </DropdownMenuItem>
          {canImpersonate && (
            <DropdownMenuItem onClick={onImpersonate}>
              <Eye aria-hidden="true" />
              View as user
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onLogout}>
          <LogOut aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * WP2.B · Below lg (phones and tablets) the top bar has no room for the role, so it sits here, under the name: the same
 * tag and (?) as the top bar's for the page underneath. Mounted only while the menu is open (the popup unmounts when
 * closed), so it reads nothing until then.
 */
function AccountMenuRole() {
  const { tag } = useTopBarRole()
  if (!tag) return null
  return (
    <div data-slot="account-menu-role" className="px-1.5 pt-2 lg:hidden">
      <TopBarRoleTagView tag={tag} />
    </div>
  )
}

const THEME_CHOICES: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
]

/**
 * Light / dark / system, as the shared ThemeToggleTabs (components/shell/app-navbar.tsx) draws it, with each option named:
 * since the top bar's labelled flip went (WP2.B), this is the theme control staff reach, and an icon-only tab is
 * announced without a name.
 */
function ThemeChoice({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()
  return (
    <Tabs value={theme} onValueChange={(value) => setTheme(value as Theme)} className={className}>
      <TabsList className="w-full">
        {THEME_CHOICES.map(({ value, label, icon: Icon }) => (
          <TabsTrigger key={value} value={value} aria-label={label} title={label} className="h-6 flex-1">
            <Icon className="size-4" aria-hidden="true" />
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
