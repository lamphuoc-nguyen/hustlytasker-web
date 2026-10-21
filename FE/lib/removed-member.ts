import type { RemovedFrom } from "@/lib/api/types"
import { CLOSED_STATUSES } from "@/lib/task-turn"

/**
 * Owner decision D13 — a member removed from the agency or from a folder keeps their name on the tasks they had, with a
 * visible marker; the task stays theirs (no return to the queue) and they get no task notices. The server says who is
 * removed (BE-CONTRACT.md "D13": `assigneeRemoved`, `assigneeRemovedFrom`, `assigneeRemovedName` and the same three for
 * the Manager), read from membership, never from a role table. This module only reads those fields.
 */

/** The D13 fields a task carries. `TaskResponse` and `TaskListItemResponse` both fit. */
export interface RemovedMarkerFields {
  assigneeId: string | null
  managerId?: string | null
  assigneeRemoved?: boolean
  assigneeRemovedFrom?: RemovedFrom | null
  assigneeRemovedName?: string | null
  managerRemoved?: boolean
  managerRemovedFrom?: RemovedFrom | null
  managerRemovedName?: string | null
}

/** A task's assignee or Manager who is no longer in the task's folder. */
export interface RemovedPerson {
  userId: string
  /** The name the server sent (the folder's member list no longer has it). */
  name: string
  from: RemovedFrom
}

/**
 * The marker word, true for every way of leaving: `AGENCY` is a removal by the agency's Owner or an admin (D13's own
 * wording); `FOLDER` also covers someone who left the folder themselves, so it says where they are not, not who did it.
 */
export const REMOVED_MARKER: Record<RemovedFrom, string> = {
  AGENCY: "Removed from the agency",
  FOLDER: "No longer in the folder",
}

/** When the server sent no name: `TaskPeople.Removed` carries null once the person's account itself is gone. */
const UNNAMED = "Former member"

/**
 * The assignee (or Manager) when the server marks them removed; null when they are a member, there is nobody, or the
 * server predates D13 (fields absent: behave as before). A missing `…RemovedFrom` reads as `FOLDER`, which is true of
 * anyone marked removed (no member row in the task's folder).
 */
export function removedPerson(
  task: RemovedMarkerFields | null | undefined,
  who: "assignee" | "manager"
): RemovedPerson | null {
  if (!task) return null
  const userId = who === "assignee" ? task.assigneeId : (task.managerId ?? null)
  const removed = who === "assignee" ? task.assigneeRemoved : task.managerRemoved
  if (!userId || removed !== true) return null
  const name = (who === "assignee" ? task.assigneeRemovedName : task.managerRemovedName)?.trim()
  const from = (who === "assignee" ? task.assigneeRemovedFrom : task.managerRemovedFrom) === "AGENCY" ? "AGENCY" : "FOLDER"
  return { userId, name: name || UNNAMED, from }
}

/** What the (?) needs to know about the task itself: whether the server would let anyone assign it now. */
export interface RemovedHelpTask {
  status?: string | null
  isArchived?: boolean | null
}

/**
 * The (?) beside a removed person on the task's own header. Each line holds for every automation switch: the name stays
 * (no return to the queue), no new task notice reaches a removed person (in-app or email, BE-CONTRACT.md "D13"; what
 * they had before stays in their bell), and only a folder Owner or Supervisor (OWNER/ADMIN) may assign the task or set
 * its Manager — the server refuses a removed person as either (1131, TASK_MANAGER_INVALID).
 *
 * Assigning is offered only while the server allows it: `assignTask` refuses a Completed task (reopen first,
 * TASK_COMPLETED_REOPEN_FIRST) and a cancelled or archived one (TASK_ARCHIVED), and an unknown status claims nothing
 * (PLAN §2.3). Picking another Manager (`updateTask`) has no such status rule.
 */
export function removedPeopleHelp(
  people: { assignee: RemovedPerson | null; manager: RemovedPerson | null },
  task: RemovedHelpTask
): string[] {
  const assignable = !!task.status && !CLOSED_STATUSES.has(task.status) && task.isArchived !== true
  const reassign = !!people.assignee && assignable
  const next =
    reassign && people.manager
      ? "A folder Owner or Supervisor can assign the task to someone else and pick another Manager."
      : reassign
        ? "A folder Owner or Supervisor can assign the task to someone else."
        : people.manager
          ? "A folder Owner or Supervisor can pick another Manager."
          : null
  return [
    "Someone no longer in the agency or the folder keeps their name on the task, so the record of who worked on it stays.",
    "They no longer get notifications about this task.",
    ...(next ? [next] : []),
  ]
}
