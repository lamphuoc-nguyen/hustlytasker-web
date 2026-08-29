"use client"

import { useState } from "react"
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
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  User,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { useTheme, type Theme } from "@/lib/hooks/use-theme"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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

const notifications = [
  {
    id: "1",
    user: "Sarah",
    avatar:
      "https://images.unsplash.com/photo-1519699047748-de8e457a634e?w=96&h=96&dpr=2&q=80",
    initials: "SC",
    action: "commented on",
    target: "Design System v2",
    time: "2 min ago",
    unread: false,
  },
  {
    id: "2",
    user: "James Wilson",
    avatar:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=96&h=96&dpr=2&q=80",
    initials: "JW",
    action: "shared",
    target: "Q4 Report",
    time: "1 hour ago",
    unread: true,
  },
  {
    id: "3",
    user: "Emily Davis",
    avatar:
      "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=96&h=96&dpr=2&q=80",
    initials: "ED",
    action: "invited you to",
    target: "Project Alpha",
    time: "3 hours ago",
    unread: false,
  },
]

interface Workspace {
  id: string
  name: string
  avatarUrl?: string
}

interface DashboardNavbarProps {
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
  /** Null while there's no active workspace yet (none created, or still loading). */
  workspace: Workspace | null
  workspaces: Workspace[]
  workspacesLoading?: boolean
  onSelectWorkspace?: (workspace: Workspace) => void
  onCreateWorkspace?: () => void
  user: { name: string; email: string; avatarUrl?: string }
  notificationCount?: number
  onLogout?: () => void
}

export default function DashboardNavbar({
  sidebarCollapsed,
  onToggleSidebar,
  workspace,
  workspaces,
  workspacesLoading = false,
  onSelectWorkspace,
  onCreateWorkspace,
  user,
  notificationCount = 0,
  onLogout,
}: DashboardNavbarProps) {
  const initials = getInitials(user.name)

  const { theme, setTheme } = useTheme()
  const [status, setStatus] = useState("available")
  const activeStatus = statuses.find((s) => s.value === status) || statuses[0]

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-background px-4 sm:px-6">
      <button
        type="button"
        onClick={onToggleSidebar}
        title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="hidden shrink-0 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:inline-flex"
      >
        {sidebarCollapsed ? (
          <PanelLeftOpen className="size-[18px]" />
        ) : (
          <PanelLeftClose className="size-[18px]" />
        )}
      </button>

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
            {notificationCount > 0 && (
              <Badge
                variant="destructive"
                size="sm"
                className="absolute -top-1.5 -right-2 rounded-full px-1"
                aria-hidden="true"
              >
                {notificationCount > 9 ? "9+" : notificationCount}
              </Badge>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-80" align="end" sideOffset={8}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center justify-between">
                <span>Notifications</span>
                <button className="text-xs font-normal text-foreground underline-offset-2 hover:underline">
                  Mark all as read
                </button>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {notifications.map((notification) => (
                  <DropdownMenuItem
                    key={notification.id}
                    className="flex items-start gap-2 py-1"
                  >
                    <Avatar className="mt-0.5 size-6 shrink-0">
                      <AvatarImage
                        src={notification.avatar}
                        alt={notification.user}
                      />
                      <AvatarFallback>{notification.initials}</AvatarFallback>
                    </Avatar>
                    <div className="flex flex-1 flex-col gap-px">
                      <p className="leading-snug">
                        <span className="font-medium">{notification.user}</span>{" "}
                        <span className="text-muted-foreground">
                          {notification.action}
                        </span>{" "}
                        <span className="font-medium">{notification.target}</span>
                      </p>
                      <span className="text-muted-foreground">
                        {notification.time}
                      </span>
                    </div>
                    {notification.unread && (
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="justify-center">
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
