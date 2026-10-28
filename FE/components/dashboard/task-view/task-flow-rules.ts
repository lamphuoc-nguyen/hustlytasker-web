import { pickDeadlineFields, type DeadlineFields } from "@/lib/deadline"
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
 * hourly check marks it Overdue again. Uses the server's `deadlinePassed` (the due moment against now; all day = the end of
 * that day in its own zone), never a date comparison here. Overdue itself is excluded: that's where the check puts it, not a move back into the flow.
 */
export function needsNewDeadline(deadlinePassed: boolean | null | undefined, targetStatus: string | null | undefined): boolean {
  return !!deadlinePassed && isProductionStatus(targetStatus) && targetStatus !== STATUS_OVERDUE
}

/**
 * The task the AC26 prompt opens on — the server's answer right after the move, whose version the save must carry, with
 * its deadline fields (lib/deadline.ts reads them in the viewer's zone).
 */
export interface DeadlinePromptTask extends DeadlineFields {
  id: string
  title: string
  deadline: string | null
  version: number
}

/** The AC26 prompt's task from a server answer (TaskResponse / TaskListItemResponse). */
export function deadlinePromptTask(task: DeadlinePromptTask): DeadlinePromptTask {
  return { id: task.id, title: task.title, version: task.version, ...pickDeadlineFields(task), deadline: task.deadline ?? null }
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
  return deadlinePromptTask(moved)
}

/** Spec §4/Q4: the assignee and admins read why an Overdue task's pay isn't in pending pay. */
export function showsPendingPayNote(
  task: { status: string; assigneeId: string | null } | null,
  viewer: GuidedViewer
): boolean {
  if (!task || task.status !== STATUS_OVERDUE) return false
  return viewer.isAdmin || (viewer.userId !== null && task.assigneeId === viewer.userId)
}
