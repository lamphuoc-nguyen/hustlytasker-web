"use client"

import { useCallback, useId, useRef, useState } from "react"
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
import type { PresenceStatus, UserResponse } from "@/lib/api"
import { canManageWorkspace, hasFullAccess } from "@/lib/access"
import { canReadPayroll } from "@/lib/payroll-access"
import {
  MY_PAY_LABEL,
  allNavItems,
  lockedSentence,
  pageAccess,
  type NavItem,
  type PageAccess,
  type PageViewer,
} from "@/lib/dashboard-nav"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { useTheme, type Theme } from "@/lib/hooks/use-theme"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { LOCK_BADGE_GROUP, LOCKED_ENTRY_TONE, LockBadge } from "@/components/ui/lock-badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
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

// ---- Locked entries in the menus (owner decision D2, PLAN §5 WP3.B) ----
// Every surface that lists pages — HQ's tiles, this menu, the Browse sheet and the rail (components/dashboard/
// dashboard-sidebar.tsx) — decides each entry with the same `pageAccess` (lib/dashboard-nav.ts, WP2.C) for the same
// viewer, so a page is open, locked or "My pay" in the same way everywhere. A locked entry stays where it was, is not a
// link, is `aria-disabled`, keyboard-reachable and read as "<Page>, locked", carries the glowing corner lock and says
// why in a tooltip (or a (?) where a row has room). Presentation only: nothing here opens what `pageAccess` keeps shut,
// each page keeps its own check of a direct URL, unchanged, and so does the server.

/** What the menus decide their page entries from — built once by the shell ({@link useMenuPages}). */
export interface MenuPages {
  /** The viewer `pageAccess` reads: the same inputs HQ's tiles use (components/dashboard/hq/hq-view.tsx). */
  viewer: PageViewer
  /** Nothing is loading any more, yet the account or the board access is missing: that read failed. */
  checkFailed: boolean
  /**
   * A surface that can show a locked entry was opened: from now on the board's Owners are read for the "Ask …" line.
   * Nothing is read before (or when nothing is locked).
   */
  onAskNamesWanted?: () => void
}

/** A still-undecided entry once the read has failed (the same sentence as HQ's tiles). */
export const ACCESS_CHECK_FAILED = "Couldn't check your access to this page. Reload to try again."

/** At most this many names after "Ask …" (as on HQ). */
const MAX_ASK_NAMES = 3

/**
 * The menus' viewer, from what the API already sent: the account's role (`useCurrentUser`, passed in by the shell, which
 * reads it anyway), the active board's role and access, the agency role and the payroll reader rule — exactly the inputs
 * HQ's tiles build theirs from. The board's Owners (the "Ask …" names) are read only after a surface asked for them and
 * only while something is locked.
 */
export function useMenuPages({ user, userLoading }: { user: UserResponse | null; userLoading: boolean }): MenuPages {
  const { profile, workspaces, workspaceId, workspaceRole, access, accessLoading } = useActiveWorkspace()
  const [askNamesWanted, setAskNamesWanted] = useState(false)
  const base: PageViewer = {
    // Not loaded (or unreadable) is "unknown": no lock and no link until it's known.
    hasFullAccess: user ? hasFullAccess(user.role) : "unknown",
    canManageWorkspace: canManageWorkspace(workspaceRole),
    isTeamAdmin: profile?.role === "OWNER" || profile?.role === "ADMIN",
    access,
    payrollReader: canReadPayroll({ profileRole: profile?.role, access }),
    boardName: workspaces?.find((w) => w.id === workspaceId)?.name ?? null,
  }
  const readNames = askNamesWanted && allNavItems.some((item) => pageAccess(item, base).kind === "locked")
  const { members } = useWorkspaceMembers(readNames ? (profile?.id ?? null) : null, readNames ? workspaceId : null)
  const askNames = members
    .filter((member) => member.role === "OWNER" && member.userId !== user?.id)
    .map(memberDisplayName)
    .slice(0, MAX_ASK_NAMES)
  const onAskNamesWanted = useCallback(() => setAskNamesWanted(true), [])
  return {
    viewer: { ...base, askNames },
    checkFailed: !userLoading && !accessLoading && (!user || (!!workspaceId && !access)),
    onAskNamesWanted,
  }
}

/** The page entry behind a menu link; the menus never list a page `lib/dashboard-nav.ts` doesn't know. */
export function navItemFor(href: string): NavItem | undefined {
  return allNavItems.find((item) => item.href === href)
}

/**
 * A tooltip that explains a locked (or undecided) entry, opened the way HelpTip opens: hover and keyboard focus (the
 * design system's tooltip), a mouse press keeps it open, and a tap toggles it — touch has neither hover nor focus.
 * Pressing the entry never does anything else.
 */
export function useExplainTip(onOpen?: () => void) {
  const [open, setOpen] = useState(false)
  const pointerType = useRef("")
  const change = useCallback(
    (next: boolean) => {
      setOpen(next)
      if (next) onOpen?.()
    },
    [onOpen]
  )
  const triggerProps = {
    onPointerDown: (event: React.PointerEvent) => {
      pointerType.current = event.pointerType
    },
    onClick: (event: React.MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
      const by = pointerType.current
      pointerType.current = ""
      change(by === "touch" || by === "pen" ? !open : true)
    },
  }
  return { open, onOpenChange: change, triggerProps }
}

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
  /**
   * Who may open which agency page (D2): the shell's {@link useMenuPages}. Without it nothing is known yet, so a page with
   * a rule shows neither a link nor a lock.
   */
  pages?: MenuPages
  /** Shows "View as user" — system admins only. */
  canImpersonate?: boolean
  onImpersonate?: () => void
}

/** Nothing known: pages without a rule open, every other one waits (pageAccess "unknown"). */
const UNKNOWN_VIEWER: PageViewer = {
  hasFullAccess: "unknown",
  canManageWorkspace: false,
  isTeamAdmin: false,
  access: null,
  payrollReader: "unknown",
}

/**
 * The agency's pages in this menu, in menu order; each one's state is `pageAccess` of its entry in the page list. One
 * name per page (D3): each label is the page's name in that list (lib/dashboard-nav.ts).
 */
const AGENCY_PAGES: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/dashboard/settings/workspace", label: "Folder settings", icon: Settings },
  { href: "/dashboard/members", label: "Members", icon: Users },
  { href: "/dashboard/salary", label: "Salary", icon: Wallet },
  { href: "/dashboard/reports", label: "Reports & analytics", icon: BarChart3 },
]

/**
 * Account, presence, settings and logout. Agencies switch in the header; folders live in Projects.
 */
export default function AccountMenu({
  user,
  onLogout,
  presenceStatus,
  onPresenceStatusChange,
  pages,
  canImpersonate = false,
  onImpersonate,
}: AccountMenuProps) {
  const initials = getInitials(user.name)
  const themeLabelId = useId()
  const activeStatus = statuses.find((s) => s.value === presenceStatus) ?? statuses[0]
  const viewer = pages?.viewer ?? UNKNOWN_VIEWER
  const onAskNamesWanted = pages?.onAskNamesWanted

  return (
    <DropdownMenu onOpenChange={(open) => open && onAskNamesWanted?.()}>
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
        {/* VX-NAV-PROFILE-001 — running the agency, gathered where the account is: the parts of the app that are about
            the agency rather than about a project. D2: each entry is open, locked or "My pay" exactly as on HQ's tiles
            (`pageAccess`); a locked one stays in its place, and each page keeps its own check, unchanged. */}
        <DropdownMenuGroup>
          {AGENCY_PAGES.map(({ href, label, icon }) => {
            const item = navItemFor(href)
            return (
              <AgencyPageItem
                key={href}
                href={href}
                label={label}
                icon={icon}
                item={item}
                access={item ? pageAccess(item, viewer) : OPEN}
                checkFailed={pages?.checkFailed ?? false}
              />
            )
          })}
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

const OPEN: PageAccess = { kind: "open" }

/**
 * One agency page in the menu. Open: a link. My pay (Salary for someone who isn't a payroll reader, D2): a link to the
 * same route, named "My pay" — never a lock. Locked: the entry stays, explained. Not known yet: the name alone, without
 * a link or a lock (and, once the read has failed, the reason why).
 */
function AgencyPageItem({
  href,
  label,
  icon: Icon,
  item,
  access,
  checkFailed,
}: {
  href: string
  label: string
  icon: LucideIcon
  item: NavItem | undefined
  access: PageAccess
  checkFailed: boolean
}) {
  if (access.kind === "locked" && item) {
    return <ExplainedMenuItem icon={Icon} label={label} sentence={lockedSentence(item, access)} locked />
  }
  if (access.kind === "unknown") {
    return <ExplainedMenuItem icon={Icon} label={label} sentence={checkFailed ? ACCESS_CHECK_FAILED : null} />
  }
  return (
    <DropdownMenuItem render={<Link href={href} />} data-access={access.kind}>
      <Icon aria-hidden="true" />
      {access.kind === "myPay" ? MY_PAY_LABEL : label}
    </DropdownMenuItem>
  )
}

/**
 * A menu entry that goes nowhere: locked (the corner lock, read as "<Page>, locked"), or not decided yet. It stays a
 * menu item — reached with the arrow keys like its neighbours, `aria-disabled`, the menu kept open when it's pressed —
 * and its sentence is its accessible description and a tooltip (hover, keyboard focus, a press or a tap).
 */
function ExplainedMenuItem({
  icon: Icon,
  label,
  sentence,
  locked = false,
}: {
  icon: LucideIcon
  label: string
  sentence: string | null
  locked?: boolean
}) {
  const descriptionId = useId()
  const tip = useExplainTip()
  const itemProps = {
    "data-access": locked ? "locked" : "unknown",
    "aria-disabled": true,
    "aria-describedby": sentence ? descriptionId : undefined,
    closeOnClick: false,
    className: cn(
      LOCKED_ENTRY_TONE.name,
      LOCKED_ENTRY_TONE.cursor,
      locked && [LOCK_BADGE_GROUP, LOCKED_ENTRY_TONE.surface, "border border-border", LOCKED_ENTRY_TONE.edge]
    ),
  }
  const content = (
    <>
      <Icon aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        {label}
        {locked && <span className="sr-only">, locked</span>}
      </span>
      {locked && <LockBadge />}
    </>
  )
  if (!sentence) return <DropdownMenuItem {...itemProps}>{content}</DropdownMenuItem>
  return (
    <>
      <Tooltip open={tip.open} onOpenChange={tip.onOpenChange}>
        <TooltipTrigger closeOnClick={false} render={<DropdownMenuItem {...itemProps} {...tip.triggerProps} />}>
          {content}
        </TooltipTrigger>
        <TooltipContent side="right" align="start" className="block max-w-[min(300px,calc(100vw-2rem))] text-pretty">
          {sentence}
        </TooltipContent>
      </Tooltip>
      {/* The sentence for assistive tech, whether or not the tooltip shows. */}
      <span id={descriptionId} hidden>
        {sentence}
      </span>
    </>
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
