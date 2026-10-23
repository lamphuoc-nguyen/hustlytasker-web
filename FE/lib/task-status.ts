import type { TaskStatusValue } from "@/lib/api"

/**
 * How the task pipeline rolls up into the list's groups and the board's columns — one source for every view, so a
 * status never lands in a different bucket depending on where you look.
 *
 * The buckets follow the production flow the way an agency talks about it: To Do → In Progress → In Revisions →
 * Supervisor Approval → Client Approval → Approved → Posted. The backend keeps its finer statuses; several of them
 * roll up into one bucket here.
 */
export type TaskColumn = "todo" | "inProgress" | "revisions" | "supervisor" | "client" | "approved" | "posted"

/** Board column order — the same stages as the list. */
export const BOARD_COLUMNS: TaskColumn[] = [
  "todo",
  "inProgress",
  "revisions",
  "supervisor",
  "client",
  "approved",
  "posted",
]

/** Project-page and Global View list order. */
export const LIST_GROUPS: TaskColumn[] = BOARD_COLUMNS

/**
 * Backend status → bucket. Unassigned work is To Do (it has no owner yet, but nothing's started either); an overdue
 * task is still in progress (the deadline cell says it's late). Client-requested changes are revisions like internal
 * ones — the editor's move either way. "Posted" has no backend status yet. "Đã huỷ" (cancelled) has no bucket.
 */
export const READ_STATUS_TO_COLUMN: Partial<Record<TaskStatusValue, TaskColumn>> = {
  "Đang đợi giao": "todo",
  "Nhận task": "todo",
  "Đang thực hiện": "inProgress",
  "Quá hạn": "inProgress",
  Revision: "revisions",
  "Đang sửa feedback (nội bộ)": "revisions",
  "Đã nhận feedback (khách)": "revisions",
  "Đã nộp video (nội bộ)": "supervisor",
  "Đã sửa feedback (nội bộ)": "supervisor",
  "Đã gửi video (khách)": "client",
  "Đã sửa feedback (khách)": "client",
  "Hoàn tất": "approved",
}

/**
 * The status a plain drag-to-column move writes. The approval columns map to guarded review-pipeline statuses (see
 * REVIEW_PIPELINE_STATUSES in lib/constants/task.ts) whose side effects — client share links, notifications — only
 * the review screen's own actions trigger, so a plain status write must not target them.
 */
export const DROP_COLUMN_TO_STATUS: Partial<Record<string, TaskStatusValue>> = {
  todo: "Nhận task",
  inProgress: "Đang thực hiện",
  revisions: "Revision",
  approved: "Hoàn tất",
}

export const COLUMN_TITLES: Record<TaskColumn, string> = {
  todo: "To Do",
  inProgress: "In Progress",
  revisions: "In Revisions",
  supervisor: "Supervisor Approval",
  client: "Client Approval",
  approved: "Approved",
  posted: "Posted",
}

/** Each stage's colour: the dot on its heading, the bar down its left edge (list), the line under it (board). */
export const COLUMN_ACCENTS: Record<TaskColumn, { dot: string; bar: string; underline: string }> = {
  todo: { dot: "bg-slate-400", bar: "border-l-slate-400/70", underline: "border-b-slate-400/70" },
  inProgress: { dot: "bg-blue-500", bar: "border-l-blue-500", underline: "border-b-blue-500" },
  revisions: { dot: "bg-orange-500", bar: "border-l-orange-500", underline: "border-b-orange-500" },
  supervisor: { dot: "bg-cyan-500", bar: "border-l-cyan-500", underline: "border-b-cyan-500" },
  client: { dot: "bg-amber-500", bar: "border-l-amber-500", underline: "border-b-amber-500" },
  approved: { dot: "bg-emerald-500", bar: "border-l-emerald-500", underline: "border-b-emerald-500" },
  posted: { dot: "bg-pink-500", bar: "border-l-pink-500", underline: "border-b-pink-500" },
}

/**
 * Same bordered-tint pattern as `roleFilterTones` in members-view.tsx: a status pill needs a border (not just a tint)
 * to read at this small a size.
 *
 * Light text is -800 for orange, cyan, amber and emerald: at -700, on their own 10 % tint, all four sat under the
 * 4.5:1 a 12 px label needs over the page (4.2–4.4:1), and amber and orange over the card too (4.4–4.5:1).
 * Pinned by lib/task-status.contrast.test.ts.
 */
export const COLUMN_BADGE_STYLES: Record<TaskColumn, string> = {
  todo: "border-border bg-muted text-muted-foreground",
  inProgress:
    "border-blue-500/20 bg-blue-500/10 text-blue-700 dark:border-blue-400/25 dark:bg-blue-400/15 dark:text-blue-300",
  revisions:
    "border-orange-500/20 bg-orange-500/10 text-orange-800 dark:border-orange-400/25 dark:bg-orange-400/15 dark:text-orange-300",
  supervisor:
    "border-cyan-500/20 bg-cyan-500/10 text-cyan-800 dark:border-cyan-400/25 dark:bg-cyan-400/15 dark:text-cyan-300",
  client:
    "border-amber-500/20 bg-amber-500/10 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  approved:
    "border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300",
  posted:
    "border-pink-500/20 bg-pink-500/10 text-pink-700 dark:border-pink-400/25 dark:bg-pink-400/15 dark:text-pink-300",
}

/**
 * The status a task created from a column's "+" is moved to. The approval columns take the first status of their
 * stage written directly, which skips the review screen's own flow (no client share link or notification). To Do is
 * where a new task starts anyway, and Posted has no status yet.
 */
export const CREATE_COLUMN_TO_STATUS: Partial<Record<TaskColumn, TaskStatusValue>> = {
  inProgress: "Đang thực hiện",
  revisions: "Revision",
  supervisor: "Đã nộp video (nội bộ)",
  client: "Đã gửi video (khách)",
  approved: "Hoàn tất",
}

/** Columns a drag can't drop into — see DROP_COLUMN_TO_STATUS. */
export const READONLY_COLUMNS = new Set<string>(["supervisor", "client", "posted"])

/**
 * Legacy spellings the API still returns for old rows (`TaskStatusCatalog.ASSIGNED_LEGACY`): read here, never written.
 * "Đã nhận task" is the old "Nhận task" (Assigned), which the API and lib/task-transition-rules.ts already treat as not
 * started, so it waits in To Do like Assigned. Not a `TaskStatusValue`, and no drop, create or move ever targets it.
 * The old "Đã hủy" needs no entry: Cancelled has no bucket in either spelling.
 */
export const LEGACY_READ_STATUS_TO_COLUMN: Readonly<Record<string, TaskColumn>> = {
  "Đã nhận task": "todo",
}

/** The list/board bucket for a status string from the API, or null for cancelled/unknown. */
export function taskColumnOf(status: string): TaskColumn | null {
  // Own keys only: a status string like "constructor" must not read Object.prototype.
  if (hasOwn(READ_STATUS_TO_COLUMN, status)) return (READ_STATUS_TO_COLUMN as Record<string, TaskColumn>)[status]
  if (hasOwn(LEGACY_READ_STATUS_TO_COLUMN, status)) return LEGACY_READ_STATUS_TO_COLUMN[status]
  return null
}

function hasOwn(map: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key)
}
