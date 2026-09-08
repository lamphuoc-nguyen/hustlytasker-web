"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  Building2,
  Check,
  ChevronDown,
  LifeBuoy,
  LogOut,
  Monitor,
  Moon,
  Phone,
  Plus,
  Search,
  MessageSquare,
  Bell,
  BellOffIcon,
  Settings,
  Sun,
  User,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { useTheme, type Theme } from "@/lib/hooks/use-theme"
import { useNotifications } from "@/lib/hooks/use-notifications"
import { formatRelativeTime, getNotificationMeta } from "@/lib/notification-meta"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"

const statuses = [
  { value: "available", label: "Available", color: "bg-green-500" },
  { value: "away", label: "Away", color: "bg-amber-500" },
  { value: "busy", label: "Busy", color: "bg-red-500" },
  { value: "offline", label: "Offline", color: "bg-gray-400" },
]

interface Workspace {
  id: string
  name: string
  avatarUrl?: string
}

interface DashboardNavbarProps {
  /** Null while there's no active workspace yet (none created, or still loading). */
  workspace: Workspace | null
  workspaces: Workspace[]
  workspacesLoading?: boolean
  onSelectWorkspace?: (workspace: Workspace) => void
  onCreateWorkspace?: () => void
  user: { name: string; email: string; avatarUrl?: string }
  onLogout?: () => void
}

export default function DashboardNavbar({
  workspace,
  workspaces,
  workspacesLoading = false,
  onSelectWorkspace,
  onCreateWorkspace,
  user,
  onLogout,
}: DashboardNavbarProps) {
  const initials = getInitials(user.name)

  const { theme, setTheme } = useTheme()
  const [status, setStatus] = useState("available")
  const activeStatus = statuses.find((s) => s.value === status) || statuses[0]
  const { items: notifications, unreadCount, markRead, markAllRead } = useNotifications()
  // "Mark all as read" clears the bell dropdown entirely rather than leaving
  // read rows behind; a fresh unread notification brings the list back.
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => {
    if (unreadCount > 0) setDismissed(false)
  }, [unreadCount])
  const visibleNotifications = dismissed ? [] : notifications

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-background px-4 sm:px-6">
      {workspacesLoading ? (
        <div className="flex shrink-0 items-center gap-2 rounded-lg bg-muted px-3 py-2.5 text-sm font-semibold text-muted-foreground">
          <span className="hidden sm:inline">Loading...</span>
        </div>
      ) : workspaces.length === 0 || !workspace ? (
        <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={onCreateWorkspace}>
          <Plus className="size-4" />
          Create workspace
        </Button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-lg bg-muted px-3 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted/70",
              "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            )}
          >
            <Avatar className="size-7 rounded-lg">
              <AvatarImage src={workspace.avatarUrl} alt={workspace.name} />
              <AvatarFallback className="rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
                {workspace.name.slice(0, 1).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="hidden max-w-40 truncate sm:inline">{workspace.name}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-66">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
            </DropdownMenuGroup>
            {workspaces.map((w) => (
              <DropdownMenuItem key={w.id} onClick={() => onSelectWorkspace?.(w)}>
                <div className="flex items-center gap-2">
                  <Avatar className="size-7 rounded-md">
                    <AvatarImage src={w.avatarUrl} alt={w.name} />
                    <AvatarFallback className="rounded-md text-[10px]">
                      {w.name.slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate">{w.name}</span>
                </div>
                {workspace.id === w.id && (
                  <Check
                    className="ml-auto size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={onCreateWorkspace}
              onSelect={(e) => e.preventDefault()}
            >
              <Plus aria-hidden="true" />
              Create workspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <div className="mx-auto hidden w-full max-w-sm md:block">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            placeholder="Type to search..."
            className="h-9 w-full rounded-full border border-border bg-muted/40 pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
      </div>

      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          title="Search"
          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
        >
          <Search className="size-[18px]" />
        </button>
        <button
          type="button"
          title="Messages"
          className="hidden rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
        >
          <MessageSquare className="size-[18px]" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="relative"
                aria-label="Notifications"
              />
            }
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
                      <EmptyDescription>
                        When you get notifications, they&apos;ll show up here.
                      </EmptyDescription>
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
                            meta.className
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                        <div className="flex flex-1 flex-col gap-px">
                          <p className="leading-snug font-medium">{notification.title}</p>
                          <span className="text-muted-foreground">
                            {formatRelativeTime(notification.createdAt)}
                          </span>
                        </div>
                        {!notification.isRead && (
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                        )}
                      </>
                    )
                    return notification.taskId ? (
                      <DropdownMenuItem
                        key={notification.id}
                        className="flex items-start gap-2 py-1"
                        render={<Link href={`/dashboard/tasks/${notification.taskId}`} />}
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

        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(
              "ml-1 flex items-center gap-2 rounded-lg py-1 pr-1.5 pl-1 text-sm font-medium text-foreground transition-colors hover:bg-muted",
              "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            )}
          >
            <Avatar className="size-7">
              <AvatarImage src={user.avatarUrl} alt={user.name} />
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <span className="hidden sm:inline">{user.name}</span>
            <ChevronDown className="hidden size-3.5 text-muted-foreground sm:inline" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64" sideOffset={8}>
            <div className="flex items-center gap-3 px-1.5 pt-1.5">
              <Avatar className="size-8">
                <AvatarImage src={user.avatarUrl} alt={user.name} />
                <AvatarFallback className="text-xs">{initials}</AvatarFallback>
              </Avatar>
              <div className="flex flex-col">
                <span className="text-sm font-medium text-popover-foreground">
                  {user.name}
                </span>
                <span className="text-xs text-muted-foreground">{user.email}</span>
              </div>
            </div>

            <div className="py-2.5">
              <Tabs
                value={theme}
                onValueChange={(value) => setTheme(value as Theme)}
              >
                <TabsList className="w-full">
                  <TabsTrigger value="light" className="h-6 flex-1">
                    <Sun className="size-4" aria-hidden="true" />
                  </TabsTrigger>
                  <TabsTrigger value="dark" className="h-6 flex-1">
                    <Moon className="size-4" aria-hidden="true" />
                  </TabsTrigger>
                  <TabsTrigger value="system" className="h-6 flex-1">
                    <Monitor className="size-4" aria-hidden="true" />
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <DropdownMenuGroup>
              <DropdownMenuItem
                onSelect={(e) => e.preventDefault()}
                className="justify-between"
              >
                <span className="flex items-center gap-2">
                  <Building2 aria-hidden="true" />
                  Your Companies
                </span>
                <Badge variant="secondary" size="sm" className="ml-auto">
                  12
                </Badge>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={(e) => e.preventDefault()}
                className="justify-between"
              >
                <span className="flex items-center gap-2">
                  <Phone aria-hidden="true" />
                  Your Numbers
                </span>
                <Badge variant="secondary" size="sm" className="ml-auto">
                  2
                </Badge>
              </DropdownMenuItem>
            </DropdownMenuGroup>

            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <span className="flex items-center gap-2">
                  <span
                    className={cn(
                      "mx-1.25 size-2 rounded-full",
                      activeStatus.color
                    )}
                  />
                  {activeStatus.label}
                </span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-40">
                {statuses.map((s) => (
                  <DropdownMenuItem
                    key={s.value}
                    onClick={() => setStatus(s.value)}
                    className="justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <span className={cn("size-2 rounded-full", s.color)} />
                      {s.label}
                    </span>
                    {status === s.value && (
                      <Check
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link href="/dashboard/profile" />}>
                <User aria-hidden="true" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/dashboard/settings" />}>
                <Settings aria-hidden="true" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                <LifeBuoy aria-hidden="true" />
                Help Center
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onLogout}>
              <LogOut aria-hidden="true" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
