import { isToday, isYesterday, format } from "date-fns"
import {
  Bell,
  Building,
  CheckCircle2,
  Clock,
  ClockAlert,
  Film,
  MessageSquare,
  Store,
  TriangleAlert,
  UserPlus,
  type LucideIcon,
} from "lucide-react"

import type { NotificationType } from "@/lib/api"

interface NotificationMeta {
  icon: LucideIcon
  /**
   * Full literal Tailwind classes for the icon's circle — kept as a whole
   * string (not built from a color fragment at render time) so the Tailwind
   * content scanner can actually see and keep these classes; see
   * `TASK_STATUS_STYLES` in lib/constants/task.ts for the same pattern.
   */
  className: string
}

const TASK: NotificationMeta = { icon: CheckCircle2, className: "bg-sky-500/10 text-sky-600 dark:text-sky-400" }
const DEADLINE: NotificationMeta = { icon: Clock, className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" }
const COMMENT: NotificationMeta = { icon: MessageSquare, className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" }
const VIDEO: NotificationMeta = { icon: Film, className: "bg-violet-500/10 text-violet-600 dark:text-violet-400" }
const WORKSPACE: NotificationMeta = { icon: UserPlus, className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" }
const HQ: NotificationMeta = { icon: Building, className: "bg-slate-500/10 text-slate-600 dark:text-slate-300" }
const MARKETPLACE: NotificationMeta = { icon: Store, className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" }
/** A cut failed to process — the uploader has to act, so it reads as an error. */
const VIDEO_FAILED: NotificationMeta = { icon: TriangleAlert, className: "bg-destructive/10 text-destructive" }
/** T5 — a task has sat in one status for days (waiting for a review, a fix or the client). */
const IDLE: NotificationMeta = { icon: ClockAlert, className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" }

/**
 * Icon + accent per `NotificationType` — cosmetic only, safe to fall back on
 * for a type this map hasn't been taught about yet (see `DEFAULT_NOTIFICATION_META`).
 */
export const NOTIFICATION_TYPE_META: Partial<Record<NotificationType, NotificationMeta>> = {
  TASK_ASSIGNED: TASK,
  TASK_UNASSIGNED: TASK,
  TASK_STATUS_CHANGED: TASK,
  TASK_STARTED: TASK,
  TASK_DELIVERED: TASK,
  TASK_CLIENT_SUBMITTED: TASK,
  TASK_DEADLINE_APPROACHING: DEADLINE,
  TASK_DEADLINE_IMMINENT: DEADLINE,
  TASK_OVERDUE: DEADLINE,
  TASK_COMMENT: COMMENT,
  COMMENT_ASSIGNED: COMMENT,
  COMMENT_RESOLVED: COMMENT,
  VIDEO_VERSION_UPLOADED: VIDEO,
  VIDEO_COMMENT_NEW: VIDEO,
  VIDEO_REVIEW_APPROVED: VIDEO,
  VIDEO_CHANGES_REQUESTED: VIDEO,
  WORKSPACE_INVITATION_ACCEPTED: WORKSPACE,
  WORKSPACE_INVITATION_DECLINED: WORKSPACE,
  WORKSPACE_INVITATION_RECEIVED: WORKSPACE,
  TASK_CLAIMED: MARKETPLACE,
  TASK_RETURNED: MARKETPLACE,
  HQ_ITEM_UPDATED: HQ,
  DISCUSSION_MENTION: COMMENT,
  VIDEO_VERSION_FAILED: VIDEO_FAILED,
  TASK_IDLE_REMINDER: IDLE,
}

/**
 * Where a notification opens: its task, or the in-app path the API gives (HQ items, a project's discussion). Null
 * when it opens nothing.
 */
export function notificationHref(n: { taskId: string | null; link?: string | null }): string | null {
  if (n.taskId) return `/dashboard/tasks/${n.taskId}`
  // The API builds `link` from ids; still only follow in-app paths.
  return n.link && n.link.startsWith("/dashboard/") ? n.link : null
}

export const DEFAULT_NOTIFICATION_META: NotificationMeta = { icon: Bell, className: "bg-muted text-muted-foreground" }

export function getNotificationMeta(type: NotificationType): NotificationMeta {
  return NOTIFICATION_TYPE_META[type] ?? DEFAULT_NOTIFICATION_META
}

const RTF = typeof Intl.RelativeTimeFormat !== "undefined" ? new Intl.RelativeTimeFormat("en", { numeric: "auto" }) : null

/** "3 minutes ago" / "yesterday" style relative label — falls back to a plain date past ~6 days. */
export function formatRelativeTime(iso: string): string {
  const date = new Date(iso)
  const diffMs = date.getTime() - Date.now()
  const diffSec = Math.round(diffMs / 1000)
  const diffMin = Math.round(diffSec / 60)
  const diffHour = Math.round(diffMin / 60)
  const diffDay = Math.round(diffHour / 24)

  if (!RTF || Math.abs(diffDay) > 6) {
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
  }
  if (Math.abs(diffSec) < 60) return "just now"
  if (Math.abs(diffMin) < 60) return RTF.format(diffMin, "minute")
  if (Math.abs(diffHour) < 24) return RTF.format(diffHour, "hour")
  return RTF.format(diffDay, "day")
}

/** Short right-aligned label for a notification list row: clock time today, weekday within the week, else a date. */
export function formatNotificationClock(iso: string): string {
  const date = new Date(iso)
  if (isToday(date)) return format(date, "H:mm")
  if (isYesterday(date)) return "Yesterday"
  const diffDays = Math.round((Date.now() - date.getTime()) / 86_400_000)
  if (diffDays < 7) return format(date, "EEE")
  return format(date, "MMM d")
}
