"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import {
  archiveNotification,
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api"
import type { NotificationResponse } from "@/lib/api"
// QA S5 (BUG-S5-007 family): English only — the backend's own text is Vietnamese ("Không có quyền truy cập"),
// which reached the bell's toasts straight from `err.message`.
import { apiErrorMessage } from "@/lib/api-error-messages"
import { toast } from "@/components/ui/toast"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { usePolling } from "@/lib/hooks/use-polling"

/** How often the bell polls `/unread-count` — matches the backend's own comment ("chuông poll 30 giây một lần"). */
const UNREAD_POLL_MS = 30_000

/** How many recent notifications the bell dropdown shows — the full list lives on /dashboard/notifications. */
const BELL_LIMIT = 8

interface NotificationsState {
  /** Most recent non-archived notifications, newest first — feeds the bell dropdown only. */
  items: NotificationResponse[]
  unreadCount: number
  loading: boolean
  error: string | null
}

interface NotificationsContextValue extends NotificationsState {
  reload: () => void
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
  archive: (id: string) => Promise<void>
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null)

/**
 * Global unread badge + bell-dropdown feed — the same role `MyInvitationsProvider`
 * plays for pending invitations. Mount once in `DashboardShell`; the full
 * Notification Center page manages its own paginated list separately (it
 * needs unread/all tabs and cursor paging the bell doesn't).
 *
 * There is no "list archived notifications" endpoint — archiving a
 * notification removes it from every future `getNotifications` query
 * server-side, so `archive()` here just drops it from local state instead of
 * moving it anywhere.
 */
export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useCurrentUser()
  const [state, setState] = useState<NotificationsState>({
    items: [],
    unreadCount: 0,
    loading: true,
    error: null,
  })
  const [reloadToken, setReloadToken] = useState(0)

  const reload = useCallback(() => setReloadToken((t) => t + 1), [])

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!user) {
        setState({ items: [], unreadCount: 0, loading: false, error: null })
        return
      }
      setState((prev) => ({ ...prev, loading: true, error: null }))
      try {
        const { data } = await getNotifications({ limit: BELL_LIMIT })
        if (cancelled) return
        setState({ items: data.items, unreadCount: data.unreadCount, loading: false, error: null })
      } catch (err) {
        if (cancelled) return
        setState({
          items: [],
          unreadCount: 0,
          loading: false,
          error: apiErrorMessage(err, "Failed to load notifications."),
        })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [user, reloadToken])

  // Cheap polling so the badge count updates without an open socket event for it. Paused in a
  // hidden tab: this hook is mounted on every dashboard page, so it was the app's most constant
  // background request for a screen nobody was looking at.
  usePolling(
    async () => {
      try {
        const { data } = await getUnreadNotificationCount()
        setState((prev) => ({ ...prev, unreadCount: data.unreadCount }))
      } catch {
        // Non-fatal — the badge just stays stale until the next successful poll.
      }
    },
    UNREAD_POLL_MS,
    Boolean(user)
  )

  const markRead = useCallback(async (id: string) => {
    setState((prev) => {
      const target = prev.items.find((n) => n.id === id)
      if (!target || target.isRead) return prev
      return {
        ...prev,
        items: prev.items.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
        unreadCount: Math.max(0, prev.unreadCount - 1),
      }
    })
    try {
      await markNotificationRead(id)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't mark that as read",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
  }, [])

  const markAllRead = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      items: prev.items.map((n) => ({ ...n, isRead: true })),
      unreadCount: 0,
    }))
    try {
      await markAllNotificationsRead()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't mark everything as read",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
  }, [])

  const archive = useCallback(async (id: string) => {
    let wasUnread = false
    setState((prev) => {
      const target = prev.items.find((n) => n.id === id)
      wasUnread = !!target && !target.isRead
      return {
        ...prev,
        items: prev.items.filter((n) => n.id !== id),
        unreadCount: wasUnread ? Math.max(0, prev.unreadCount - 1) : prev.unreadCount,
      }
    })
    try {
      await archiveNotification(id)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't archive that",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
  }, [])

  const value = useMemo(
    () => ({ ...state, reload, markRead, markAllRead, archive }),
    [state, reload, markRead, markAllRead, archive]
  )

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext)
  if (!ctx) {
    throw new Error("useNotifications must be used within NotificationsProvider")
  }
  return ctx
}
