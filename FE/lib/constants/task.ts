import { TASK_STATUSES } from "@/lib/api"
import type { TaskStatusValue } from "@/lib/api"

/**
 * Task-related UI constants. `Task.type` is free text on the backend (like
 * `status`), so this is just the set of values the create-task UI offers —
 * not a real enum enforced server-side.
 */
export const TASK_TYPES = ["Short form", "Long form", "Reel", "Carousel", "Story"] as const
export type TaskTypeValue = (typeof TASK_TYPES)[number]

/** Reference rate shown in the create-task finance step; also sent as the Task's exchangeRate. */
export const DEFAULT_USD_TO_VND_RATE = 26078

/** Human-readable labels for `TASK_STATUSES` — shared between the tasks list and task detail modal. */
export const TASK_STATUS_LABELS: Record<TaskStatusValue, string> = {
  "Đang đợi giao": "Waiting to assign",
  "Nhận task": "Assigned",
  "Đang thực hiện": "In progress",
  Revision: "Revision",
  "Quá hạn": "Overdue",
  "Hoàn tất": "Completed",
  "Đã huỷ": "Cancelled",
  "Đã nộp video (nội bộ)": "Submitted for review",
  "Đang sửa feedback (nội bộ)": "Fixing internal feedback",
  "Đã sửa feedback (nội bộ)": "Internal feedback fixed",
  "Đã gửi video (khách)": "Sent to client",
  "Đã nhận feedback (khách)": "Client requested changes",
  "Đã sửa feedback (khách)": "Client feedback fixed",
}

/** Badge color classes per status — shared between the tasks list and task detail modal. */
export const TASK_STATUS_STYLES: Record<TaskStatusValue, string> = {
  "Đang đợi giao": "bg-muted text-muted-foreground",
  "Nhận task": "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  "Đang thực hiện": "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  Revision: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  "Quá hạn": "bg-destructive/10 text-destructive",
  "Hoàn tất": "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  "Đã huỷ": "bg-muted text-muted-foreground line-through",
  "Đã nộp video (nội bộ)": "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  "Đang sửa feedback (nội bộ)": "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  "Đã sửa feedback (nội bộ)": "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  "Đã gửi video (khách)": "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  "Đã nhận feedback (khách)": "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  "Đã sửa feedback (khách)": "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
}

/**
 * The 6 review-pipeline statuses — reachable only through the review page's
 * guarded actions (see components/dashboard/video-review-view.tsx), because
 * several of them trigger side effects (client share link + notification on
 * "Sent to client", resolving open comments on a fix confirmation) that a
 * plain status-dropdown write would silently skip. Callers building a
 * freeform status picker (tasks-view.tsx) should filter these out.
 */
export const REVIEW_PIPELINE_STATUSES: TaskStatusValue[] = [
  "Đã nộp video (nội bộ)",
  "Đang sửa feedback (nội bộ)",
  "Đã sửa feedback (nội bộ)",
  "Đã gửi video (khách)",
  "Đã nhận feedback (khách)",
  "Đã sửa feedback (khách)",
]

/** `Task.status` is free text on the backend — narrows it to a value this UI recognizes. */
export function isKnownTaskStatus(status: string): status is TaskStatusValue {
  return (TASK_STATUSES as readonly string[]).includes(status)
}

export const STATUS_ITEMS = TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] }))

// The review pipeline's own statuses move through the review page's guarded actions
// (submit/approve-send/confirm-fix) instead — several of them trigger side effects
// (client share link + notification, resolving open comments) that a plain status
// write here would silently skip. Excluded from the editable dropdown, but still
// selectable in the tasks-list filter so tasks already in review stay findable.
export const EDITABLE_STATUS_ITEMS = STATUS_ITEMS.filter(
  (item) => !REVIEW_PIPELINE_STATUSES.includes(item.value)
)

// Backend `TaskTransitionGuard.ensureCallerAllowed`: non-admin workspace members can
// never move a task into a terminal (or client-facing) status — only OWNER/ADMIN can.
export const TERMINAL_STATUSES: TaskStatusValue[] = ["Hoàn tất", "Đã huỷ"]
export const MEMBER_STATUS_ITEMS = EDITABLE_STATUS_ITEMS.filter(
  (item) => !TERMINAL_STATUSES.includes(item.value)
)
