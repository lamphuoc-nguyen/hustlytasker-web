import { describe, expect, it } from "vitest"

import {
  deadlinePromptAfterMove,
  guidedActionsFor,
  needsNewDeadline,
  showsPendingPayNote,
  type GuidedTaskInput,
} from "@/components/dashboard/task-view/task-flow-rules"

const EDITOR = { userId: "u-editor", isAdmin: false }
const OTHER_EDITOR = { userId: "u-other", isAdmin: false }
const ADMIN = { userId: "u-admin", isAdmin: true }

function task(status: string, overrides: Partial<GuidedTaskInput> = {}): GuidedTaskInput {
  return { status, kind: "MEDIA", assigneeId: "u-editor", isArchived: false, ...overrides }
}

describe("guidedActionsFor", () => {
  it("offers Start to the assignee only, from Assigned", () => {
    expect(guidedActionsFor(task("Nhận task"), EDITOR)).toEqual({ start: true, submit: false })
    expect(guidedActionsFor(task("Đã nhận task"), EDITOR).start).toBe(true)
    expect(guidedActionsFor(task("Nhận task"), ADMIN).start).toBe(false)
    expect(guidedActionsFor(task("Nhận task"), OTHER_EDITOR).start).toBe(false)
    expect(guidedActionsFor(task("Đang thực hiện"), EDITOR).start).toBe(false)
  })

  it("offers Submit for review from In progress, Revision and Internal feedback fixed", () => {
    for (const status of ["Đang thực hiện", "Revision", "Đã sửa feedback (nội bộ)"]) {
      expect(guidedActionsFor(task(status), EDITOR).submit).toBe(true)
      expect(guidedActionsFor(task(status), ADMIN).submit).toBe(true)
      expect(guidedActionsFor(task(status), OTHER_EDITOR).submit).toBe(false)
    }
  })

  it("never offers Submit from Assigned (Start first), Overdue, review or closed statuses", () => {
    for (const status of [
      "Nhận task",
      "Quá hạn",
      "Đang đợi giao",
      "Đã nộp video (nội bộ)",
      "Đang sửa feedback (nội bộ)",
      "Đã gửi video (khách)",
      "Đã nhận feedback (khách)",
      "Đã sửa feedback (khách)",
      "Hoàn tất",
      "Đã huỷ",
    ]) {
      expect(guidedActionsFor(task(status), EDITOR).submit).toBe(false)
      expect(guidedActionsFor(task(status), ADMIN).submit).toBe(false)
    }
  })

  it("hides them on a task without an editor, an archived task, a document's Submit, or no task", () => {
    expect(guidedActionsFor(task("Đang thực hiện", { assigneeId: null }), ADMIN).submit).toBe(false)
    expect(guidedActionsFor(task("Nhận task", { isArchived: true }), EDITOR).start).toBe(false)
    expect(guidedActionsFor(task("Đang thực hiện", { kind: "DOCUMENT" }), EDITOR).submit).toBe(false)
    expect(guidedActionsFor(task("Nhận task", { kind: "DOCUMENT" }), EDITOR).start).toBe(true)
    expect(guidedActionsFor(null, ADMIN)).toEqual({ start: false, submit: false })
    expect(guidedActionsFor(task("Nhận task"), { userId: null, isAdmin: false }).start).toBe(false)
  })

  it("waits for the new upload while the client's request for changes is open", () => {
    expect(guidedActionsFor(task("Revision", { clientReview: "CHANGES" }), EDITOR).submit).toBe(false)
    expect(guidedActionsFor(task("Revision", { clientReview: "AWAITING" }), EDITOR).submit).toBe(true)
  })
})

describe("needsNewDeadline (AC26)", () => {
  it("asks only when the deadline has passed and the task lands in production", () => {
    expect(needsNewDeadline(true, "Đang thực hiện")).toBe(true)
    expect(needsNewDeadline(true, "Nhận task")).toBe(true)
    expect(needsNewDeadline(true, "Đang đợi giao")).toBe(true)
    expect(needsNewDeadline(false, "Đang thực hiện")).toBe(false)
    expect(needsNewDeadline(undefined, "Đang thực hiện")).toBe(false)
    expect(needsNewDeadline(true, "Revision")).toBe(false)
    expect(needsNewDeadline(true, "Hoàn tất")).toBe(false)
    expect(needsNewDeadline(true, "Quá hạn")).toBe(false)
  })
})

describe("deadlinePromptAfterMove (AC26 from the board and the list)", () => {
  const moved = {
    id: "t1",
    title: "Teaser",
    deadline: "2026-10-01T18:00:00",
    version: 8,
    status: "Đang thực hiện",
    deadlinePassed: true,
  }

  it("asks a manager for a new deadline with the task as the move left it", () => {
    expect(deadlinePromptAfterMove(moved, true)).toEqual({
      id: "t1",
      title: "Teaser",
      deadline: "2026-10-01T18:00:00",
      version: 8,
    })
  })

  it("carries how the deadline was set (V103), so the prompt reads it in the manager's zone", () => {
    const v103 = {
      ...moved,
      deadline: "2026-10-01T11:00:00Z",
      deadlineAllDay: false,
      deadlineTimeZone: "Asia/Ho_Chi_Minh",
      deadlineDate: "2026-10-01",
    }
    expect(deadlinePromptAfterMove(v103, true)).toEqual({
      id: "t1",
      title: "Teaser",
      deadline: "2026-10-01T11:00:00Z",
      deadlineAllDay: false,
      deadlineTimeZone: "Asia/Ho_Chi_Minh",
      deadlineDate: "2026-10-01",
      version: 8,
    })
  })

  it("never asks an editor — the deadline is not theirs to change", () => {
    expect(deadlinePromptAfterMove(moved, false)).toBeNull()
  })

  it("stays quiet when the deadline is still ahead or the task left production", () => {
    expect(deadlinePromptAfterMove({ ...moved, deadlinePassed: false }, true)).toBeNull()
    expect(deadlinePromptAfterMove({ ...moved, deadlinePassed: undefined }, true)).toBeNull()
    expect(deadlinePromptAfterMove({ ...moved, status: "Đã nộp video (nội bộ)" }, true)).toBeNull()
    expect(deadlinePromptAfterMove({ ...moved, status: "Quá hạn" }, true)).toBeNull()
  })
})

describe("showsPendingPayNote", () => {
  const overdue = { status: "Quá hạn", assigneeId: "u-editor" }
  it("shows the note on an Overdue task to its editor and admins only", () => {
    expect(showsPendingPayNote(overdue, EDITOR)).toBe(true)
    expect(showsPendingPayNote(overdue, ADMIN)).toBe(true)
    expect(showsPendingPayNote(overdue, OTHER_EDITOR)).toBe(false)
    expect(showsPendingPayNote({ status: "Đang thực hiện", assigneeId: "u-editor" }, EDITOR)).toBe(false)
    expect(showsPendingPayNote(null, ADMIN)).toBe(false)
  })
})
