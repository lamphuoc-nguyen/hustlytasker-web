import { describe, expect, it } from "vitest"
import { TASK_STATUSES } from "@/lib/api/types"
import {
  canCreateEmptyIn,
  canCreateFromFilesIn,
  canDragOnBoard,
  canDragTask,
  canUseStatusMenu,
  checkColumnDrop,
  checkManualMove,
  createdTaskStatus,
  clientChangesOpen,
  guidedActions,
  resolveTarget,
  returnsToQueue,
  statusMenuLockedReason,
  statusMenuTargets,
  type MovableTask,
  type TransitionActor,
} from "@/lib/task-transition-rules"
import { BOARD_COLUMNS } from "@/lib/task-status"

const WAITING = "Đang đợi giao"
const ASSIGNED = "Nhận task"
const IN_PROGRESS = "Đang thực hiện"
const REVISION = "Revision"
const OVERDUE = "Quá hạn"
const COMPLETED = "Hoàn tất"
const CANCELLED = "Đã huỷ"
const A2 = "Đã nộp video (nội bộ)"
const A3 = "Đang sửa feedback (nội bộ)"
const A4 = "Đã sửa feedback (nội bộ)"
const A5 = "Đã gửi video (khách)"
const A6 = "Đã nhận feedback (khách)"
const A7 = "Đã sửa feedback (khách)"

const ADMIN: TransitionActor = { isAdmin: true, userId: "admin-1", editorsLocked: false }
const EDITOR: TransitionActor = { isAdmin: false, userId: "ed-1", editorsLocked: false }
const LOCKED_EDITOR: TransitionActor = { ...EDITOR, editorsLocked: true }

const own = (status: string, extra: Partial<MovableTask> = {}): MovableTask => ({ status, assigneeId: "ed-1", ...extra })
const someoneElses = (status: string): MovableTask => ({ status, assigneeId: "ed-2" })
const unassigned = (status: string): MovableTask => ({ status, assigneeId: null })

const codeOf = (task: MovableTask, to: string, actor: TransitionActor, path?: "SINGLE" | "BULK") => {
  const verdict = checkManualMove(task, to, actor, path)
  return verdict.ok ? "ok" : (verdict.code ?? "noop")
}

describe("checkManualMove — editors", () => {
  it("allows moves inside Production and Internal review", () => {
    expect(codeOf(own(ASSIGNED), IN_PROGRESS, EDITOR)).toBe("ok")
    expect(codeOf(own(IN_PROGRESS), A2, EDITOR)).toBe("ok")
    expect(codeOf(own(IN_PROGRESS), ASSIGNED, EDITOR)).toBe("ok")
    expect(codeOf(own(REVISION), A2, EDITOR)).toBe("ok")
    expect(codeOf(own(A2), IN_PROGRESS, EDITOR)).toBe("ok")
    expect(codeOf(own(A3), IN_PROGRESS, EDITOR)).toBe("ok")
  })

  it("refuses someone else's task", () => {
    expect(codeOf(someoneElses(IN_PROGRESS), A2, EDITOR)).toBe(1129)
    expect(codeOf(unassigned(WAITING), IN_PROGRESS, EDITOR)).toBe(1129)
  })

  it("refuses every free move while T4 is on", () => {
    expect(codeOf(own(ASSIGNED), IN_PROGRESS, LOCKED_EDITOR)).toBe(1540)
    expect(codeOf(own(IN_PROGRESS), A2, LOCKED_EDITOR)).toBe(1540)
  })

  it("never into Completed, Cancelled or the client group", () => {
    for (const to of [COMPLETED, CANCELLED, A5, A6, A7]) {
      expect(codeOf(own(IN_PROGRESS), to, EDITOR)).toBe(1130)
    }
  })

  it("never out of a closed or client-group task", () => {
    for (const from of [COMPLETED, CANCELLED, A5, A6, A7]) {
      expect(codeOf(own(from), IN_PROGRESS, EDITOR)).not.toBe("ok")
    }
    expect(codeOf(own(COMPLETED), IN_PROGRESS, EDITOR)).toBe(1130)
    expect(codeOf(own(A6), A7, EDITOR)).toBe(1130)
  })

  it("never out of Overdue", () => {
    expect(codeOf(own(OVERDUE), IN_PROGRESS, EDITOR)).toBe(1541)
    expect(codeOf(own(OVERDUE), A2, EDITOR)).toBe(1541)
  })

  it("never into Fixing internal feedback, never into Internal feedback fixed (Confirm fix done)", () => {
    expect(codeOf(own(A2), A3, EDITOR)).toBe(1287)
    expect(codeOf(own(A3), A4, EDITOR)).toBe(1543)
    expect(codeOf(own(IN_PROGRESS), A4, EDITOR)).toBe(1543)
  })

  it("never from Assigned straight into review — Start first", () => {
    expect(codeOf(own(ASSIGNED), A2, EDITOR)).toBe(1542)
    expect(codeOf(own(ASSIGNED), REVISION, EDITOR)).toBe(1542)
  })

  it("sends In progress → Revision to Submit for review (the old link submission)", () => {
    const verdict = checkManualMove(own(IN_PROGRESS), REVISION, EDITOR)
    expect(verdict).toMatchObject({ ok: false, code: 1136, reason: "Use Submit for review to hand in your work." })
  })

  it("S3B-004: an editor may take their own submitted task back (AC41) — and only that; nothing past review is theirs", () => {
    const targets = statusMenuTargets(own(A2), EDITOR)
    expect(targets).toHaveLength(3)
    expect(targets).toEqual(expect.arrayContaining([ASSIGNED, IN_PROGRESS, REVISION]))
    // Not into feedback rounds, the client's rounds, Completed or Cancelled — and not someone else's task at all.
    expect(statusMenuTargets({ status: A2, assigneeId: "ed-2" }, EDITOR)).toEqual([])
    expect(statusMenuLockedReason(own(A2), { ...EDITOR, editorsLocked: true })).toBe(
      "Your agency locked status changes for editors. Use Start, Submit for review or Confirm fix done."
    )
  })

  it("restore first: a cancelled task never jumps into review", () => {
    expect(codeOf(own(CANCELLED), A2, EDITOR)).toBe(1531)
    expect(codeOf(own(IN_PROGRESS, { isArchived: true }), A2, ADMIN)).toBe(1531)
  })

  it("never offers a send to an editor", () => {
    const verdict = checkManualMove(own(IN_PROGRESS), A5, EDITOR)
    expect(verdict.ok).toBe(false)
  })
})

describe("checkManualMove — admins", () => {
  it("moves freely, review statuses included", () => {
    expect(codeOf(own(ASSIGNED), A2, ADMIN)).toBe("ok")
    expect(codeOf(own(A2), A3, ADMIN)).toBe("ok")
    expect(codeOf(own(A3), A4, ADMIN)).toBe("ok")
    expect(codeOf(own(OVERDUE), IN_PROGRESS, ADMIN)).toBe("ok")
    expect(codeOf(own(IN_PROGRESS), COMPLETED, ADMIN)).toBe("ok")
    expect(codeOf(own(IN_PROGRESS), REVISION, ADMIN)).toBe("ok")
  })

  it("treats a move into Sent to client as a send", () => {
    expect(checkManualMove(own(A2), A5, ADMIN)).toEqual({ ok: true, send: true })
    expect(checkManualMove(own(A2), IN_PROGRESS, ADMIN)).toEqual({ ok: true, send: false })
  })

  it("needs a live client link for the client's own rounds", () => {
    expect(codeOf(own(A2), A6, ADMIN)).toBe(1544)
    expect(codeOf(own(IN_PROGRESS), A7, ADMIN)).toBe(1544)
    expect(codeOf(own(A5), A6, ADMIN)).toBe("ok")
    expect(codeOf(own(A6), A7, ADMIN)).toBe("ok")
  })

  it("reopens a closed task one at a time, never in bulk (cancelling still works)", () => {
    expect(codeOf(own(COMPLETED), IN_PROGRESS, ADMIN, "SINGLE")).toBe("ok")
    expect(codeOf(own(COMPLETED), IN_PROGRESS, ADMIN, "BULK")).toBe(1545)
    expect(codeOf(own(COMPLETED), CANCELLED, ADMIN, "BULK")).toBe("ok")
  })

  it("keeps a task with nobody on it in Waiting to assign", () => {
    expect(codeOf(unassigned(WAITING), IN_PROGRESS, ADMIN)).toBe(1530)
    expect(codeOf(unassigned(WAITING), CANCELLED, ADMIN)).toBe("ok")
  })

  it("says a move to where the task already is changes nothing", () => {
    expect(codeOf(own(IN_PROGRESS), IN_PROGRESS, ADMIN)).toBe("noop")
    expect(codeOf(own(ASSIGNED), ASSIGNED, ADMIN)).toBe("noop")
    // An editor's Waiting to assign follows the assignee: on their assigned task it IS Assigned.
    expect(codeOf(own(ASSIGNED), WAITING, EDITOR)).toBe("noop")
  })

  it("returns an assigned task to the queue on Waiting to assign (QA VQ-32)", () => {
    expect(codeOf(own(ASSIGNED), WAITING, ADMIN)).toBe("ok")
    expect(codeOf(own(IN_PROGRESS), WAITING, ADMIN)).toBe("ok")
    expect(codeOf(own(A2), WAITING, ADMIN)).toBe("ok")
    expect(codeOf(own(A6), WAITING, ADMIN, "BULK")).toBe("ok")
    expect(checkManualMove(own(IN_PROGRESS), WAITING, ADMIN)).toEqual({ ok: true, send: false })
  })

  it("never returns a closed task to the queue: restore or reopen it first, as with Unassign", () => {
    expect(codeOf(own(COMPLETED), WAITING, ADMIN)).toBe(1548)
    expect(codeOf(own(CANCELLED), WAITING, ADMIN)).toBe(1531)
    expect(codeOf(own("Đã hủy"), WAITING, ADMIN)).toBe(1531)
    expect(codeOf(own(IN_PROGRESS, { isArchived: true }), WAITING, ADMIN)).toBe(1531)
    // In bulk the closed-task rule answers first, as on the server.
    expect(codeOf(own(COMPLETED), WAITING, ADMIN, "BULK")).toBe(1545)
    // Reopening a closed task still works with any other status.
    expect(codeOf(own(COMPLETED), ASSIGNED, ADMIN)).toBe("ok")
    expect(codeOf(own(CANCELLED), IN_PROGRESS, ADMIN)).toBe("ok")
    // A cancelled task with nobody on it reopens into the queue (it keeps its deadline: not a return).
    expect(codeOf(unassigned(CANCELLED), WAITING, ADMIN)).toBe("ok")
    // An archived working task whose editor is gone is still a return — refused until restored.
    expect(codeOf({ ...unassigned(IN_PROGRESS), isArchived: true }, WAITING, ADMIN)).toBe(1531)
  })
})

describe("resolveTarget", () => {
  it("derives Waiting to assign / Assigned from the assignee", () => {
    expect(resolveTarget(own(IN_PROGRESS), WAITING)).toBe(ASSIGNED)
    expect(resolveTarget(own(IN_PROGRESS), WAITING, EDITOR)).toBe(ASSIGNED)
    expect(resolveTarget(unassigned(WAITING), ASSIGNED)).toBe(WAITING)
    expect(resolveTarget(unassigned(WAITING), ASSIGNED, ADMIN)).toBe(WAITING)
    expect(resolveTarget(own(IN_PROGRESS), A2)).toBe(A2)
  })

  it("keeps an admin's Waiting to assign — the return to the queue — even with an editor on the task", () => {
    expect(resolveTarget(own(IN_PROGRESS), WAITING, ADMIN)).toBe(WAITING)
    expect(resolveTarget(own(ASSIGNED), WAITING, ADMIN)).toBe(WAITING)
    expect(resolveTarget(own(IN_PROGRESS), ASSIGNED, ADMIN)).toBe(ASSIGNED)
  })
})

describe("returnsToQueue", () => {
  it("is an admin's Waiting to assign on a task with an editor", () => {
    expect(returnsToQueue(own(ASSIGNED), WAITING, ADMIN)).toBe(true)
    expect(returnsToQueue(own(A5), WAITING, ADMIN)).toBe(true)
    expect(returnsToQueue(own(IN_PROGRESS), ASSIGNED, ADMIN)).toBe(false)
    expect(returnsToQueue(own(IN_PROGRESS), WAITING, EDITOR)).toBe(false)
  })

  it("is also the queue for working status whose editor is gone, but not a reopen or a stay", () => {
    expect(returnsToQueue(unassigned(IN_PROGRESS), WAITING, ADMIN)).toBe(true)
    expect(returnsToQueue(unassigned(A2), WAITING, ADMIN)).toBe(true)
    expect(returnsToQueue(unassigned(WAITING), WAITING, ADMIN)).toBe(false)
    expect(returnsToQueue(unassigned(CANCELLED), WAITING, ADMIN)).toBe(false)
    expect(returnsToQueue(unassigned(COMPLETED), WAITING, ADMIN)).toBe(false)
  })

  it("reads the status the move writes: Assigned on a working task with nobody on it lands on Waiting to assign", () => {
    // The board's To Do column drops Assigned; the server derives Waiting to assign there (C4) and clears the deadline.
    expect(returnsToQueue(unassigned(IN_PROGRESS), ASSIGNED, ADMIN)).toBe(true)
    expect(returnsToQueue(unassigned(A2), ASSIGNED, ADMIN)).toBe(true)
    expect(returnsToQueue(unassigned(WAITING), ASSIGNED, ADMIN)).toBe(false)
    expect(returnsToQueue(unassigned(IN_PROGRESS), ASSIGNED, EDITOR)).toBe(false)
  })
})

describe("statusMenuTargets", () => {
  it("offers an editor only their area, never Overdue or Waiting to assign", () => {
    expect(statusMenuTargets(own(IN_PROGRESS), EDITOR)).toEqual([ASSIGNED, A2])
    expect(statusMenuTargets(own(ASSIGNED), EDITOR)).toEqual([IN_PROGRESS])
    expect(statusMenuTargets(own(A3), EDITOR)).toEqual([ASSIGNED, IN_PROGRESS, REVISION, A2])
  })

  it("offers an editor nothing while T4 is on, on Overdue, with the client, or on someone else's task", () => {
    expect(statusMenuTargets(own(IN_PROGRESS), LOCKED_EDITOR)).toEqual([])
    expect(statusMenuTargets(own(OVERDUE), EDITOR)).toEqual([])
    expect(statusMenuTargets(own(A5), EDITOR)).toEqual([])
    expect(statusMenuTargets(someoneElses(IN_PROGRESS), EDITOR)).toEqual([])
    expect(canUseStatusMenu(own(IN_PROGRESS), LOCKED_EDITOR)).toBe(false)
  })

  it("offers an admin every status but the client rounds of a task that was never sent", () => {
    const targets = statusMenuTargets(own(IN_PROGRESS), ADMIN)
    expect(targets).toContain(A2)
    expect(targets).toContain(A3)
    expect(targets).toContain(A5)
    expect(targets).toContain(COMPLETED)
    expect(targets).toContain(CANCELLED)
    expect(targets).toContain(OVERDUE)
    expect(targets).not.toContain(A6)
    expect(targets).not.toContain(A7)
    expect(targets).not.toContain(IN_PROGRESS)
    expect(statusMenuTargets(own(A5), ADMIN)).toEqual(expect.arrayContaining([A6, A7]))
  })

  it("offers an admin Waiting to assign on an assigned task, but not on a closed one (QA VQ-32)", () => {
    expect(statusMenuTargets(own(IN_PROGRESS), ADMIN)).toContain(WAITING)
    expect(statusMenuTargets(own(IN_PROGRESS), ADMIN)).toContain(ASSIGNED)
    expect(statusMenuTargets(own(ASSIGNED), ADMIN)).toContain(WAITING)
    expect(statusMenuTargets(own(COMPLETED), ADMIN)).not.toContain(WAITING)
    expect(statusMenuTargets(own(CANCELLED), ADMIN)).not.toContain(WAITING)
    expect(statusMenuTargets(own(IN_PROGRESS), EDITOR)).not.toContain(WAITING)
  })

  it("offers only Cancel for a task nobody is on", () => {
    expect(statusMenuTargets(unassigned(WAITING), ADMIN)).toEqual([CANCELLED])
  })

  it("keeps the usual status order", () => {
    const targets = statusMenuTargets(own(OVERDUE), ADMIN)
    const order = targets.map((s) => TASK_STATUSES.indexOf(s))
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })
})

describe("statusMenuLockedReason", () => {
  it("explains the read-only cell to the task's editor", () => {
    expect(statusMenuLockedReason(own(IN_PROGRESS), LOCKED_EDITOR)).toMatch(/locked status changes/)
    expect(statusMenuLockedReason(own(OVERDUE), EDITOR)).toMatch(/overdue/)
    expect(statusMenuLockedReason(own(A6), EDITOR)).toMatch(/with the client/)
    expect(statusMenuLockedReason(own(IN_PROGRESS), EDITOR)).toBeNull()
    expect(statusMenuLockedReason(someoneElses(IN_PROGRESS), LOCKED_EDITOR)).toBeNull()
    expect(statusMenuLockedReason(own(IN_PROGRESS), ADMIN)).toBeNull()
  })
})

describe("dragging", () => {
  it("is off for editors while T4 is on, never for admins", () => {
    expect(canDragOnBoard(ADMIN)).toBe(true)
    expect(canDragOnBoard({ ...ADMIN, editorsLocked: true })).toBe(true)
    expect(canDragOnBoard(EDITOR)).toBe(true)
    expect(canDragOnBoard(LOCKED_EDITOR)).toBe(false)
  })

  it("lets an editor pick up only their own task in their area", () => {
    expect(canDragTask(own(IN_PROGRESS), EDITOR)).toBe(true)
    expect(canDragTask(own(A3), EDITOR)).toBe(true)
    expect(canDragTask(own(OVERDUE), EDITOR)).toBe(false)
    expect(canDragTask(own(A5), EDITOR)).toBe(false)
    expect(canDragTask(own(COMPLETED), EDITOR)).toBe(false)
    expect(canDragTask(someoneElses(IN_PROGRESS), EDITOR)).toBe(false)
    expect(canDragTask(own(IN_PROGRESS), LOCKED_EDITOR)).toBe(false)
    expect(canDragTask(someoneElses(A6), ADMIN)).toBe(true)
  })
})

describe("checkColumnDrop", () => {
  it("maps each column to its status", () => {
    expect(checkColumnDrop(own(ASSIGNED), "inProgress", EDITOR)).toEqual({ ok: true, status: IN_PROGRESS, send: false })
    expect(checkColumnDrop(own(IN_PROGRESS), "supervisor", EDITOR)).toEqual({ ok: true, status: A2, send: false })
    expect(checkColumnDrop(own(IN_PROGRESS), "todo", EDITOR)).toEqual({ ok: true, status: ASSIGNED, send: false })
    expect(checkColumnDrop(own(IN_PROGRESS), "approved", ADMIN)).toEqual({ ok: true, status: COMPLETED, send: false })
  })

  it("makes an admin's drop on Client Approval a send", () => {
    expect(checkColumnDrop(own(A2), "client", ADMIN)).toEqual({ ok: true, status: A5, send: true })
  })

  it("refuses an editor's drop on the client and approved columns, with a reason", () => {
    expect(checkColumnDrop(own(A2), "client", EDITOR)).toMatchObject({ ok: false, code: 1130 })
    expect(checkColumnDrop(own(A2), "approved", EDITOR)).toMatchObject({
      ok: false,
      reason: "Only a manager can mark a task Completed.",
    })
    expect(checkColumnDrop(own(ASSIGNED), "supervisor", EDITOR)).toMatchObject({ ok: false, code: 1542 })
  })

  it("never drops on Posted", () => {
    expect(checkColumnDrop(own(IN_PROGRESS), "posted", ADMIN)).toMatchObject({ ok: false })
  })

  it("gives every refusal a reason to show", () => {
    for (const column of BOARD_COLUMNS) {
      for (const status of TASK_STATUSES) {
        for (const actor of [ADMIN, EDITOR, LOCKED_EDITOR]) {
          const verdict = checkColumnDrop(own(status), column, actor)
          if (!verdict.ok) expect(verdict.reason.length).toBeGreaterThan(0)
        }
      }
    }
  })
})

describe("creating from a column", () => {
  it("offers files everywhere a new task can start, but not Client Approval or Posted", () => {
    expect(BOARD_COLUMNS.filter(canCreateFromFilesIn)).toEqual(["todo", "inProgress", "revisions", "supervisor", "approved"])
  })

  it("offers an empty task only in To Do (it has nobody on it)", () => {
    expect(BOARD_COLUMNS.filter(canCreateEmptyIn)).toEqual(["todo"])
  })

  it("moves a created task only when someone is on it, and never to the client", () => {
    expect(createdTaskStatus("inProgress", true)).toBe(IN_PROGRESS)
    expect(createdTaskStatus("supervisor", true)).toBe(A2)
    expect(createdTaskStatus("inProgress", false)).toBeNull()
    expect(createdTaskStatus("todo", true)).toBeNull()
    expect(createdTaskStatus("client", true)).toBeNull()
    expect(createdTaskStatus("posted", true)).toBeNull()
  })
})

describe("guidedActions", () => {
  it("gives the task's editor Start on Assigned and Submit for review on work in progress", () => {
    expect(guidedActions(own(ASSIGNED), "ed-1")).toEqual({ start: true, submit: false })
    expect(guidedActions(own(IN_PROGRESS), "ed-1")).toEqual({ start: false, submit: true })
    expect(guidedActions(own(REVISION), "ed-1")).toEqual({ start: false, submit: true })
    expect(guidedActions(own(A4), "ed-1")).toEqual({ start: false, submit: true })
  })

  it("gives nothing on Overdue, in review, closed, or on someone else's task", () => {
    for (const status of [OVERDUE, A2, A3, A5, COMPLETED, CANCELLED]) {
      expect(guidedActions(own(status), "ed-1")).toEqual({ start: false, submit: false })
    }
    expect(guidedActions(someoneElses(IN_PROGRESS), "ed-1")).toEqual({ start: false, submit: false })
    expect(guidedActions(own(IN_PROGRESS, { isArchived: true }), "ed-1")).toEqual({ start: false, submit: false })
    expect(guidedActions(own(IN_PROGRESS), null)).toEqual({ start: false, submit: false })
  })

  it("holds Submit back while the client's request for changes is open — the same rule as the task view", () => {
    expect(guidedActions(own(REVISION, { clientChangesOpen: true }), "ed-1")).toEqual({ start: false, submit: false })
    expect(guidedActions(own(REVISION, { clientChangesOpen: false }), "ed-1")).toEqual({ start: false, submit: true })
    expect(guidedActions(own(IN_PROGRESS), "ed-1")).toEqual({ start: false, submit: true })
    expect(clientChangesOpen("CHANGES")).toBe(true)
    expect(clientChangesOpen("APPROVED")).toBe(false)
    expect(clientChangesOpen(null)).toBe(false)
  })
})
