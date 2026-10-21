"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { isToday } from "date-fns"
import { Archive, Bell, Check, Settings } from "lucide-react"

import { cn } from "@/lib/utils"
import { ApiError, clearArchivedNotifications, getNotifications } from "@/lib/api"
import type { NotificationResponse } from "@/lib/api"
import { formatNotificationClock, getNotificationMeta, notificationHref } from "@/lib/notification-meta"
import { useNotifications } from "@/lib/hooks/use-notifications"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** VX-NOTIFICATIONS-001 — the drawn order: what needs you first, then everything, then what you put away. */
type Tab = "unread" | "all" | "archived"

const PAGE_SIZE = 20

/** Buckets a (newest-first) notification list into "Today" / "Earlier" sections for the inbox view. */
function groupByDay(items: NotificationResponse[]) {
  const today: NotificationResponse[] = []
  const earlier: NotificationResponse[] = []
  for (const n of items) {
    ;(isToday(new Date(n.createdAt)) ? today : earlier).push(n)
  }
  return [
    { label: "Today", items: today },
    { label: "Earlier", items: earlier },
  ].filter((group) => group.items.length > 0)
}

export default function NotificationsView() {
  const { unreadCount, markRead: bellMarkRead, markAllRead: bellMarkAllRead, archive: bellArchive } =
    useNotifications()

  const [tab, setTab] = useState<Tab>("unread")
  const [items, setItems] = useState<NotificationResponse[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [clearOpen, setClearOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [archivingId, setArchivingId] = useState<string | null>(null)

  const load = useCallback(async (activeTab: Tab) => {
    setLoading(true)
    setError(null)
    try {
      const { data } = await getNotifications({
        limit: PAGE_SIZE,
        unreadOnly: activeTab === "unread",
        archivedOnly: activeTab === "archived",
      })
      setItems(data.items)
      setNextCursor(data.nextCursor)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load notifications.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    async function run() {
      await load(tab)
    }
    run()
  }, [tab, load])

  async function loadMore() {
    if (!nextCursor) return
    setLoadingMore(true)
    try {
      const { data } = await getNotifications({
        cursor: nextCursor,
        limit: PAGE_SIZE,
        unreadOnly: tab === "unread",
        archivedOnly: tab === "archived",
      })
      setItems((prev) => [...prev, ...data.items])
      setNextCursor(data.nextCursor)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't load more",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setLoadingMore(false)
    }
  }

  function handleMarkRead(id: string) {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)))
    bellMarkRead(id)
  }

  function handleMarkAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })))
    bellMarkAllRead()
  }

  async function handleArchive(id: string) {
    setArchivingId(id)
    // Archiving removes a notification from every future query server-side,
    // so it drops out of both the All and Unread tabs immediately.
    setItems((prev) => prev.filter((n) => n.id !== id))
    await bellArchive(id)
    setArchivingId(null)
  }

  async function handleClearArchived() {
    setClearing(true)
    try {
      const { data } = await clearArchivedNotifications()
      setClearOpen(false)
      toast.add({
        type: "success",
        title: data.deleted > 0 ? `Deleted ${data.deleted} archived notification(s)` : "Nothing to clear",
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't clear archived notifications",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="font-heading text-2xl font-semibold text-foreground">Notifications</h1>
            <HelpTip topic="Notifications" content="Your updates and action items." />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{unreadCount} unread.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5 rounded-full"
            disabled={unreadCount === 0}
            onClick={handleMarkAllRead}
          >
            <Check className="size-3.5" />
            Mark all as read
          </Button>
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Tabs value={tab} onValueChange={(v) => v && setTab(v as Tab)}>
            <TabsList>
              <TabsTrigger value="unread">Unread</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="archived">Archived</TabsTrigger>
            </TabsList>
          </Tabs>
          {/* There is no unarchive: archiving is one-way, and saying so beats a button that doesn't exist. */}
          <HelpTip
            label="About archiving notifications"
            content={[
              "Hover any row to archive it; on a touch screen every row shows an Archive button. Archived ones move to the Archived tab.",
              "Archived notifications stay here until you clear them. Clearing deletes them for good.",
            ]}
          />
        </div>
        <button
          type="button"
          onClick={() => setClearOpen(true)}
          className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
        >
          Clear archived
        </button>
      </div>

      <Card className="flex flex-col overflow-hidden p-0">
        {loading ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">Loading…</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
            <Bell className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {tab === "unread"
                ? "You're all caught up."
                : tab === "archived"
                  ? "Nothing archived."
                  : "No notifications yet."}
            </p>
          </div>
        ) : (
          <div className="flex flex-col">
            {groupByDay(items).map((group) => (
              <div key={group.label}>
                <div className="bg-muted/40 px-5 py-1.5 text-xs font-medium text-muted-foreground">{group.label}</div>
                <div className="flex flex-col divide-y divide-border">
                  {group.items.map((n) => {
                    const meta = getNotificationMeta(n.type)
                    const Icon = meta.icon
                    const body = (
                      <>
                        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", meta.className)}>
                          <Icon className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={cn("text-sm", n.isRead ? "text-foreground" : "font-semibold text-foreground")}>
                            {n.title}
                          </p>
                          {n.body && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{n.body}</p>}
                        </div>
                      </>
                    )
                    const href = notificationHref(n)
                    return (
                      <div key={n.id} className="group flex items-center gap-3 px-5 py-3 hover:bg-muted/40">
                        {href ? (
                          <Link
                            href={href}
                            onClick={() => handleMarkRead(n.id)}
                            className="flex min-w-0 flex-1 items-center gap-3"
                          >
                            {body}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            {body}
                          </button>
                        )}
                        {!n.isRead && <span className="size-2 shrink-0 rounded-full bg-primary" />}
                        <div className="relative h-5 w-20 shrink-0 text-right [@media(hover:none)]:flex [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:items-center [@media(hover:none)]:gap-3">
                          <span
                            className={cn(
                              "absolute inset-0 text-xs text-muted-foreground transition-opacity [@media(hover:none)]:static",
                              tab !== "archived" && "group-hover:opacity-0 group-focus-within:opacity-0"
                            )}
                          >
                            {formatNotificationClock(n.createdAt)}
                          </span>
                          {tab !== "archived" && (
                            <button
                              type="button"
                              disabled={archivingId === n.id}
                              onClick={() => handleArchive(n.id)}
                              className="absolute inset-0 flex items-center justify-end gap-1 text-xs font-medium text-foreground opacity-0 transition-opacity hover:underline focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-50 [@media(hover:none)]:static [@media(hover:none)]:px-1 [@media(hover:none)]:py-2 [@media(hover:none)]:opacity-100"
                            >
                              <Archive className="size-3.5" />
                              Archive
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {nextCursor && (
        <Button variant="outline" onClick={loadMore} disabled={loadingMore} className="self-center">
          {loadingMore ? "Loading…" : "Load more"}
        </Button>
      )}

      {/* VX-NOTIFICATIONS-001 — what gets sent at all, and by which channel, is a page of its own. */}
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5 self-start"
        nativeButton={false}
        render={<Link href="/dashboard/notifications/preferences" />}
      >
        <Settings className="size-3.5" />
        Notification preferences
      </Button>

      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clear archived notifications?</DialogTitle>
            <DialogDescription>
              This permanently deletes every notification you&apos;ve archived — there&apos;s no list to
              preview first, and no undo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setClearOpen(false)} disabled={clearing}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleClearArchived} disabled={clearing}>
              {clearing ? "Clearing..." : "Clear archived"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
