import { describe, expect, it } from "vitest"
import { ApiError } from "@/lib/api/client"
import { API_ERROR_MESSAGES, apiCodeMessage, apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { assigneeErrorMessage } from "@/lib/task-errors"

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

const LISTED_CODES = [
  1131, 1256, // assignee (lib/task-errors.ts)
  1127, 1128, 1129, 1130, 1136, 1158, 1287, // manual status moves
  1520,
  1530, 1531,
  ...range(1540, 1549), // 1549: nothing to review yet (QA S3B-003)
  1550, // start gate: content of a task its assignee hasn't started yet
  ...range(1560, 1566),
  ...range(1580, 1592),
  1211, 1593, 1594, // money: void of an invoice with payments, payment on a void invoice, payroll row already paid
  1595, // QA VQ-16: the picked task Manager isn't an active owner/admin
  1002, // QA VQ-35: signup with an email or username already taken
  1600, 1601, 1602, // QA R3 money: payment key reused, value/wage disagree, task not billable
  1252, // impersonation: an action that is the other user's to take (r3-final: sign out everywhere)
  // Payroll periods (round C, contract ka-api-contract.md §7)
  1596, ...range(1603, 1609),
  ...range(1611, 1614), // video review R0: member access and delegation
  1197, 1199, 1200, 1201, 1202, 1203, 1348, 1355, 1357, 1512,
  1102, 1103, 1109, 1117, 1125, 1126, 429,
  1107, 1214, 1364, 1365, 1395, 1413, 1414, // QA S2: a name already taken, a cap reached, an internal switch refused
  1003, 1006, 1007, 1008, 1009, 1010, 1194, // sign-in and e-mail links
  1363, 1366, 1412, // video review R1: a task created in a subfolder, a brand created in a brand folder
]

describe("apiErrorMessage", () => {
  it.each(LISTED_CODES)("has an English message for code %i", (code) => {
    const message = apiErrorMessage(new ApiError(409, "Thông báo tiếng Việt", code), "fallback")
    expect(message).not.toBe("fallback")
    expect(message).toBe(API_ERROR_MESSAGES[code])
    expect(message.trim().length).toBeGreaterThan(0)
  })

  it("never returns Vietnamese text for listed codes", () => {
    for (const code of LISTED_CODES) {
      // Vietnamese diacritics outside basic Latin — English copy has none.
      expect(API_ERROR_MESSAGES[code]).not.toMatch(/[À-ỹ]/)
    }
  })

  it("start gate: 1550 TASK_START_REQUIRED asks for Start", () => {
    expect(apiErrorMessage(new ApiError(403, "Bấm Bắt đầu để mở task", 1550), "x")).toBe("Press Start to open this task.")
  })

  it("returns the fallback for an unknown code, never the backend message", () => {
    expect(apiErrorMessage(new ApiError(400, "Lỗi không xác định", 9999), "Couldn't save.")).toBe("Couldn't save.")
  })

  it("returns the fallback for an error without a code", () => {
    expect(apiErrorMessage(new ApiError(500, "Lỗi máy chủ"), "Couldn't save.")).toBe("Couldn't save.")
  })

  it("returns the fallback for non-API errors", () => {
    expect(apiErrorMessage(new TypeError("Failed to fetch"), "Couldn't save.")).toBe("Couldn't save.")
    expect(apiErrorMessage(undefined, "Couldn't save.")).toBe("Couldn't save.")
  })

  it("matches the decided wording for 1540 and 1562", () => {
    expect(API_ERROR_MESSAGES[1540]).toBe(
      "Your agency locked status changes for editors. Use Start, Submit for review or Confirm fix done.",
    )
    expect(API_ERROR_MESSAGES[1562]).toBe("There's no finished video to send yet. Upload a version first.")
  })

  it("matches the decided wording for the money codes 1211, 1593 and 1594", () => {
    expect(apiErrorMessage(new ApiError(400, "Hoá đơn đã huỷ, không ghi nhận thanh toán vào hoá đơn này", 1593), "x")).toBe(
      "This invoice was voided, so it can't take a payment.",
    )
    expect(apiErrorMessage(new ApiError(400, "Lương kỳ này đã được ghi trả", 1594), "x")).toBe(
      "This payment is already recorded. Revert it first to record different amounts.",
    )
    expect(
      apiErrorMessage(new ApiError(400, "Hoá đơn đã có khoản thanh toán, không thể huỷ — xoá các khoản thu trước", 1211), "x"),
    ).toBe("This invoice has payments recorded against it. Delete those payments first, then void it.")
  })
})

describe("the codes minted in QA round 3 (VQ-35, VQ-03, VQ-05, VQ-06)", () => {
  it("explains a duplicate account (1002) in English", () => {
    expect(apiErrorMessage(new ApiError(400, "Tài khoản đã tồn tại trong hệ thống", 1002), "x")).toBe(
      "An account with this email or username already exists. Sign in or reset your password.",
    )
  })

  it("explains 1600, 1601 and 1602 in English", () => {
    expect(apiErrorMessage(new ApiError(409, "Idempotency-Key này đã được dùng cho một khoản thu khác", 1600), "x")).toBe(
      "This payment was already submitted with different details. Check the payments list, then try again.",
    )
    expect(apiErrorMessage(new ApiError(400, "value và wageVND là cùng một tiền công", 1601), "x")).toBe(
      "Value and wage are the same amount. Enter it once, or enter the same number in both.",
    )
    expect(apiErrorMessage(new ApiError(400, "Task đã huỷ hoặc đã lưu trữ, không thể lập hoá đơn", 1602), "x")).toBe(
      "One of these tasks was cancelled or archived, so it can't be billed. Reload the list.",
    )
  })
})

describe("impersonation (r3-final)", () => {
  it("explains 1252 in English — e.g. sign out everywhere while acting as another user", () => {
    expect(apiErrorMessage(new ApiError(403, "Không thể thực hiện thao tác này trong phiên đóng vai", 1252), "x")).toBe(
      "You can't do this while acting as another user. Switch back to your own account first.",
    )
  })
})

describe("the task Manager code (QA VQ-16)", () => {
  it("explains 1595 (TASK_MANAGER_INVALID) in English, on create and on the task", () => {
    const err = new ApiError(400, "Manager phải là OWNER hoặc ADMIN đang hoạt động của workspace này", 1595)
    const expected = "The chosen manager isn't an Owner or Supervisor of this folder any more. Pick another manager."
    expect(apiErrorMessage(err, "x")).toBe(expected)
    // The create paths read their errors through assigneeErrorMessage.
    expect(assigneeErrorMessage(err, "Failed to create task(s).")).toBe(expected)
  })
})

describe("apiCodeMessage", () => {
  it("maps a bare code (bulk result rows) and falls back otherwise", () => {
    expect(apiCodeMessage(1545, "x")).toBe(API_ERROR_MESSAGES[1545])
    expect(apiCodeMessage(null, "Couldn't move it.")).toBe("Couldn't move it.")
    expect(apiCodeMessage(4242, "Couldn't move it.")).toBe("Couldn't move it.")
  })
})

describe("apiErrorCode", () => {
  it("reads the code from an ApiError only", () => {
    expect(apiErrorCode(new ApiError(409, "x", 1562))).toBe(1562)
    expect(apiErrorCode(new Error("x"))).toBeUndefined()
  })
})

describe("assigneeErrorMessage (lib/task-errors.ts)", () => {
  it("keeps the assignee messages", () => {
    expect(assigneeErrorMessage(new ApiError(400, "x", 1131), "fallback")).toBe("That person isn't an active member of this agency.")
  })

  it("falls back instead of showing the Vietnamese message", () => {
    expect(assigneeErrorMessage(new ApiError(400, "Không thể giao", 4242), "Couldn't assign.")).toBe("Couldn't assign.")
  })
})

describe("the payroll period codes (round C)", () => {
  it("matches the contract's wording for the new codes 1596 and 1603-1609", () => {
    expect(apiErrorMessage(new ApiError(400, "Bậc thưởng không hợp lệ", 1596), "x")).toBe(
      "Bonus tiers aren't valid. Use ranks 1 to 10, each once, with a percent from 0 to 100.",
    )
    expect(apiErrorMessage(new ApiError(400, "Workspace đã có kỳ lương trùng tên này", 1606), "x")).toBe(
      "A payroll period with this name already exists. Pick another name.",
    )
    expect(apiErrorMessage(new ApiError(400, "Lương cơ bản khác số hệ thống tính", 1607), "x")).toBe(
      "The base differs from the computed one. Add a reason for the change.",
    )
    expect(apiErrorMessage(new ApiError(400, "Một số task không thuộc kỳ lương đã chọn", 1608), "x")).toBe(
      "Some of these tasks aren't in the payroll period chosen for this invoice. Reload the list for that period.",
    )
  })

  it("words the plan gates the payroll routes check (1270-1272)", () => {
    expect(apiErrorMessage(new ApiError(403, "Gói đang trong thời gian ân hạn", 1270), "x")).toMatch(/grace period/)
    expect(apiErrorMessage(new ApiError(403, "Gói đã bị khoá", 1271), "x")).toBe(
      "Your agency's plan is locked. Renew it to use this again.",
    )
    expect(apiErrorMessage(new ApiError(403, "Gói không có tính năng", 1272), "x")).toBe(
      "Your agency's plan doesn't include this feature.",
    )
  })

  it("round E: has no text for 1610 any more (a task on a client invoice changes period freely)", () => {
    expect(API_ERROR_MESSAGES[1610]).toBeUndefined()
    expect(apiErrorMessage(new ApiError(400, "Task đang nằm trên hoá đơn", 1610), "Couldn't move it.")).toBe("Couldn't move it.")
  })

  it("translates by code even when the server appends a detail (1605 ends with ': 3 task')", () => {
    expect(apiErrorMessage(new ApiError(400, "Kỳ lương còn task chưa hoàn tất: 3 task", 1605), "x")).toBe(
      "This period still has unfinished or unpaid tasks. Choose an open period to move them to.",
    )
  })
})
