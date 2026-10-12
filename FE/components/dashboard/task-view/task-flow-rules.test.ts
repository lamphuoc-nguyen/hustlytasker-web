import { describe, expect, it } from "vitest"

import {
  deadlinePromptAfterMove,
  deadlineValue,
  formatDeadline,
  guidedActionsFor,
  isFutureVietnamDeadline,
  needsNewDeadline,
  showsPendingPayNote,
  splitDeadline,
  suggestedNewDeadline,
  vietnamNow,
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

describe("Vietnam time helpers", () => {
  // 2026-10-08 17:30 UTC = 2026-10-09 00:30 in Vietnam.
  const now = new Date("2026-10-08T17:30:00Z")

  it("reads now in Vietnam", () => {
    expect(vietnamNow(now)).toEqual({ date: "2026-10-09", time: "00:30" })
  })

  it("builds the stored deadline value", () => {
    expect(deadlineValue("2026-10-10", "18:00")).toBe("2026-10-10T18:00:00")
    expect(deadlineValue("2026-10-10", "")).toBe("2026-10-10T00:00:00")
  })

  it("tells a future deadline from a past one, 00:00 meaning the whole day", () => {
    expect(isFutureVietnamDeadline("2026-10-09", "09:00", now)).toBe(true)
    expect(isFutureVietnamDeadline("2026-10-09", "00:15", now)).toBe(false)
    expect(isFutureVietnamDeadline("2026-10-09", "00:00", now)).toBe(true)
    expect(isFutureVietnamDeadline("2026-10-08", "23:00", now)).toBe(false)
    expect(isFutureVietnamDeadline("", "10:00", now)).toBe(false)
  })

  it("splits and writes a stored deadline", () => {
    expect(splitDeadline("2026-10-10T18:00:00")).toEqual({ date: "2026-10-10", time: "18:00" })
    expect(splitDeadline(null)).toBeNull()
    expect(formatDeadline("2026-10-10T18:00:00")).toBe("10 Oct 2026, 18:00")
    expect(formatDeadline("2026-10-10T00:00:00")).toBe("10 Oct 2026")
    expect(formatDeadline(null)).toBe("No deadline")
  })

  it("suggests tomorrow at the old time of day", () => {
    expect(suggestedNewDeadline("2026-10-01T15:30:00", now)).toEqual({ date: "2026-10-10", time: "15:30" })
    expect(suggestedNewDeadline("2026-10-01T00:00:00", now)).toEqual({ date: "2026-10-10", time: "18:00" })
    expect(suggestedNewDeadline(null, new Date("2026-12-31T05:00:00Z"))).toEqual({ date: "2027-01-01", time: "18:00" })
  })
})
