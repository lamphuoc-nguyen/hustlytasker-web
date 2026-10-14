import { describe, expect, it } from "vitest"

import { ApiError } from "@/lib/api/client"
import { API_ERROR_MESSAGES } from "@/lib/api-error-messages"
import { payrollCodeMessage, payrollErrorMessage, type PayrollAction } from "@/lib/payroll-errors"

const err = (code: number) => new ApiError(400, "Thông báo tiếng Việt", code)

describe("payrollErrorMessage", () => {
  it("words 1197 per action: already locked, closed for good, already closed, locked task", () => {
    expect(payrollErrorMessage(err(1197), "lock", "x")).toBe("This period's bonuses were already calculated. Reload to see it.")
    expect(payrollErrorMessage(err(1197), "unlock", "x")).toBe("A closed period can't be reopened.")
    expect(payrollErrorMessage(err(1197), "close", "x")).toBe("This period is already closed.")
    expect(payrollErrorMessage(err(1197), "taskStatus", "x")).toBe(
      "This task's payroll period doesn't allow this change. If the period is locked, revert its bonuses first. If it's closed and didn't pay this task, move the task to an open period first.",
    )
  })

  it("round E: no client-invoice wording any more — 1610 is gone and Close's 1605 is only about unfinished tasks", () => {
    expect(payrollErrorMessage(err(1610), "taskPeriod", "Couldn't change the period.")).toBe("Couldn't change the period.")
    expect(payrollErrorMessage(err(1605), "close", "x")).toBe(API_ERROR_MESSAGES[1605])
    expect(API_ERROR_MESSAGES[1605]).not.toMatch(/invoice/i)
    expect(payrollErrorMessage(err(1199), "lock", "x")).toBe(
      "Nothing to lock yet: no completed task with an editor and no adjustment in this period.",
    )
  })

  it("words a task's money edit (pricing, value): a locked or closed period (1197), an editor already paid (1348)", () => {
    expect(payrollErrorMessage(err(1197), "taskMoney", "x")).toBe(
      "This task's payroll period is locked or closed, so its pay can't change.",
    )
    expect(payrollErrorMessage(err(1348), "taskMoney", "x")).toBe(API_ERROR_MESSAGES[1348])
    expect(payrollErrorMessage(err(4242), "taskMoney", "Couldn't save the prices.")).toBe("Couldn't save the prices.")
  })

  it("words 1594 for an adjustment apart from a payment", () => {
    expect(payrollErrorMessage(err(1594), "adjustment", "x")).toBe(
      "This change was already made up for. Remove that adjustment first.",
    )
    expect(payrollErrorMessage(err(1594), "recordPayment", "x")).toBe(API_ERROR_MESSAGES[1594])
  })

  it("words 1200 for a payment apart from an adjustment", () => {
    expect(payrollErrorMessage(err(1200), "recordPayment", "x")).toBe(
      "The computed base is negative. Record a base of 0 or more, with a reason.",
    )
    expect(payrollErrorMessage(err(1200), "adjustment", "x")).toBe("The amount can't be 0.")
  })

  it("falls back to the shared table, then to the caller's text — never the server's", () => {
    expect(payrollErrorMessage(err(1606), "renamePeriod", "x")).toBe(API_ERROR_MESSAGES[1606])
    expect(payrollErrorMessage(err(4242), "lock", "Couldn't calculate bonuses.")).toBe("Couldn't calculate bonuses.")
    expect(payrollErrorMessage(new TypeError("Failed to fetch"), "close", "Couldn't close.")).toBe("Couldn't close.")
  })

  it("has no Vietnamese in any action's wording", () => {
    const actions: PayrollAction[] = ["lock", "unlock", "close", "recordPayment", "adjustment", "deleteAdjustment"]
    for (const action of actions) {
      for (const code of [404, 1197, 1199, 1200, 1202, 1348, 1355, 1357, 1594, 1603, 1604, 1605]) {
        expect(payrollErrorMessage(err(code), action, "fallback")).not.toMatch(/[À-ỹ]/)
      }
    }
  })
})

describe("payrollCodeMessage (bulk result rows)", () => {
  it("words a row code for the task-period move", () => {
    expect(payrollCodeMessage(1604, "taskPeriod", "x")).toBe(
      "A task can only move into an open payroll period, and never out of a locked one or out of a closed one that paid it.",
    )
    // Round E: 1610 is no longer returned; an unknown row code falls back to the caller's text.
    expect(payrollCodeMessage(1610, "taskPeriod", "Couldn't move it.")).toBe("Couldn't move it.")
    expect(payrollCodeMessage(1128, "taskPeriod", "x")).toBe(API_ERROR_MESSAGES[1128])
    expect(payrollCodeMessage(null, "taskPeriod", "Couldn't move it.")).toBe("Couldn't move it.")
  })
})
