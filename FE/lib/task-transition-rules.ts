import { TASK_STATUSES, type TaskStatusValue } from "@/lib/api/types"
import { API_ERROR_MESSAGES } from "@/lib/api-error-messages"
import type { TaskColumn } from "@/lib/task-status"

/**
 * Who may move a task where by hand — the board drag, the status menu, the bulk bar — mirrored from the backend's
 * TaskTransitionGuard (spec v2 §10, R1, R4, R6, R9, switch T4) so the UI only offers moves the server will take, and
 * says why when it won't. The server stays the judge: every refusal here has the same error code it would answer.
 *
 * - Editors move only their own task, only between Production and Internal review, never out of Overdue, never into
 *   Fixing internal feedback or Internal feedback fixed (that is Confirm fix done), never from Assigned straight into
 *   review (Start first). With T4 on they get no free move at all — the guided buttons still work.
 * - Admins move freely, except: a closed task reopens only one at a time (not in bulk), a cancelled task goes through
 *   restore before review, a task with nobody on it stays Waiting to assign, Sent to client IS a send (confirm first),
 *   and the client's own rounds need a live client link. Waiting to assign on a task with an editor is the return to
 *   the queue (spec v2 G4, QA VQ-32): the editor and the deadline go — confirm first; never on a closed task.
 */

const WAITING: TaskStatusValue = "Đang đợi giao"
const ASSIGNED: TaskStatusValue = "Nhận task"
/** Legacy spelling of Assigned — still read, never written. */
const ASSIGNED_LEGACY = "Đã nhận task"
const IN_PROGRESS: TaskStatusValue = "Đang thực hiện"
const REVISION: TaskStatusValue = "Revision"
const OVERDUE: TaskStatusValue = "Quá hạn"
const COMPLETED: TaskStatusValue = "Hoàn tất"
const CANCELLED: TaskStatusValue = "Đã huỷ"
/** Legacy spelling of Cancelled — still read, never written. */
const CANCELLED_LEGACY = "Đã hủy"
const A2: TaskStatusValue = "Đã nộp video (nội bộ)"
const A3: TaskStatusValue = "Đang sửa feedback (nội bộ)"
const A4: TaskStatusValue = "Đã sửa feedback (nội bộ)"
const A5: TaskStatusValue = "Đã gửi video (khách)"
const A6: TaskStatusValue = "Đã nhận feedback (khách)"
const A7: TaskStatusValue = "Đã sửa feedback (khách)"

/** Spec v2 §4 groups (TaskStatusCatalog). */
export const PRODUCTION_STATUSES: ReadonlySet<string> = new Set([WAITING, ASSIGNED, ASSIGNED_LEGACY, IN_PROGRESS, OVERDUE])
export const INTERNAL_REVIEW_STATUSES: ReadonlySet<string> = new Set([REVISION, A2, A3, A4])
export const CLIENT_REVIEW_STATUSES: ReadonlySet<string> = new Set([A5, A6, A7])
const CANCELLED_ANY: ReadonlySet<string> = new Set([CANCELLED, CANCELLED_LEGACY])
const CLOSED: ReadonlySet<string> = new Set([COMPLETED, CANCELLED, CANCELLED_LEGACY])
const NOT_STARTED: ReadonlySet<string> = new Set([ASSIGNED, ASSIGNED_LEGACY])
const EDITOR_AREA: ReadonlySet<string> = new Set([...PRODUCTION_STATUSES, ...INTERNAL_REVIEW_STATUSES])

/** The person moving tasks. */
export interface TransitionActor {
  /** Workspace ADMIN or OWNER — moves freely. */
  isAdmin: boolean
  /** The signed-in user — an editor moves only tasks assigned to them. */
  userId: string | null | undefined
  /** Switch T4 "Lock task status for editors". Never applies to admins. */
  editorsLocked: boolean
}

/** What a move needs to know about the task. */
export interface MovableTask {
  status: string
  assigneeId: string | null
  isArchived?: boolean | null
  /** The list's flag for {@link clientChangesOpen} (TaskListItemResponse.clientChangesOpen). */
  clientChangesOpen?: boolean | null
}

/**
 * The client's request for changes is still open (portal → Revision): the fix is a new cut first — its arrival clears
 * the mark — so guided Submit for review waits for it. The ONE rule for every screen: the task view reads it from the
 * task's `clientReview`, the board and the list from the server's `clientChangesOpen` (the same test, server side).
 */
export function clientChangesOpen(clientReview: string | null | undefined): boolean {
  return clientReview === "CHANGES"
}

/** SINGLE: the status menu or a drag (one task, one person). BULK: the bulk bar. */
export type MovePath = "SINGLE" | "BULK"

export type MoveVerdict =
  /** `send`: an admin's move into Sent to client runs the real send — ask before doing it. */
  | { ok: true; send: boolean }
  /** `code`: the backend error code this move would get; absent for a move that changes nothing. */
  | { ok: false; code?: number; reason: string }

/** Backend codes the rules refuse with that aren't status-automation codes (see lib/api-error-messages.ts). */
const NOT_ASSIGNEE = 1129
const ADMIN_ONLY_STATUS = 1130
const PRODUCT_LINK_REQUIRED = 1136
const FEEDBACK_ADMIN_ONLY = 1287

function refuse(code: number, reason?: string): MoveVerdict {
  return { ok: false, code, reason: reason ?? API_ERROR_MESSAGES[code] ?? "You can't move this task there." }
}

const OK: MoveVerdict = { ok: true, send: false }

export function isClosedTask(task: MovableTask): boolean {
  return CLOSED.has(task.status) || task.isArchived === true
}

function isCancelledOrArchived(task: MovableTask): boolean {
  return CANCELLED_ANY.has(task.status) || task.isArchived === true
}

/**
 * The status a move really writes: Waiting to assign and Assigned follow the assignee (the server derives them — C4),
 * whichever of the two was picked — except an admin's Waiting to assign, which is the return to the queue and takes
 * the editor off (spec v2 G4, QA VQ-32). An editor's pick of it still falls back to Assigned.
 */
export function resolveTarget(task: MovableTask, to: string, actor?: Pick<TransitionActor, "isAdmin">): string {
  if (to === WAITING && actor?.isAdmin) return WAITING
  if (to === WAITING || to === ASSIGNED) return task.assigneeId ? ASSIGNED : WAITING
  return to
}

/**
 * The move is the manager's return to the queue (spec v2 G4 + R3'): the editor, the assigner and the deadline go, in
 * one write. TaskServiceImpl.updateTaskStatus: an admin's Waiting to assign on a task with an editor, or on a task in a
 * working status (production or review) whose editor's account is gone. Ask before doing it.
 *
 * `to` is the status picked, not the one written: like the server (C4), Assigned on a task with nobody on it — the
 * board's To Do column — lands on Waiting to assign, so an orphaned working task dropped there is a return too.
 */
export function returnsToQueue(task: MovableTask, to: string, actor: Pick<TransitionActor, "isAdmin">): boolean {
  if (!actor.isAdmin || resolveTarget(task, to, actor) !== WAITING) return false
  if (task.assigneeId) return true
  return (
    task.status !== WAITING &&
    (PRODUCTION_STATUSES.has(task.status) ||
      INTERNAL_REVIEW_STATUSES.has(task.status) ||
      CLIENT_REVIEW_STATUSES.has(task.status))
  )
}

/** May `actor` put `task` into status `to` by hand? Same order and codes as the server. */
export function checkManualMove(
  task: MovableTask,
  to: string,
  actor: TransitionActor,
  path: MovePath = "SINGLE"
): MoveVerdict {
  const from = task.status
  const target = resolveTarget(task, to, actor)
  if (target === from) return { ok: false, reason: "The task is already there." }

  // R9: a cancelled task never jumps into review — restore it first (AC21), whoever moves it.
  if (isCancelledOrArchived(task) && (INTERNAL_REVIEW_STATUSES.has(target) || CLIENT_REVIEW_STATUSES.has(target))) {
    return refuse(1531)
  }

  if (!actor.isAdmin) return checkEditorMove(task, target, actor)

  // R1: anything but cancelling reopens a closed task — one task at a time, never in bulk.
  if (isClosedTask(task) && !CANCELLED_ANY.has(target) && path === "BULK") return refuse(1545)
  // G4: returning a closed task to the queue is refused like Unassign — restore a cancelled one, reopen a completed one.
  if (returnsToQueue(task, target, actor)) {
    if (isCancelledOrArchived(task)) return refuse(1531)
    if (from === COMPLETED) return refuse(1548)
  }
  // §9.4: the client's own rounds by hand only while the client holds a live link. The board has no link facts, so a
  // task that was never sent (outside the client group) is refused here; the server checks the link itself.
  if ((target === A6 || target === A7) && !CLIENT_REVIEW_STATUSES.has(from)) return refuse(1544)
  // R4: nobody on the task ⇒ Waiting to assign (or cancelled).
  if (!task.assigneeId && target !== WAITING && !CANCELLED_ANY.has(target)) return refuse(1530)
  // §9.4 / R5: an admin's move into Sent to client is the send itself (it needs a finished video — 1562).
  if (target === A5) return { ok: true, send: true }
  return OK
}

function checkEditorMove(task: MovableTask, target: string, actor: TransitionActor): MoveVerdict {
  const from = task.status
  if (!actor.userId || task.assigneeId !== actor.userId) return refuse(NOT_ASSIGNEE)
  if (actor.editorsLocked) return refuse(1540)
  if (isClosedTask(task)) {
    return refuse(ADMIN_ONLY_STATUS, from === COMPLETED ? "Only a manager can reopen a completed task." : undefined)
  }
  if (!EDITOR_AREA.has(from)) {
    return refuse(
      ADMIN_ONLY_STATUS,
      CLIENT_REVIEW_STATUSES.has(from) ? "This task is with the client. A manager moves it from here." : undefined
    )
  }
  if (!EDITOR_AREA.has(target)) {
    if (target === COMPLETED) return refuse(ADMIN_ONLY_STATUS, "Only a manager can mark a task Completed.")
    if (CANCELLED_ANY.has(target)) return refuse(ADMIN_ONLY_STATUS, "Only a manager can cancel a task.")
    if (CLIENT_REVIEW_STATUSES.has(target)) return refuse(ADMIN_ONLY_STATUS, "Only a manager can send work to the client.")
    return refuse(ADMIN_ONLY_STATUS)
  }
  if (from === OVERDUE) return refuse(1541)
  if (target === A3 && from !== A3) return refuse(FEEDBACK_ADMIN_ONLY)
  if (target === A4 && from !== A4) return refuse(1543)
  if (NOT_STARTED.has(from) && INTERNAL_REVIEW_STATUSES.has(target)) return refuse(1542)
  // S3B-003 is the server's rule (TaskTransitionGuard.ensureHasSubmission): handing in needs an uploaded cut or a delivery
  // link, and neither is known here — the list carries no link and no "loaded" flag for its media — so the refusal (1549,
  // lib/api-error-messages.ts) comes from the server and shows as the move's error.
  // In progress → Revision is the old "submit with a link" — the guided Submit for review does it now.
  if (from === IN_PROGRESS && target === REVISION) {
    return refuse(PRODUCT_LINK_REQUIRED, "Use Submit for review to hand in your work.")
  }
  return OK
}

/**
 * Statuses the status menu offers for `task`, in the usual order, the current one left out. Leaves out what the server
 * would refuse, a pick that would only resolve to another entry (Waiting to assign / Assigned follow the assignee), and,
 * for editors, Overdue: the deadline check sets it, and an editor can't move a task back out of it.
 */
export function statusMenuTargets(task: MovableTask, actor: TransitionActor): TaskStatusValue[] {
  return TASK_STATUSES.filter((status) => {
    if (status === task.status) return false
    if (resolveTarget(task, status, actor) !== status) return false
    if (!actor.isAdmin && status === OVERDUE) return false
    return checkManualMove(task, status, actor).ok
  })
}

/** Whether the status cell is a menu (true) or a read-only pill. */
export function canUseStatusMenu(task: MovableTask, actor: TransitionActor): boolean {
  return statusMenuTargets(task, actor).length > 0
}

/** Why an editor's status cell is read-only, for its tooltip; null when there's nothing worth saying. */
export function statusMenuLockedReason(task: MovableTask, actor: TransitionActor): string | null {
  if (actor.isAdmin || !actor.userId || task.assigneeId !== actor.userId) return null
  if (actor.editorsLocked) return API_ERROR_MESSAGES[1540]
  if (task.status === OVERDUE) return API_ERROR_MESSAGES[1541]
  if (CLIENT_REVIEW_STATUSES.has(task.status)) return "This task is with the client. A manager moves it from here."
  return null
}

/** Board drags are on at all for this person (T4 takes them away from editors). */
export function canDragOnBoard(actor: TransitionActor): boolean {
  return actor.isAdmin || !actor.editorsLocked
}

/** This card or row can be picked up: admins any task; editors their own, while it's in their area. */
export function canDragTask(task: MovableTask, actor: TransitionActor): boolean {
  if (actor.isAdmin) return true
  if (actor.editorsLocked || !actor.userId || task.assigneeId !== actor.userId) return false
  return !isClosedTask(task) && EDITOR_AREA.has(task.status) && task.status !== OVERDUE
}

/**
 * The status a drop on each board column writes. Supervisor Approval is Submitted for review; Client Approval is Sent
 * to client — for an admin that runs the real send. Posted has no status yet.
 */
export const COLUMN_DROP_STATUS: Readonly<Partial<Record<TaskColumn, TaskStatusValue>>> = {
  todo: ASSIGNED,
  inProgress: IN_PROGRESS,
  revisions: REVISION,
  supervisor: A2,
  client: A5,
  approved: COMPLETED,
}

export type DropVerdict =
  | { ok: true; status: TaskStatusValue; send: boolean }
  | { ok: false; code?: number; reason: string }

/** Dropping `task` on `column`: the status it would write, or why it can't go there. */
export function checkColumnDrop(task: MovableTask, column: TaskColumn, actor: TransitionActor): DropVerdict {
  const status = COLUMN_DROP_STATUS[column]
  if (!status) return { ok: false, reason: "Posting isn't tracked as a status yet." }
  const verdict = checkManualMove(task, status, actor)
  return verdict.ok ? { ok: true, status, send: verdict.send } : verdict
}

/**
 * Columns a new task can be created in from files dropped on them (each file's task is assigned to whoever drops it).
 * Not Client Approval: a new task has no finished video to send, and sending is its own step. Not Posted: no status.
 */
const FILE_CREATE_STATUS: Readonly<Partial<Record<TaskColumn, TaskStatusValue | null>>> = {
  todo: null,
  inProgress: IN_PROGRESS,
  revisions: REVISION,
  supervisor: A2,
  approved: COMPLETED,
}

/** "Drop files to create tasks" is offered on this column. */
export function canCreateFromFilesIn(column: TaskColumn): boolean {
  return column in FILE_CREATE_STATUS
}

/**
 * The "+" / "Create empty task" makes an unassigned task, and a task with nobody on it can only wait in To Do (R4) —
 * so only To Do offers it.
 */
export function canCreateEmptyIn(column: TaskColumn): boolean {
  return column === "todo"
}

/**
 * Where a just-created task moves after creation: the column's status, or null to leave it where it starts (To Do).
 * Null too when the task has nobody on it yet (R4), or the column is one new tasks can't start in.
 */
export function createdTaskStatus(column: TaskColumn, assigned: boolean): TaskStatusValue | null {
  if (!assigned) return null
  return FILE_CREATE_STATUS[column] ?? null
}

/** Guided Submit for review starts from these (TaskTransitionGuard.SUBMIT_FROM). */
const SUBMIT_FROM: ReadonlySet<string> = new Set([IN_PROGRESS, REVISION, A4])

/**
 * The guided buttons the task's own editor gets on a card or row (spec v2 §10). T4 never locks them. Start: Assigned →
 * In progress. Submit for review: In progress, Revision or Internal feedback fixed → Submitted for review (never from
 * Overdue — a manager decides), and not while the client's request for changes is open ({@link clientChangesOpen}, the
 * same rule as the task view). Confirm fix done lives on the review page, next to the notes it resolves.
 */
export function guidedActions(task: MovableTask, userId: string | null | undefined): { start: boolean; submit: boolean } {
  const mine = !!userId && task.assigneeId === userId && !isCancelledOrArchived(task)
  return {
    start: mine && NOT_STARTED.has(task.status),
    submit: mine && SUBMIT_FROM.has(task.status) && task.clientChangesOpen !== true,
  }
}
