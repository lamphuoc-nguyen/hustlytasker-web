"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bell, BellOffIcon, ChevronRight, Inbox, MailCheck, Moon, Plus, ScrollText, Sun } from "lucide-react"

import { cn } from "@/lib/utils"
import { canManageWorkspace } from "@/lib/access"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { useNotifications } from "@/lib/hooks/use-notifications"
import { useTheme } from "@/lib/hooks/use-theme"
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
import { formatRelativeTime, getNotificationMeta, notificationHref } from "@/lib/notification-meta"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import AppNavbar, { NavbarSearch } from "@/components/shell/app-navbar"
import NavSearchDialog from "@/components/dashboard/nav-search-dialog"
import { GettingStartedChip } from "@/components/dashboard/getting-started-card"
import NotificationLogDialog from "@/components/dashboard/notification-log-dialog"
import WhatsNewPopover from "@/components/dashboard/whats-new-popover"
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
}

/**
 * Workspace/team switching, the current folder and project trail, search and notifications.
 */
export default function DashboardNavbar({
  workspacesLoading = false,
  onCreateWorkspace,
}: DashboardNavbarProps) {
  const pathname = usePathname()
  const { byId, brandFolders } = useClientTree()
  const trail = projectTrail(byId, projectIdFromPath(pathname), brandFolders)
  // On the folder-scope page itself the folder is the last crumb; on a project page it is the one before the brand.
  const openFolderId = brandFolderIdFromPath(pathname)
  const folderCrumb = openFolderId ? (brandFolders.find((f) => f.id === openFolderId) ?? null) : trail.folder
  const { items: notifications, unreadCount, markRead, markAllRead } = useNotifications()
  // "Mark all as read" clears the bell dropdown entirely rather than leaving
  // read rows behind; a fresh unread notification brings the list back.
  const [dismissed, setDismissed] = useState(false)
  // VX-NAV-SEARCH-001 - the navbar search opens a dialog over the sidebar tree.
  const [searchOpen, setSearchOpen] = useState(false)
  // Timeliner's "Notification log": what went out to the team (admins).
  const [logOpen, setLogOpen] = useState(false)
  // Adjusted during render rather than in an effect, so there's no extra pass.
  const [seenUnreadCount, setSeenUnreadCount] = useState(unreadCount)
  if (unreadCount !== seenUnreadCount) {
    setSeenUnreadCount(unreadCount)
    if (unreadCount > 0) setDismissed(false)
  }
  const visibleNotifications = dismissed ? [] : notifications
  // VX-E02: the getting-started chip is for people who can do the steps (agency owners/admins).
  const { profile, workspaceId, workspaceRole, selectedFolderId, profileFolders } = useActiveWorkspace()
  const monthFolder = profileFolders.find((folder) => folder.id === (selectedFolderId ?? workspaceId))
  const showSourceFolder = selectedFolderId !== null || pathname !== "/dashboard/tasks"
  const canSetUp = profile?.role === "OWNER" || profile?.role === "ADMIN"
  const isManager = canManageWorkspace(workspaceRole)
  // The top bar's inbox: what's waiting on you (client requests, invitations).
  const pendingRequests = usePendingClientRequestCount(workspaceId, isManager)
  const { invitations } = useMyInvitations()
  const actionItems = pendingRequests + invitations.length

  return (
    <AppNavbar
      left={
        workspacesLoading ? (
          <span className="text-sm text-muted-foreground">Loading...</span>
        ) : !profile ? (
          <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={onCreateWorkspace}>
            <Plus className="size-4" />
            Create workspace
          </Button>
        ) : (
          <div className="flex min-w-0 items-center gap-6 text-sm">
            <WorkspaceSwitcher onCreateWorkspace={onCreateWorkspace} />
            <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-muted-foreground md:flex">
              <Link href="/dashboard/tasks" className="shrink-0 hover:text-foreground">
                Global View
              </Link>
              {showSourceFolder && monthFolder && (
                <>
                  <ChevronRight className="size-3 shrink-0" />
                  <Link href={monthFolderHref(monthFolder.id)} className="truncate hover:text-foreground" title="Folder">
                    {monthFolder.name}
                  </Link>
                </>
              )}
              {/* VX-NAV-FOLDER-SAVED-001 — a folder is a place you can stand in now, so it gets a crumb. */}
              {folderCrumb && (
                <>
                  <ChevronRight className="size-3 shrink-0" />
                  <Link
                    href={withFolderScope(brandFolderHref(folderCrumb.id), workspaceId)}
                    className={cn("truncate hover:text-foreground", trail.nodes.length === 0 && "text-foreground")}
                  >
                    {folderCrumb.name}
                  </Link>
                </>
              )}
              {trail.nodes.map((node, i) => (
                <Fragment key={node.id}>
                  <ChevronRight className="size-3 shrink-0" />
                  <Link
                    href={withFolderScope(`/dashboard/projects/${node.id}`, workspaceId)}
                    className={cn("truncate hover:text-foreground", i === trail.nodes.length - 1 && "text-foreground")}
                  >
                    {node.name}
                  </Link>
                </Fragment>
              ))}
            </nav>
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
                    onClick={() => {
                      markAllRead()
                      setDismissed(true)
                    }}
                  >
                    Mark all as read
                  </button>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  {visibleNotifications.length === 0 ? (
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
                    visibleNotifications.map((notification) => {
                      const meta = getNotificationMeta(notification.type)
                      const Icon = meta.icon
                      const content = (
                        <>
                          <span
                            className={cn(
                              "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
                              meta.className,
                            )}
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

          <WhatsNewPopover />
          {isManager && (
            <TopBarLink
              href="/dashboard/audit-log"
              label="Activity log"
              icon={ScrollText}
              active={pathname.startsWith("/dashboard/audit-log")}
            />
          )}
          {isManager && workspaceId && (
            <>
              <Button
                variant={logOpen ? "secondary" : "ghost"}
                size="icon"
                aria-label="Notification log"
                title="Notification log"
                onClick={() => setLogOpen(true)}
              >
                <MailCheck className="size-[18px]" aria-hidden="true" />
              </Button>
              {logOpen && (
                <NotificationLogDialog
                  open={logOpen}
                  onOpenChange={setLogOpen}
                  workspaceId={workspaceId}
                  workspaceName={profile?.name ?? null}
                  profileId={profile?.id ?? null}
                />
              )}
            </>
          )}
          <TopBarLink
            href="/dashboard/inbox"
            label="Action Items"
            icon={Inbox}
            count={actionItems}
            active={pathname.startsWith("/dashboard/inbox")}
          />

          <ThemeSwitch />
        </>
      }
    />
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
        <Badge size="sm" className="absolute -top-1.5 -right-2 rounded-full px-1" aria-hidden="true">
          {count > 9 ? "9+" : count}
        </Badge>
      )}
    </Link>
  )
}

/**
 * One-click light/dark flip. "System" stays reachable from the Account menu's three-way toggle. The icon
 * follows the `dark` class via CSS and the current theme is only read on click, so the server render
 * (which can't know the theme) matches the client's.
 */
function ThemeSwitch() {
  const { setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle light/dark theme"
      onClick={() => setTheme(document.documentElement.classList.contains("dark") ? "light" : "dark")}
    >
      <Sun className="size-[18px] dark:hidden" />
      <Moon className="hidden size-[18px] dark:block" />
    </Button>
  )
}
