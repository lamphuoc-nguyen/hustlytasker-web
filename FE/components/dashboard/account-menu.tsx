"use client"

import Link from "next/link"
import { BarChart3, Bell, Check, Eye, LogOut, Plus, Settings, User, Users, Wallet } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import type { PresenceStatus } from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { ThemeToggleTabs } from "@/components/shell/app-navbar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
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
  workspace: AccountWorkspace | null
  workspaces: AccountWorkspace[]
  onSelectWorkspace: (workspace: AccountWorkspace) => void
  onCreateWorkspace: () => void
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
 * Everything about "me" behind the avatar at the foot of the rail: theme, presence, workspace switch,
 * profile/settings, impersonation and logout. The workspace switcher lives here rather than in the
 * navbar — the Velox navbar only shows where you are, not a menu.
 */
export default function AccountMenu({
  user,
  workspace,
  workspaces,
  onSelectWorkspace,
  onCreateWorkspace,
  onLogout,
  presenceStatus,
  onPresenceStatusChange,
  canSeeReports = false,
  canImpersonate = false,
  onImpersonate,
}: AccountMenuProps) {
  const initials = getInitials(user.name)
  const activeStatus = statuses.find((s) => s.value === presenceStatus) ?? statuses[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account"
        className={cn(
          "flex w-12 flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] leading-none font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground",
          "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        )}
      >
        <span className="relative">
          <Avatar className="size-7">
            <AvatarImage src={user.avatarUrl} alt={user.name} />
            <AvatarFallback className="bg-secondary text-[10px] font-semibold text-secondary-foreground">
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

        <div className="py-2.5">
          <ThemeToggleTabs />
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

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <span className="flex min-w-0 items-center gap-2">
              <Avatar className="size-4 rounded-sm">
                <AvatarImage src={workspace?.avatarUrl} alt="" />
                <AvatarFallback className="rounded-sm text-[8px]">
                  {workspace?.name.slice(0, 1).toUpperCase() ?? "?"}
                </AvatarFallback>
              </Avatar>
              <span className="truncate">{workspace?.name ?? "No workspace"}</span>
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-60">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
            </DropdownMenuGroup>
            {workspaces.map((w) => (
              <DropdownMenuItem key={w.id} onClick={() => onSelectWorkspace(w)}>
                <span className="truncate">{w.name}</span>
                {workspace?.id === w.id && (
                  <Check className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
                )}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onCreateWorkspace}>
              <Plus aria-hidden="true" />
              Create workspace
            </DropdownMenuItem>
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
