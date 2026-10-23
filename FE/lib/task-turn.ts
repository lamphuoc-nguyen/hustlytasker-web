import type { TaskStatusValue } from "@/lib/api"
import {
  CLIENT_REVIEW_STATUSES,
  INTERNAL_REVIEW_STATUSES,
  PRODUCTION_STATUSES,
  clientChangesOpen,
} from "@/lib/task-transition-rules"

/**
 * Whose move a task waits on, named by relationship — the task's assignee, its Manager, the client, several reviewers,
 * or nobody (owner decisions D1 + D9, PLAN WP0.2, PLAN-REVIEW #6). One pure source for the status chip's "· with …"
 * and the next-step strip, so a list, a board card and the task view never disagree.
 *
 * The rules follow `TaskStatusCatalog` (API task/util/TaskStatusCatalog.java) and `lib/task-transition-rules.ts`, never
 * the doc comments on the status types. Permission facts are inputs only (`callerCanSendToClient`, the review switches):
 * nothing here decides what a person may do, and role words never appear — "manager" is the task's Manager link.
 */

/** Spec v2 §4 status strings this module branches on. Typed so a typo fails the build. */
export const TURN_STATUS = {
  WAITING: "Đang đợi giao",
  ASSIGNED: "Nhận task",
  IN_PROGRESS: "Đang thực hiện",
  REVISION: "Revision",
  OVERDUE: "Quá hạn",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã huỷ",
  A2: "Đã nộp video (nội bộ)",
  A3: "Đang sửa feedback (nội bộ)",
  A4: "Đã sửa feedback (nội bộ)",
  A5: "Đã gửi video (khách)",
  A6: "Đã nhận feedback (khách)",
  A7: "Đã sửa feedback (khách)",
} as const satisfies Record<string, TaskStatusValue>

/** Legacy spellings: still read (old rows), never written (TaskStatusCatalog.ASSIGNED_LEGACY / CANCELLED_LEGACY). */
export const ASSIGNED_LEGACY = "Đã nhận task"
export const CANCELLED_LEGACY = "Đã hủy"

const S = TURN_STATUS

/** Not started yet: Start is the next move (TaskTransitionGuard.NOT_STARTED). */
export const NOT_STARTED_STATUSES: ReadonlySet<string> = new Set([S.ASSIGNED, ASSIGNED_LEGACY])
/** Closed: nobody's move (TaskStatusCatalog.TERMINAL). */
export const CLOSED_STATUSES: ReadonlySet<string> = new Set([S.COMPLETED, S.CANCELLED, CANCELLED_LEGACY])
/** The review decisions Approve & send answers (ReviewSendPolicy; video-review-view `canApproveAndSend`). */
export const DECISION_STATUSES: ReadonlySet<string> = new Set([S.A2, S.A4, S.A7])
/** The editor's own moves: work, Revision and the two fix rounds (TaskStatusCatalog.WAITING_ON_EDITOR + production). */
const ASSIGNEE_STATUSES: ReadonlySet<string> = new Set([
  S.ASSIGNED,
  ASSIGNED_LEGACY,
  S.IN_PROGRESS,
  S.REVISION,
  S.A3,
  S.A6,
])
/** Every status the server recognizes: 13 current + 2 legacy spellings (TaskStatusCatalog.VALID). */
const KNOWN_STATUSES: ReadonlySet<string> = new Set([
  ...PRODUCTION_STATUSES,
  ...INTERNAL_REVIEW_STATUSES,
  ...CLIENT_REVIEW_STATUSES,
  ...CLOSED_STATUSES,
])

export type TurnActor = "assignee" | "manager" | "client" | "reviewers" | "nobody" | "unknown"

/**
 * The review switches the turn depends on — `WorkspaceSettingsResponse` fits as is (any board member may read them,
 * API tenant/service/impl/WorkspaceSettingsServiceImpl). Null or a missing field = not known yet.
 */
export interface TurnSettings {
  /** C1 — a finished cut moves the task into review. */
  moveToReviewWhenReady?: boolean | null
  /** C2 — the client's "Request changes" moves the task. */
  moveOnClientChanges?: boolean | null
  /** T3 — a revised cut does what Confirm fix done does once it is ready. */
  autoSubmitRevisedVersions?: boolean | null
  /** The task's own editor may Approve & send (ReviewSendPolicy ASSIGNEE). */
  extendedEditorPermissions?: boolean | null
  /** Once the task has been with the client, later rounds need a manager to send (ReviewSendPolicy SUPERVISOR_EVERY_ROUND). */
  supervisorReviewEveryRound?: boolean | null
}

export interface TurnInput {
  status: string | null | undefined
  assigneeId: string | null | undefined
  /** The task's Manager (TaskResponse.managerId). Absent on servers older than V76 — read as "no Manager". */
  managerId?: string | null
  /** An archived task is closed like a cancelled one (`isClosedTask`). */
  isArchived?: boolean | null
  /**
   * Task view: `TaskResponse.clientReview` — null means no client mark. Leave it undefined on list items, which carry
   * only the flags below.
   */
  clientReview?: string | null
  /** List: `TaskListItemResponse.clientChangesOpen` (the server's clientReview = CHANGES test). */
  clientChangesOpen?: boolean | null
  /**
   * List: the client approved — B1 `TaskListItemResponse.clientApproved` (the client mark is APPROVED; it stays true
   * after Completed, which is why only Sent to client reads it here). Undefined on a server before B1: Sent to client is
   * then "unknown" and the chip shows the status alone.
   */
  clientApproved?: boolean | null
  settings?: TurnSettings | null
  /**
   * The server's ReviewSendPolicy answer for the viewer (`TaskReviewAssetResponse.callerCanSendToClient`); undefined or
   * null = unknown. A board manager (OWNER/ADMIN) always may — ReviewSendPolicy.ADMIN — so a caller that knows the
   * viewer is one may pass true. Never computed here.
   */
  callerCanSendToClient?: boolean | null
}

export interface Turn {
  actor: TurnActor
  /** The task's assignee and Manager, carried for {@link turnLabel}. */
  assigneeId: string | null
  managerId: string | null
  /**
   * "you" may be said to the viewer who is that person. False at Submitted for review, Internal feedback fixed and
   * Client feedback fixed unless the server said the viewer may send (`callerCanSendToClient === true`).
   */
  youAllowed: boolean
}

/** The client's mark on the task, from the task view's `clientReview` or the list's flags. */
export type ClientMark = "none" | "awaiting" | "changes" | "approved" | "unknown"

export function clientMarkOf(
  input: Pick<TurnInput, "clientReview" | "clientChangesOpen" | "clientApproved">
): ClientMark {
  if (input.clientReview !== undefined) {
    if (input.clientReview === null) return "none"
    if (clientChangesOpen(input.clientReview)) return "changes"
    if (input.clientReview === "AWAITING") return "awaiting"
    if (input.clientReview === "APPROVED") return "approved"
    return "unknown"
  }
  if (input.clientChangesOpen === true) return "changes"
  if (input.clientApproved === true) return "approved"
  // B1: with both flags false the client hasn't decided (AWAITING) or there is no mark — both read "with the client".
  // Without clientApproved (a server before B1) the list can't tell "waiting for the client" from "approved".
  if (input.clientApproved === false && input.clientChangesOpen === false) return "awaiting"
  return "unknown"
}

/**
 * Whether the task's own editor may Approve & send at this status, from the switches alone (ReviewSendPolicy): false
 * with extended permissions off, false at Client feedback fixed with "supervisor review every round" on (the task has
 * been with the client by then), true otherwise with extended permissions on — at Submitted for review and Internal
 * feedback fixed that still depends on the task's history, so it is a "maybe". Null while the switches are unknown.
 *
 * For the turn words only ("in review" vs the Manager's name), so it stays inside this module: nothing may offer, hide
 * or enable a button on it — whether a person may send is the server's `callerCanSendToClient` (owner decision D1).
 */
function editorMaySendBySwitches(status: string, settings: TurnSettings | null | undefined): boolean | null {
  const extended = settings?.extendedEditorPermissions
  if (typeof extended !== "boolean") return null
  if (!extended) return false
  if (status === S.A7 && settings?.supervisorReviewEveryRound === true) return false
  return true
}

export function isKnownTurnStatus(status: string | null | undefined): status is string {
  return !!status && KNOWN_STATUSES.has(status)
}

/** Who acts next on the task. */
export function whoseTurn(input: TurnInput): Turn {
  const assigneeId = input.assigneeId || null
  const managerId = input.managerId || null
  const turn = (actor: TurnActor, youAllowed = true): Turn => ({ actor, assigneeId, managerId, youAllowed })
  const status = input.status

  if (!isKnownTurnStatus(status)) return turn("unknown", false)
  if (CLOSED_STATUSES.has(status) || input.isArchived === true) return turn("nobody", false)
  // Waiting to assign: picking an editor is a manager's move. Overdue: editors can't move out of it
  // (TaskTransitionGuard TASK_OVERDUE_MANAGER_DECIDES) and Submit doesn't start from it (SUBMIT_FROM).
  if (status === S.WAITING || status === S.OVERDUE) return turn("manager")
  // Production, Revision (TaskStatusCatalog.WAITING_ON_EDITOR) and the two fix rounds are the editor's — or, with
  // nobody on the task (R4), the manager's.
  if (ASSIGNEE_STATUSES.has(status)) return turn(assigneeId ? "assignee" : "manager")
  if (DECISION_STATUSES.has(status)) {
    const known = typeof input.callerCanSendToClient === "boolean"
    // The server answered for this viewer: the Manager decides; "you" only for someone the server lets send.
    if (known) return turn("manager", input.callerCanSendToClient === true)
    const editorMaySend = editorMaySendBySwitches(status, input.settings)
    if (editorMaySend === false) return turn("manager", false)
    // Extended permissions on and the viewer unresolved: the Manager or the editor may decide.
    if (editorMaySend === true) return turn("reviewers", false)
    return turn("unknown", false)
  }
  if (status === S.A5) {
    switch (clientMarkOf(input)) {
      case "approved":
        // The client approved: it waits at Sent to client until a manager marks it complete (REASON_V8).
        return turn("manager")
      case "changes":
        // C2 off: the request is marked, the status stays — the fix is the editor's new version (V7 on READY).
        return turn(assigneeId ? "assignee" : "manager")
      case "awaiting":
      case "none":
        return turn("client")
      default:
        return turn("unknown", false)
    }
  }
  return turn("unknown", false)
}

export interface TurnViewer {
  userId: string | null | undefined
}

export interface TurnNames {
  assignee?: string | null
  manager?: string | null
}

/**
 * The chip's turn text: "with you", "with <Name>", "with the client", "with a manager" (the task has no Manager) or
 * "in review" (several people may decide). Null when there is nothing true to say — nobody's turn, an unknown turn, or
 * a person whose name isn't loaded yet (the chip then shows the status alone).
 */
export function turnLabel(turn: Turn, viewer: TurnViewer, names: TurnNames = {}): string | null {
  const isViewer = (id: string | null) => !!id && !!viewer.userId && id === viewer.userId
  switch (turn.actor) {
    case "assignee": {
      if (!turn.assigneeId) return null
      if (isViewer(turn.assigneeId) && turn.youAllowed) return "with you"
      return names.assignee ? `with ${names.assignee}` : null
    }
    case "manager": {
      if (!turn.managerId) return "with a manager"
      if (isViewer(turn.managerId) && turn.youAllowed) return "with you"
      return names.manager ? `with ${names.manager}` : null
    }
    case "client":
      return "with the client"
    case "reviewers":
      return "in review"
    default:
      return null
  }
}
