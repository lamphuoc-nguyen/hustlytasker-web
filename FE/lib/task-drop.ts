/**
 * What dropping a task card on a board column does (VX-BOARD-DRAG-001). Both views of the project page — the
 * Kanban and the grouped list — ask this one function, so a column never accepts a card in one view and refuses
 * it in the other. They call it at drag start for every column, which is how a column can say
 * "Drop to send to the client" or why it's locked while the card is still in the air.
 *
 * Review columns aren't plain status writes: a drop there runs the same guarded action the review page's button
 * does (submit for review, approve & send, confirm complete), because those carry side effects — a client share
 * link, notifications — that writing the status directly would skip. The server re-checks every one of them;
 * the rules here only keep the board from offering a move that can't work.
 */
import { taskColumnOf, DROP_COLUMN_TO_STATUS, type TaskColumn } from "@/lib/task-status"
import type { TaskStatusValue } from "@/lib/api"

/* Review-pipeline statuses (mirrors xyz.hustlytasker.task.util.TaskStatusCatalog). */
export const REVIEW_SUBMITTED = "Đã nộp video (nội bộ)" // A2
export const REVIEW_FIXING_INTERNAL = "Đang sửa feedback (nội bộ)" // A3
export const REVIEW_FIXED_INTERNAL = "Đã sửa feedback (nội bộ)" // A4
export const REVIEW_SENT_TO_CLIENT = "Đã gửi video (khách)" // A5

export type DropPlan =
  | { kind: "status"; status: TaskStatusValue }
  | { kind: "unassign" }
  | { kind: "submit-review" }
  | { kind: "send-to-client" }
  | { kind: "confirm-complete" }
  | { kind: "blocked"; reason: string }

export type DropAction = Exclude<DropPlan, { kind: "blocked" }>["kind"]

/** The column's line while a card that would trigger this is over the board. */
export const DROP_ACTION_LABELS: Record<DropAction, string> = {
  status: "Drop to move here",
  unassign: "Drop to unassign",
  "submit-review": "Drop to submit for review",
  "send-to-client": "Drop to send to the client",
  "confirm-complete": "Drop to mark complete",
}

export interface DropTask {
  status: string
  assigneeId: string | null
}

export interface DropViewer {
  userId: string | null
  isAdmin: boolean
}

const IN_REVIEW = new Set<TaskColumn>(["review", "clientReview"])

/** Null when `to` is the column the card already sits in — nothing to do, nothing to show. */
export function planTaskDrop(task: DropTask, to: TaskColumn, viewer: DropViewer): DropPlan | null {
  const from = taskColumnOf(task.status)
  if (from === to) return null
  const blocked = (reason: string): DropPlan => ({ kind: "blocked", reason })

  // Backend TaskTransitionGuard: a member moves only their own task, and never into a terminal status.
  if (!viewer.isAdmin && (!task.assigneeId || task.assigneeId !== viewer.userId)) {
    return blocked("Only the assignee or an admin can move this task.")
  }
  if (from === null) return blocked("This task has no stage on the board.")

  if (to === "waiting") {
    if (!viewer.isAdmin) return blocked("Only admins can unassign a task.")
    if (IN_REVIEW.has(from)) return blocked("A task in review can't be unassigned.")
    return { kind: "unassign" }
  }
  if (from === "waiting") return blocked("Assign someone first — open the task to pick who.")

  if (to === "review") {
    if (from === "clientReview") return blocked("It's with the client — a new upload brings it back to internal review.")
    if (from === "completed") return blocked("A completed task doesn't go back into review.")
    return { kind: "submit-review" }
  }

  if (to === "clientReview") {
    if (task.status === REVIEW_SUBMITTED || task.status === REVIEW_FIXED_INTERNAL) return { kind: "send-to-client" }
    if (task.status === REVIEW_FIXING_INTERNAL) return blocked("Confirm the internal fix on the review page first.")
    return blocked("Submit it for internal review first.")
  }

  if (to === "completed") {
    if (!viewer.isAdmin) return blocked("Only admins can complete a task.")
    if (IN_REVIEW.has(from)) {
      // Backend confirm-complete: only from submitted-for-review or sent-to-client, and only with an approved cut.
      return task.status === REVIEW_SUBMITTED || task.status === REVIEW_SENT_TO_CLIENT
        ? { kind: "confirm-complete" }
        : blocked("Finish this review round on the review page first.")
    }
  }

  if (IN_REVIEW.has(from)) return blocked("A task in review moves on from the review page.")

  const status = DROP_COLUMN_TO_STATUS[to]
  return status ? { kind: "status", status } : blocked("Tasks can't be moved here.")
}

/** Every column's answer for one card — computed once at drag start. */
export function planColumns(task: DropTask, columns: readonly TaskColumn[], viewer: DropViewer) {
  return Object.fromEntries(columns.map((column) => [column, planTaskDrop(task, column, viewer)])) as Record<
    TaskColumn,
    DropPlan | null
  >
}
