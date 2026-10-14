import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import * as payrollClient from "./payroll"
import {
  closePayrollPeriod,
  createPayrollAdjustment,
  createPayrollPeriod,
  deletePayrollAdjustment,
  deletePayrollPeriod,
  getMyPayrollHistory,
  getMyPendingPay,
  getPayrollDiscrepancies,
  getPayrollPeriodDetail,
  listPayrollPeriods,
  lockPayrollPeriod,
  recordPayrollPayment,
  renamePayrollPeriod,
  revertPayrollPayment,
  setPayoutCurrency,
  unlockPayrollPeriod,
} from "./payroll"

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()

beforeEach(() => {
  const body = JSON.stringify({ code: 200, message: "Success", data: { id: "x" } })
  fetchMock.mockReset().mockResolvedValue({
    status: 200,
    ok: true,
    statusText: "OK",
    text: async () => body,
  } as unknown as Response)
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** The path (no host) and the request of the one call made. */
function sent() {
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const [url, init] = fetchMock.mock.calls[0]
  return {
    path: new URL(url).pathname + new URL(url).search,
    method: (init?.method ?? "GET").toUpperCase(),
    body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
  }
}

const WS = "/api/v1/workspaces/ws-1/payroll"

describe("payroll period routes (contract §1)", () => {
  it("lists the periods", async () => {
    await listPayrollPeriods("ws-1")
    expect(sent()).toEqual({ path: `${WS}/periods`, method: "GET", body: undefined })
  })

  it("creates a period with a name, or with an empty body for the suggested one", async () => {
    await createPayrollPeriod("ws-1", { name: "November 2026" })
    expect(sent()).toEqual({ path: `${WS}/periods`, method: "POST", body: { name: "November 2026" } })

    fetchMock.mockClear()
    await createPayrollPeriod("ws-1")
    expect(sent()).toEqual({ path: `${WS}/periods`, method: "POST", body: {} })
  })

  it("renames and deletes a period by id", async () => {
    await renamePayrollPeriod("ws-1", "pp-1", { name: "Oct 2026 (Ronda)" })
    expect(sent()).toEqual({ path: `${WS}/periods/pp-1`, method: "PATCH", body: { name: "Oct 2026 (Ronda)" } })

    fetchMock.mockClear()
    await deletePayrollPeriod("ws-1", "pp-1")
    expect(sent()).toEqual({ path: `${WS}/periods/pp-1`, method: "DELETE", body: undefined })
  })

  it("locks (Calculate bonuses) and unlocks (Revert bonuses) through …/bonus", async () => {
    await lockPayrollPeriod("ws-1", "pp-1")
    expect(sent()).toEqual({ path: `${WS}/periods/pp-1/bonus`, method: "POST", body: undefined })

    fetchMock.mockClear()
    await unlockPayrollPeriod("ws-1", "pp-1")
    expect(sent()).toEqual({ path: `${WS}/periods/pp-1/bonus`, method: "DELETE", body: undefined })
  })

  it("closes with the reviewed flag and the open period for unfinished work", async () => {
    await closePayrollPeriod("ws-1", "pp-1", { reviewed: true, moveUnfinishedTo: "pp-2" })
    expect(sent()).toEqual({
      path: `${WS}/periods/pp-1/close`,
      method: "POST",
      body: { reviewed: true, moveUnfinishedTo: "pp-2" },
    })
  })

  it("escapes ids in the path", async () => {
    await getPayrollPeriodDetail("ws 1", "pp/1")
    expect(sent().path).toBe("/api/v1/workspaces/ws%201/payroll/periods/pp%2F1")
  })
})

describe("Salary page routes (contract §2)", () => {
  it("reads the period detail and its changes after lock", async () => {
    await getPayrollPeriodDetail("ws-1", "pp-1")
    expect(sent()).toEqual({ path: `${WS}/periods/pp-1`, method: "GET", body: undefined })

    fetchMock.mockClear()
    await getPayrollDiscrepancies("ws-1", "pp-1")
    expect(sent()).toEqual({ path: `${WS}/periods/pp-1/discrepancies`, method: "GET", body: undefined })
  })

  it("records a payment with only the user, or with a base override and its reason", async () => {
    await recordPayrollPayment("ws-1", "pp-1", { userId: "u-1" })
    expect(sent()).toEqual({ path: `${WS}/periods/pp-1/payments`, method: "POST", body: { userId: "u-1" } })

    fetchMock.mockClear()
    await recordPayrollPayment("ws-1", "pp-1", { userId: "u-1", baseOverride: 900000, overrideReason: "one cut redone" })
    expect(sent().body).toEqual({ userId: "u-1", baseOverride: 900000, overrideReason: "one cut redone" })
  })

  it("reverts a payment with a DELETE that carries the reason", async () => {
    await revertPayrollPayment("ws-1", "pp-1", "u-1", { reason: "paid to the wrong account" })
    expect(sent()).toEqual({
      path: `${WS}/periods/pp-1/payments/u-1`,
      method: "DELETE",
      body: { reason: "paid to the wrong account" },
    })
    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers)
    expect(headers.get("Content-Type")).toBe("application/json")
  })

  it("adds and removes adjustments", async () => {
    await createPayrollAdjustment("ws-1", "pp-2", {
      userId: "u-1",
      amountVnd: -150000,
      reason: "value lowered after close",
      sourceItemId: "item-9",
    })
    expect(sent()).toEqual({
      path: `${WS}/periods/pp-2/adjustments`,
      method: "POST",
      body: { userId: "u-1", amountVnd: -150000, reason: "value lowered after close", sourceItemId: "item-9" },
    })

    fetchMock.mockClear()
    await deletePayrollAdjustment("ws-1", "pp-2", "item-1")
    expect(sent()).toEqual({ path: `${WS}/periods/pp-2/adjustments/item-1`, method: "DELETE", body: undefined })
  })

  it("sets a member's payout currency", async () => {
    await setPayoutCurrency("ws-1", "u-1", "USD")
    expect(sent()).toEqual({ path: `${WS}/members/u-1/payout-currency`, method: "PUT", body: { currency: "USD" } })
  })
})

describe("my pay (contract §2.6)", () => {
  it("reads the default period without a parameter, or the period asked for", async () => {
    await getMyPendingPay("ws-1")
    expect(sent().path).toBe(`${WS}/me/pending`)

    fetchMock.mockClear()
    await getMyPendingPay("ws-1", "pp-1")
    expect(sent().path).toBe(`${WS}/me/pending?periodId=pp-1`)
  })

  it("reads the caller's payment history", async () => {
    await getMyPayrollHistory()
    expect(sent()).toEqual({ path: "/api/v1/users/me/payroll", method: "GET", body: undefined })
  })
})

describe("removed routes", () => {
  it("has no client for the old cycle routes or Roll over", () => {
    const names = Object.keys(payrollClient)
    for (const removed of [
      "getPayrollData",
      "getPayrollLockStatus",
      "calculateMonthlyBonus",
      "revertMonthlyBonus",
      "confirmPayrollPayment",
      "rolloverWorkspace",
    ]) {
      expect(names).not.toContain(removed)
    }
  })

  it("names the error codes the screens branch on", () => {
    expect(payrollClient.PAYROLL_PERIOD_NAME_TAKEN).toBe(1606)
    expect(payrollClient.PAYROLL_BASE_OVERRIDE_NEEDS_REASON).toBe(1607)
    expect(payrollClient.PAYROLL_PERIOD_HAS_UNFINISHED_TASKS).toBe(1605)
    expect(payrollClient.PAYROLL_PERIOD_NONE).toBe("none")
    expect(payrollClient.PAYROLL_PERIOD_ALL).toBe("all")
  })
})
