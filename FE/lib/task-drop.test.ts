import { describe, expect, it } from "vitest"

import { planColumns, planTaskDrop } from "./task-drop"

const admin = { userId: "admin", isAdmin: true }
const editor = { userId: "ed", isAdmin: false }
const task = (status: string, assigneeId: string | null = "ed") => ({ status, assigneeId })

describe("planTaskDrop", () => {
  it("does nothing for the card's own column", () => {
    expect(planTaskDrop(task("Đang thực hiện"), "inProgress", admin)).toBeNull()
    // Revision rolls up into In Progress too.
    expect(planTaskDrop(task("Revision"), "inProgress", admin)).toBeNull()
  })

  it("writes the column's status between the plain columns", () => {
    expect(planTaskDrop(task("Nhận task"), "inProgress", admin)).toEqual({ kind: "status", status: "Đang thực hiện" })
    expect(planTaskDrop(task("Đang thực hiện"), "completed", admin)).toEqual({ kind: "status", status: "Hoàn tất" })
    expect(planTaskDrop(task("Hoàn tất"), "assigned", admin)).toEqual({ kind: "status", status: "Nhận task" })
  })

  it("submits for review from any plain working column", () => {
    for (const status of ["Nhận task", "Đang thực hiện", "Quá hạn"]) {
      expect(planTaskDrop(task(status), "review", admin)).toEqual({ kind: "submit-review" })
    }
    expect(planTaskDrop(task("Hoàn tất"), "review", admin)?.kind).toBe("blocked")
  })

  it("sends to the client only from the states approve-send accepts", () => {
    expect(planTaskDrop(task("Đã nộp video (nội bộ)"), "clientReview", admin)).toEqual({ kind: "send-to-client" })
    expect(planTaskDrop(task("Đã sửa feedback (nội bộ)"), "clientReview", admin)).toEqual({ kind: "send-to-client" })
    expect(planTaskDrop(task("Đang sửa feedback (nội bộ)"), "clientReview", admin)?.kind).toBe("blocked")
    expect(planTaskDrop(task("Đang thực hiện"), "clientReview", admin)?.kind).toBe("blocked")
  })

  it("completes a review task through confirm-complete, never a plain write", () => {
    expect(planTaskDrop(task("Đã nộp video (nội bộ)"), "completed", admin)).toEqual({ kind: "confirm-complete" })
    expect(planTaskDrop(task("Đã gửi video (khách)"), "completed", admin)).toEqual({ kind: "confirm-complete" })
    expect(planTaskDrop(task("Đã nhận feedback (khách)"), "completed", admin)?.kind).toBe("blocked")
  })

  it("won't pull a task out of review into a plain column", () => {
    expect(planTaskDrop(task("Đã gửi video (khách)"), "inProgress", admin)?.kind).toBe("blocked")
    expect(planTaskDrop(task("Đã gửi video (khách)"), "review", admin)?.kind).toBe("blocked")
  })

  it("unassigns on Waiting, and needs an assignee to leave it", () => {
    expect(planTaskDrop(task("Đang thực hiện"), "waiting", admin)).toEqual({ kind: "unassign" })
    expect(planTaskDrop(task("Đã nộp video (nội bộ)"), "waiting", admin)?.kind).toBe("blocked")
    expect(planTaskDrop(task("Đang đợi giao", null), "inProgress", admin)?.kind).toBe("blocked")
  })

  it("follows the backend guard for members", () => {
    expect(planTaskDrop(task("Nhận task"), "inProgress", editor)).toEqual({ kind: "status", status: "Đang thực hiện" })
    expect(planTaskDrop(task("Nhận task"), "review", editor)).toEqual({ kind: "submit-review" })
    expect(planTaskDrop(task("Nhận task"), "completed", editor)?.kind).toBe("blocked")
    expect(planTaskDrop(task("Nhận task"), "waiting", editor)?.kind).toBe("blocked")
    // Someone else's task: every column is locked.
    expect(planTaskDrop(task("Nhận task", "other"), "inProgress", editor)?.kind).toBe("blocked")
  })
})

describe("planColumns", () => {
  it("answers for every column, null for the card's own", () => {
    const plans = planColumns(task("Nhận task"), ["assigned", "inProgress", "review"], admin)
    expect(plans.assigned).toBeNull()
    expect(plans.inProgress?.kind).toBe("status")
    expect(plans.review?.kind).toBe("submit-review")
  })
})
