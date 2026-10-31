"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bell, BellOffIcon, ChevronRight, Inbox, MailCheck, Plus, ScrollText } from "lucide-react"

import { cn } from "@/lib/utils"
import { canManageWorkspace } from "@/lib/access"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { useNotifications } from "@/lib/hooks/use-notifications"
import {
  brandFolderHref,
  brandFolderIdFromPath,
  projectIdFromPath,
  projectTrail,
  useClientTree,
} from "@/lib/hooks/use-client-tree"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { monthFolderHref, withFolderScope } from "@/lib/folder-navigation"
import WorkspaceSwitcher from "@/components/dashboard/workspace-switcher"
import { TopBarRoleTagView, useTopBarRole } from "@/components/dashboard/top-bar-role"
import { formatRelativeTime, getNotificationMeta, notificationHref } from "@/lib/notification-meta"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import AppNavbar, { NavbarSearch } from "@/components/shell/app-navbar"
import NavSearchDialog from "@/components/dashboard/nav-search-dialog"
import { GettingStartedChip } from "@/components/dashboard/getting-started-card"
import NotificationLogDialog from "@/components/dashboard/notification-log-dialog"
import WhatsNewPanel from "@/components/dashboard/whats-new-panel"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"

interface DashboardNavbarProps {
  /** Null while there's no active workspace yet (none created, or still loading). */
  workspaceName: string | null
  workspacesLoading?: boolean
  onCreateWorkspace?: () => void
  /** The pointer to What's New waits while the first-login welcome is up. */
  whatsNewHintHidden?: boolean
}

/**
 * Where am I, and as whom (WP2.B): the trail follows the levels — Agency (the switcher) › Board › Brand › Project — and
 * the viewer's role for this page sits right after it. Agency-wide pages (Global View, HQ, Storage, Salary, Action
 * Items, Discussions…) stop at the agency: they are about every board, so no board is named there. Then search,
 * notifications, What's New, the managers' logs (one menu) and Action Items. The theme lives in the Account menu.
 */
export default function DashboardNavbar({
  workspacesLoading = false,
  onCreateWorkspace,
  whatsNewHintHidden = false,
}: DashboardNavbarProps) {
  const pathname = usePathname()
  const { byId, brandFolders } = useClientTree()
  const { notifications, unreadCount, markRead, markAllRead } = useNotificationList()
  // VX-NAV-SEARCH-001 - the navbar search opens a dialog over the sidebar tree.
  const [searchOpen, setSearchOpen] = useState(false)
  // Timeliner's "Notification log": what went out to the team (admins).
  const [logOpen, setLogOpen] = useState(false)
  // VX-E02: the getting-started chip is for people who can do the steps (agency owners/admins).
  const { profile, profileFolders, workspaceId, workspaceRole } = useActiveWorkspace()
  const roleView = useTopBarRole()
  const canSetUp = profile?.role === "OWNER" || profile?.role === "ADMIN"
  const isManager = canManageWorkspace(workspaceRole)
  // The top bar's inbox: what's waiting on you (client requests, invitations).
  const pendingRequests = usePendingClientRequestCount(workspaceId, isManager)
  const { invitations } = useMyInvitations()
  const actionItems = pendingRequests + invitations.length

  // The board crumb names the board this page stands in; an agency-wide page names none (it isn't about one board).
  const board = roleView.scope.kind === "agency" ? null : roleView.board
  // Brand folder and project crumbs belong to the board's own tree (brand folder and project pages).
  const trail = board ? projectTrail(byId, projectIdFromPath(pathname), brandFolders) : { folder: null, nodes: [] }
  // On the folder-scope page itself the folder is the last crumb; on a project page it is the one before the brand.
  const openFolderId = board ? brandFolderIdFromPath(pathname) : null
  const folderCrumb = openFolderId ? (brandFolders.find((f) => f.id === openFolderId) ?? null) : trail.folder
  const lastCrumb = trail.nodes.length > 0 ? "project" : folderCrumb ? "folder" : "board"
  // Screen readers hear which crumb is this page (the board crumb on a page that only acts on the board is not).
  const currentIf = (href: string) => (href.split("?")[0] === pathname ? ("page" as const) : undefined)
  const boardHref = board ? monthFolderHref(board.id) : null
  const folderHref = folderCrumb ? withFolderScope(brandFolderHref(folderCrumb.id), workspaceId) : null

  return (
    <AppNavbar
      left={
        workspacesLoading ? (
          <span className="text-sm text-muted-foreground">Loading…</span>
        ) : !profile ? (
          <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={onCreateWorkspace}>
            <Plus className="size-4" />
            Create agency
          </Button>
        ) : (
          <div className="flex min-w-0 items-center gap-3 text-sm">
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1">
              {/* The agency level: its name is the switcher (in the foreground colour, as before). */}
              <WorkspaceSwitcher onCreateWorkspace={onCreateWorkspace} />
              {board && boardHref && (
                <span className="hidden min-w-0 items-center gap-1 text-muted-foreground md:flex">
                  <ChevronRight className="size-3 shrink-0" aria-hidden="true" />
                  <Link
                    href={boardHref}
                    aria-current={currentIf(boardHref)}
                    className={cn("truncate hover:text-foreground", lastCrumb === "board" && "text-foreground")}
                  >
                    {board.name}
                  </Link>
                  {/* VX-NAV-FOLDER-SAVED-001 — a folder is a place you can stand in now, so it gets a crumb. */}
                  {folderCrumb && folderHref && (
                    <>
                      <ChevronRight className="size-3 shrink-0" aria-hidden="true" />
                      <Link
                        href={folderHref}
                        aria-current={currentIf(folderHref)}
                        className={cn("truncate hover:text-foreground", lastCrumb === "folder" && "text-foreground")}
                      >
                        {folderCrumb.name}
                      </Link>
                    </>
                  )}
                  {trail.nodes.map((node, i) => {
                    const href = withFolderScope(`/dashboard/projects/${node.id}`, workspaceId)
                    return (
                      <Fragment key={node.id}>
                        <ChevronRight className="size-3 shrink-0" aria-hidden="true" />
                        <Link
                          href={href}
                          aria-current={currentIf(href)}
                          className={cn(
                            "truncate hover:text-foreground",
                            i === trail.nodes.length - 1 && "text-foreground"
                          )}
                        >
                          {node.name}
                        </Link>
                      </Fragment>
                    )
                  })}
                </span>
              )}
            </nav>
            {/* As whom. Below lg the bar has no room beside the search and icons (the switcher would run over the tag), so
                there it sits in the Account menu's header instead. Here it truncates rather than pushing the trail. */}
            <TopBarRoleTagView tag={roleView.tag} className="hidden max-w-72 min-w-0 lg:inline-flex" />
          </div>
        )
      }
      right={
        <>
          {canSetUp && profile && <GettingStartedChip profileId={profile.id} />}
          <div className="hidden w-56 md:block lg:w-72">
            <NavbarSearch onOpen={() => setSearchOpen(true)} />
          </div>
          <NavSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
          <NotificationsMenu
            notifications={notifications}
            unreadCount={unreadCount}
            markRead={markRead}
            markAllRead={markAllRead}
          />

          <WhatsNewPanel hintHidden={whatsNewHintHidden} />
          {/* The same people see the same logs as before (board managers), now behind one button. */}
          {isManager && (
            <LogsMenu
              active={logOpen || pathname.startsWith("/dashboard/audit-log")}
              onOpenNotificationLog={workspaceId ? () => setLogOpen(true) : null}
            />
          )}
          {isManager && workspaceId && logOpen && (
            <NotificationLogDialog
              open={logOpen}
              onOpenChange={setLogOpen}
              workspaceId={workspaceId}
              // QA S6 (BUG-S6-007): the FOLDER's name. The log is folder-scoped
              // (/workspaces/{id}/notification-log) but the AGENCY's name was passed here, so its description read
              // "What Velox Agency told the team…" over one folder's entries.
              workspaceName={profileFolders.find((f) => f.id === workspaceId)?.name ?? null}
              profileId={profile?.id ?? null}
            />
          )}
          <TopBarLink
            href="/dashboard/inbox"
            label="Action Items"
            icon={Inbox}
            count={actionItems}
            active={pathname.startsWith("/dashboard/inbox")}
          />
        </>
      }
    />
  )
}

/**
 * The bell's list. "Mark all as read" clears the dropdown entirely rather than leaving read rows behind; a fresh unread
 * notification brings the list back.
 */
function useNotificationList() {
  const { items, unreadCount, markRead, markAllRead } = useNotifications()
  const [dismissed, setDismissed] = useState(false)
  // Adjusted during render rather than in an effect, so there's no extra pass.
  const [seenUnreadCount, setSeenUnreadCount] = useState(unreadCount)
  if (unreadCount !== seenUnreadCount) {
    setSeenUnreadCount(unreadCount)
    if (unreadCount > 0) setDismissed(false)
  }
  return {
    notifications: dismissed ? [] : items,
    unreadCount,
    markRead,
    markAllRead: () => {
      markAllRead()
      setDismissed(true)
    },
  }
}

type NotificationList = ReturnType<typeof useNotificationList>

function NotificationsMenu({ notifications, unreadCount, markRead, markAllRead }: NotificationList) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="relative" aria-label="Notifications" />}
      >
        <Bell className="size-[18px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <Badge
            variant="destructive"
            size="sm"
            className="absolute -top-1.5 -right-2 rounded-full px-1"
            aria-hidden="true"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </Badge>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80" align="end" sideOffset={8}>
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between">
            <span>Notifications</span>
            <button
              className="text-xs font-normal text-foreground underline-offset-2 hover:underline disabled:pointer-events-none disabled:text-muted-foreground disabled:no-underline"
              disabled={unreadCount === 0}
              onClick={markAllRead}
            >
              Mark all as read
            </button>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {notifications.length === 0 ? (
              <Empty className="bg-transparent py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BellOffIcon />
                  </EmptyMedia>
                  <EmptyTitle>No notifications</EmptyTitle>
                  <EmptyDescription>When you get notifications, they&apos;ll show up here.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              notifications.map((notification) => {
                const meta = getNotificationMeta(notification.type)
                const Icon = meta.icon
                const content = (
                  <>
                    <span
                      className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full", meta.className)}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <div className="flex flex-1 flex-col gap-px">
                      <p className="leading-snug font-medium">{notification.title}</p>
                      <span className="text-muted-foreground">{formatRelativeTime(notification.createdAt)}</span>
                    </div>
                    {!notification.isRead && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />}
                  </>
                )
                const href = notificationHref(notification)
                return href ? (
                  <DropdownMenuItem
                    key={notification.id}
                    className="flex items-start gap-2 py-1"
                    render={<Link href={href} />}
                    onClick={() => markRead(notification.id)}
                  >
                    {content}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    key={notification.id}
                    className="flex items-start gap-2 py-1"
                    onClick={() => markRead(notification.id)}
                  >
                    {content}
                  </DropdownMenuItem>
                )
              })
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="justify-center" render={<Link href="/dashboard/notifications" />}>
            View all notifications
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Activity log and Notification log, once two equal icons, now one "Logs" menu (AUDIT 4.2). Shown to the same people
 * as before; the Notification log needs a board to read from, as before.
 */
function LogsMenu({ active, onOpenNotificationLog }: { active: boolean; onOpenNotificationLog: (() => void) | null }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant={active ? "secondary" : "ghost"} size="icon" aria-label="Logs" title="Logs" />}
      >
        <ScrollText className="size-[18px]" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end" sideOffset={8}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Logs</DropdownMenuLabel>
          <DropdownMenuItem render={<Link href="/dashboard/audit-log" />}>
            <ScrollText aria-hidden="true" />
            Activity log
          </DropdownMenuItem>
          {onOpenNotificationLog && (
            <DropdownMenuItem onClick={onOpenNotificationLog}>
              <MailCheck aria-hidden="true" />
              Notification log
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** An icon in the top bar that goes to a page, with an optional count badge. */
function TopBarLink({
  href,
  label,
  icon: Icon,
  count = 0,
  active = false,
}: {
  href: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  count?: number
  active?: boolean
}) {
  return (
    <Link
      href={href}
      aria-label={count > 0 ? `${label} (${count})` : label}
      title={label}
      className={cn(buttonVariants({ variant: active ? "secondary" : "ghost", size: "icon" }), "relative")}
    >
      <Icon className="size-[18px]" aria-hidden="true" />
      {count > 0 && (
        <Badge size="sm" className="absolute -top-1.5 -right-2 rounded-full px-1 text-[11px]" aria-hidden="true">
          {count > 9 ? "9+" : count}
        </Badge>
      )}
    </Link>
  )
}
