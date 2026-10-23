import { describe, expect, it } from "vitest"

import { TASK_STATUSES } from "@/lib/api"
import {
  CREATE_COLUMN_TO_STATUS,
  DROP_COLUMN_TO_STATUS,
  LEGACY_READ_STATUS_TO_COLUMN,
  READ_STATUS_TO_COLUMN,
  taskColumnOf,
} from "@/lib/task-status"

describe("taskColumnOf", () => {
  it.each([
    ["Đang đợi giao", "todo"],
    ["Nhận task", "todo"],
    ["Đang thực hiện", "inProgress"],
    ["Quá hạn", "inProgress"],
    ["Revision", "revisions"],
    ["Đang sửa feedback (nội bộ)", "revisions"],
    ["Đã nhận feedback (khách)", "revisions"],
    ["Đã nộp video (nội bộ)", "supervisor"],
    ["Đã sửa feedback (nội bộ)", "supervisor"],
    ["Đã gửi video (khách)", "client"],
    ["Đã sửa feedback (khách)", "client"],
    ["Hoàn tất", "approved"],
  ])("%s → %s (unchanged)", (status, column) => {
    expect(taskColumnOf(status)).toBe(column)
  })

  it("puts the legacy 'Đã nhận task' (old Assigned) in To Do, so List and Board show it (CO-02)", () => {
    expect(taskColumnOf("Đã nhận task")).toBe("todo")
    expect(taskColumnOf("Đã nhận task")).toBe(taskColumnOf("Nhận task"))
  })

  it("gives Cancelled (both spellings) and unknown statuses no bucket", () => {
    expect(taskColumnOf("Đã huỷ")).toBeNull()
    expect(taskColumnOf("Đã hủy")).toBeNull()
    expect(taskColumnOf("HIDDEN")).toBeNull()
    expect(taskColumnOf("")).toBeNull()
    // Own keys only — nothing inherited from Object.prototype counts as a status.
    expect(taskColumnOf("constructor")).toBeNull()
    expect(taskColumnOf("toString")).toBeNull()
    expect(taskColumnOf("__proto__")).toBeNull()
  })
})

describe("the legacy entry is read-only", () => {
  it("is not a status the app knows or writes", () => {
    expect(Object.keys(LEGACY_READ_STATUS_TO_COLUMN)).toEqual(["Đã nhận task"])
    expect((TASK_STATUSES as readonly string[]).includes("Đã nhận task")).toBe(false)
    expect(Object.keys(READ_STATUS_TO_COLUMN)).not.toContain("Đã nhận task")
  })

  it("is never the target of a drop or a column's create", () => {
    expect(Object.values(DROP_COLUMN_TO_STATUS)).not.toContain("Đã nhận task")
    expect(Object.values(CREATE_COLUMN_TO_STATUS)).not.toContain("Đã nhận task")
    expect(DROP_COLUMN_TO_STATUS).toEqual({
      todo: "Nhận task",
      inProgress: "Đang thực hiện",
      revisions: "Revision",
      approved: "Hoàn tất",
    })
  })
})
