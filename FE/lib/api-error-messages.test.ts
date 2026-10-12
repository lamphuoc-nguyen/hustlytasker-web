import { describe, expect, it } from "vitest"
import { ApiError } from "@/lib/api/client"
import { API_ERROR_MESSAGES, apiCodeMessage, apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { assigneeErrorMessage } from "@/lib/task-errors"

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

const LISTED_CODES = [
  1131, 1132, 1256, // assignee (lib/task-errors.ts)
  1127, 1128, 1129, 1130, 1136, 1158, 1287, // manual status moves
  1520,
  1530, 1531,
  ...range(1540, 1548),
  ...range(1560, 1566),
  ...range(1580, 1592),
  1211, 1593, 1594, // money: void of an invoice with payments, payment on a void invoice, payroll row already paid
  1595, // QA VQ-16: the picked task Manager isn't an active owner/admin
  1002, // QA VQ-35: signup with an email or username already taken
  1600, 1601, 1602, // QA R3 money: payment key reused, value/wage disagree, task not billable
  1252, // impersonation: an action that is the other user's to take (r3-final: sign out everywhere)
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
    const expected = "The chosen manager isn't an owner or admin of this workspace any more. Pick another manager."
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
    expect(assigneeErrorMessage(new ApiError(400, "x", 1132), "fallback")).toBe(
      "That person can't take new tasks while they're on rank D.",
    )
  })

  it("falls back instead of showing the Vietnamese message", () => {
    expect(assigneeErrorMessage(new ApiError(400, "Không thể giao", 4242), "Couldn't assign.")).toBe("Couldn't assign.")
  })
})
