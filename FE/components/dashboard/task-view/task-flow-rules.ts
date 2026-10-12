import { clientChangesOpen } from "@/lib/task-transition-rules"

/**
 * Spec v2 §10 / §9.6 / §4 — the task view's own rules: which guided buttons a person sees, when to ask for a new
 * deadline (AC26), and who reads the "not counted in pending pay" note. They mirror the backend's guards
 * (TaskTransitionGuard.ensureCanStart / ensureCanSubmit) so a button is only offered when pressing it can work; the
 * server still decides.
 */

export const STATUS_WAITING = "Đang đợi giao"
export const STATUS_ASSIGNED = "Nhận task"
/** Old rows' spelling of Assigned — the backend still treats it as "not started". */
export const STATUS_ASSIGNED_LEGACY = "Đã nhận task"
export const STATUS_IN_PROGRESS = "Đang thực hiện"
export const STATUS_OVERDUE = "Quá hạn"
export const STATUS_REVISION = "Revision"
export const STATUS_A4 = "Đã sửa feedback (nội bộ)"

/** Start: Assigned → In progress (TaskTransitionGuard.NOT_STARTED). */
const START_FROM = new Set([STATUS_ASSIGNED, STATUS_ASSIGNED_LEGACY])
/** Submit for review: In progress / Revision / Internal feedback fixed → Submitted for review (SUBMIT_FROM). */
const SUBMIT_FROM = new Set([STATUS_IN_PROGRESS, STATUS_REVISION, STATUS_A4])
/** Spec §4 "Production" group — where a passed deadline turns the task Overdue at the next hourly check. */
const PRODUCTION = new Set([STATUS_WAITING, STATUS_ASSIGNED, STATUS_ASSIGNED_LEGACY, STATUS_IN_PROGRESS, STATUS_OVERDUE])

export interface GuidedTaskInput {
  status: string
  kind?: string | null
  assigneeId: string | null
  isArchived?: boolean | null
  /** "CHANGES" while a client's portal request for changes is open: the fix is a new upload first. */
  clientReview?: string | null
}

export interface GuidedViewer {
  userId: string | null
  isAdmin: boolean
}

export interface GuidedActions {
  start: boolean
  submit: boolean
}

/**
 * Which guided buttons this person sees on this task.
 * - Start: the assignee only, from Assigned (an admin who wants to move it has the status menu).
 * - Submit for review: the assignee or an admin, from In progress / Revision / Internal feedback fixed, on a task that
 *   has an editor (R4). Never from Assigned (Start first) or Overdue (the manager decides). Document tasks submit from
 *   their own review screen, which freezes the draft as a version first, so the header doesn't offer it there. While
 *   the client's request for changes is open (portal → Revision), the fix is a new upload first — its arrival clears
 *   the request — so Submit waits for it, as the review page always did.
 * Switch T4 doesn't matter: it locks drag and the status menu, never these buttons.
 */
export function guidedActionsFor(task: GuidedTaskInput | null, viewer: GuidedViewer): GuidedActions {
  if (!task || task.isArchived) return { start: false, submit: false }
  const isAssignee = viewer.userId !== null && task.assigneeId === viewer.userId
  const start = isAssignee && START_FROM.has(task.status)
  const submit =
    (isAssignee || viewer.isAdmin) &&
    task.assigneeId !== null &&
    task.kind !== "DOCUMENT" &&
    !clientChangesOpen(task.clientReview) &&
    SUBMIT_FROM.has(task.status)
  return { start, submit }
}

export function isProductionStatus(status: string | null | undefined): boolean {
  return !!status && PRODUCTION.has(status)
}

/**
 * AC26: moving a task (back) into production with its deadline already gone asks for a new one — otherwise the next
 * hourly check marks it Overdue again. Uses the server's `deadlinePassed` (Vietnam time, date-only = end of day), never
 * a date comparison here. Overdue itself is excluded: that's where the check puts it, not a move back into the flow.
 */
export function needsNewDeadline(deadlinePassed: boolean | null | undefined, targetStatus: string | null | undefined): boolean {
  return !!deadlinePassed && isProductionStatus(targetStatus) && targetStatus !== STATUS_OVERDUE
}

/** The task the AC26 prompt opens on — the server's answer right after the move, whose version the save must carry. */
export interface DeadlinePromptTask {
  id: string
  title: string
  deadline: string | null
  version: number
}

/**
 * AC26 after a board drag or a list status menu move: the task to ask a new deadline for, or null. Only a manager is
 * asked — moving a task back into production is theirs (§9.6), and so is the deadline (editing a task is admin-only).
 * `moved` is the server's answer to the move, so its status, `deadlinePassed` and version are the ones after it.
 */
export function deadlinePromptAfterMove(
  moved: DeadlinePromptTask & { status: string; deadlinePassed?: boolean | null },
  isAdmin: boolean
): DeadlinePromptTask | null {
  if (!isAdmin || !needsNewDeadline(moved.deadlinePassed, moved.status)) return null
  return { id: moved.id, title: moved.title, deadline: moved.deadline, version: moved.version }
}

/** Spec §4/Q4: the assignee and admins read why an Overdue task's pay isn't in pending pay. */
export function showsPendingPayNote(
  task: { status: string; assigneeId: string | null } | null,
  viewer: GuidedViewer
): boolean {
  if (!task || task.status !== STATUS_OVERDUE) return false
  return viewer.isAdmin || (viewer.userId !== null && task.assigneeId === viewer.userId)
}

/* ---- Vietnam wall time (UTC+7, no daylight saving) — the frame deadlines are stored in ---- */

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000

function pad(n: number) {
  return String(n).padStart(2, "0")
}

/** Now in Vietnam as the date/time inputs write it: { date: "yyyy-MM-dd", time: "HH:mm" }. */
export function vietnamNow(now: Date = new Date()): { date: string; time: string } {
  const vn = new Date(now.getTime() + VIETNAM_OFFSET_MS)
  return {
    date: `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}`,
    time: `${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`,
  }
}

/** The deadline value the API stores: the Vietnam wall time picked, no zone ("2026-10-09T18:00:00"). */
export function deadlineValue(date: string, time: string): string {
  return `${date}T${time || "00:00"}:00`
}

/**
 * Is this picked date and time still ahead, in Vietnam time? A time of 00:00 means "the whole day" to the server (due at
 * its end), so today at 00:00 still counts as ahead.
 */
export function isFutureVietnamDeadline(date: string, time: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const t = time || "00:00"
  if (!/^\d{2}:\d{2}$/.test(t)) return false
  const current = vietnamNow(now)
  if (t === "00:00") return date >= current.date
  return `${date}T${t}` > `${current.date}T${current.time}`
}

/** The task's current deadline split for the inputs (the API sends it as Vietnam wall time). */
export function splitDeadline(deadline: string | null | undefined): { date: string; time: string } | null {
  if (!deadline) return null
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(deadline)
  return match ? { date: match[1], time: match[2] } : null
}

/** "9 Oct 2026, 18:00" (or just the day for a date-only deadline) — the deadline as stored, Vietnam time. */
export function formatDeadline(deadline: string | null | undefined): string {
  const parts = splitDeadline(deadline)
  if (!parts) return "No deadline"
  const [y, m, d] = parts.date.split("-").map(Number)
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1] ?? ""
  const day = `${d} ${month} ${y}`
  return parts.time === "00:00" ? day : `${day}, ${parts.time}`
}

/** Where the AC26 prompt starts: tomorrow (Vietnam) at the old deadline's time of day, or 18:00 for a date-only one. */
export function suggestedNewDeadline(deadline: string | null | undefined, now: Date = new Date()): { date: string; time: string } {
  const today = vietnamNow(now).date
  const [y, m, d] = today.split("-").map(Number)
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1))
  const date = `${tomorrow.getUTCFullYear()}-${pad(tomorrow.getUTCMonth() + 1)}-${pad(tomorrow.getUTCDate())}`
  const old = splitDeadline(deadline)
  return { date, time: old && old.time !== "00:00" ? old.time : "18:00" }
}
