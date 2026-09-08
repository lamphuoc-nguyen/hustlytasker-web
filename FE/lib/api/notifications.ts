/**
 * notificationService — typed wrappers around every /api/v1/notifications
 * endpoint (F12). Pagination is keyset (`cursor`/`nextCursor`), not page/size
 * — see `NotificationListResponse` in ./types for why.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  GetNotificationsParams,
  NotificationListResponse,
  NotificationPreferenceResponse,
  NotificationResponse,
  NotificationUnsubscribePreviewResponse,
  UpdateNotificationPreferenceRequest,
} from "./types";

function queryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params) as [string, string | number | boolean | undefined][]) {
    if (value !== undefined) search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

/** List the caller's own notifications, newest first. `unreadCount` rides along in the response. */
export async function getNotifications(
  params: GetNotificationsParams = {},
): Promise<ApiResponse<NotificationListResponse>> {
  return apiFetch<NotificationListResponse>(`/api/v1/notifications${queryString(params)}`);
}

/** Cheap poll target for the bell badge — the caller polls this every ~30s. */
export async function getUnreadNotificationCount(): Promise<ApiResponse<{ unreadCount: number }>> {
  return apiFetch<{ unreadCount: number }>("/api/v1/notifications/unread-count");
}

/** Mark one notification read. 404s the same whether it doesn't exist or belongs to someone else. */
export async function markNotificationRead(id: string): Promise<ApiResponse<NotificationResponse>> {
  return apiFetch<NotificationResponse>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
  });
}

/** Mark every notification read. Returns how many were updated. */
export async function markAllNotificationsRead(): Promise<ApiResponse<{ updated: number }>> {
  return apiFetch<{ updated: number }>("/api/v1/notifications/read-all", { method: "POST" });
}

/** Archive one notification — also marks it read as a side effect. */
export async function archiveNotification(id: string): Promise<ApiResponse<NotificationResponse>> {
  return apiFetch<NotificationResponse>(`/api/v1/notifications/${encodeURIComponent(id)}/archive`, {
    method: "POST",
  });
}

/** Hard-deletes every archived notification. Not recoverable — confirm before calling. */
export async function clearArchivedNotifications(): Promise<ApiResponse<{ deleted: number }>> {
  return apiFetch<{ deleted: number }>("/api/v1/notifications/archived", { method: "DELETE" });
}

/** The caller's own email preferences. Never 404s — an unset row just means the schema defaults are in effect. */
export async function getNotificationPreferences(): Promise<ApiResponse<NotificationPreferenceResponse>> {
  return apiFetch<NotificationPreferenceResponse>("/api/v1/notifications/preferences");
}

/** PATCH semantics — every field is "leave unchanged" unless set. Use `clearQuietHours: true` to remove quiet hours. */
export async function updateNotificationPreferences(
  payload: UpdateNotificationPreferenceRequest,
): Promise<ApiResponse<NotificationPreferenceResponse>> {
  return apiFetch<NotificationPreferenceResponse>("/api/v1/notifications/preferences", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

// ─── Public unsubscribe (no auth) ───────────────────────────────────────────
// Deliberately GET-to-preview / POST-to-confirm — a GET that unsubscribed on
// its own would fire the moment an email client's link-scanner prefetches it,
// unsubscribing people before they ever open the message.

/** Read-only: does this unsubscribe link still work, and is email already off? No side effect. */
export async function previewNotificationUnsubscribe(
  token: string,
): Promise<ApiResponse<NotificationUnsubscribePreviewResponse>> {
  return apiFetch<NotificationUnsubscribePreviewResponse>(
    `/api/v1/notifications/unsubscribe?token=${encodeURIComponent(token)}`,
  );
}

/** Turns email off for the token's owner. Token travels in the body, not the query string, to keep it out of access logs and the Referer header. */
export async function confirmNotificationUnsubscribe(
  token: string,
): Promise<ApiResponse<NotificationPreferenceResponse>> {
  return apiFetch<NotificationPreferenceResponse>("/api/v1/notifications/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}
