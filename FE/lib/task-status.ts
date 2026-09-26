import type { TaskStatusValue } from "@/lib/api"

/**
 * How the task pipeline rolls up into the board's columns and the project page's list groups — one
 * source for both, so a status never lands in a different bucket depending on the view.
 */
export type TaskColumn = "waiting" | "assigned" | "inProgress" | "review" | "clientReview" | "overdue" | "completed"

/** Board column order. "waiting" isn't a board column (it lives in the Marketplace widget). */
export const BOARD_COLUMNS: TaskColumn[] = ["assigned", "inProgress", "review", "clientReview", "overdue", "completed"]

/** Project-page list order: the project list shows unassigned work too, first. */
export const LIST_GROUPS: TaskColumn[] = ["waiting", ...BOARD_COLUMNS]

/**
 * Mirrors the dashboard's real task pipeline (see TASK_STATUS_LABELS in
 * lib/constants/task.ts): "assigned" is the "Nhận task" status, "review" and
 * "clientReview" each roll up several internal/client review sub-statuses
 * into one column, matching the 6-column board shown on the dashboard home.
 * "Đang đợi giao" (unassigned) maps to "waiting", a project-list group only —
 * the board leaves those to the Marketplace widget. "Đã huỷ" (cancelled) has
 * no bucket at all.
 */
export const READ_STATUS_TO_COLUMN: Partial<Record<TaskStatusValue, TaskColumn>> = {
  "Đang đợi giao": "waiting",
  "Nhận task": "assigned",
  "Đang thực hiện": "inProgress",
  Revision: "inProgress",
  "Đã nộp video (nội bộ)": "review",
  "Đang sửa feedback (nội bộ)": "review",
  "Đã sửa feedback (nội bộ)": "review",
  "Đã gửi video (khách)": "clientReview",
  "Đã nhận feedback (khách)": "clientReview",
  "Đã sửa feedback (khách)": "clientReview",
  "Quá hạn": "overdue",
  "Hoàn tất": "completed",
}

/**
 * The status a plain drag-to-column move writes. Only the 4 "plain" columns
 * are valid drop targets — "review"/"clientReview" map to several guarded
 * review-pipeline sub-statuses each (see REVIEW_PIPELINE_STATUSES in
 * lib/constants/task.ts) that trigger side effects (client share links,
 * notifications) only their own dedicated flow on the Video Review page
 * triggers correctly, so a plain status write must not target them.
 */
export const DROP_COLUMN_TO_STATUS: Partial<Record<string, TaskStatusValue>> = {
  assigned: "Nhận task",
  inProgress: "Đang thực hiện",
  overdue: "Quá hạn",
  completed: "Hoàn tất",
}

export const COLUMN_TITLES: Record<TaskColumn, string> = {
  waiting: "Waiting to assign",
  assigned: "Assigned",
  inProgress: "In Progress",
  review: "Internal Review",
  clientReview: "Client Review",
  overdue: "Overdue",
  completed: "Completed",
}

/**
 * Same bordered-tint pattern as `roleFilterTones` in members-view.tsx: a
 * status pill needs a border (not just a tint) to read at this small a size,
 * and violet/indigo have no theme token so they're raw Tailwind hues here too.
 */
export const COLUMN_BADGE_STYLES: Record<TaskColumn, string> = {
  waiting: "border-border bg-muted text-muted-foreground",
  assigned:
    "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300",
  inProgress:
    "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  review:
    "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/15 dark:text-violet-300",
  clientReview:
    "border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-400/15 dark:text-indigo-300",
  overdue:
    "border-destructive/20 bg-destructive/10 text-destructive dark:border-destructive/40 dark:bg-destructive/15",
  completed:
    "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300",
}

/**
 * The status a task created from a board column's "Add task" is moved to — every column, unlike drag. The review
 * columns take the first status of their stage (submitted internally / sent to the client) written directly, which
 * skips the review page's own flow (no client share link or notification is created for it).
 * "waiting" has no status write — it means "no assignee", so the project page unassigns instead.
 */
export const CREATE_COLUMN_TO_STATUS: Partial<Record<TaskColumn, TaskStatusValue>> = {
  ...DROP_COLUMN_TO_STATUS,
  review: "Đã nộp video (nội bộ)",
  clientReview: "Đã gửi video (khách)",
}

/** Review-pipeline columns aren't valid drag targets — see DROP_COLUMN_TO_STATUS. */
export const READONLY_COLUMNS = new Set(["review", "clientReview"])

/** The list/board bucket for a status string from the API, or null for cancelled/unknown. */
export function taskColumnOf(status: string): TaskColumn | null {
  return (READ_STATUS_TO_COLUMN as Record<string, TaskColumn | undefined>)[status] ?? null
}
