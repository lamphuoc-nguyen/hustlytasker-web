import { apiFetch } from "./client"

// ─── The workspace's Notification log (/workspaces/{id}/notification-log) — admins only ─────────────

export interface NotificationLogEntry {
  id: string
  /** A notification about one of the workspace's tasks, or an invitation to the workspace (email only). */
  source: "NOTIFICATION" | "INVITATION"
  type: string
  title: string
  body: string
  recipientUserId: string | null
  recipientEmail: string | null
  /**
   * QA S6 (BUG-S6-006) — who it went to, named by the server from the account itself, members and non-members alike.
   * Null only when the id no longer resolves.
   */
  recipientName: string | null
  taskId: string | null
  taskTitle: string | null
  createdAt: string
  /** In-app: READ / UNREAD. Null for an invitation. */
  inApp: "READ" | "UNREAD" | null
  /** SENT / NOT_SENT for a notification; the invitation's status (PENDING, ACCEPTED, DECLINED, EXPIRED…) for an invite. */
  email: string | null
  emailSentAt: string | null
  push: "SENT" | null
}

export interface NotificationLog {
  entries: NotificationLogEntry[]
  /** Pass back as `before` for older entries; null = nothing older. */
  nextBefore: string | null
}

export async function getNotificationLog(workspaceId: string, before?: string | null) {
  const query = new URLSearchParams({ limit: "100" })
  if (before) query.set("before", before)
  return apiFetch<NotificationLog>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/notification-log?${query.toString()}`
  )
}
