import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { getLeaderboard, getTeamAnalytics, getUserPerformance } from "./analytics"
import { getClientInvoices, getUnbilledTasks, previewInvoice } from "./finance"
import { getProductionAnalytics } from "./production-analytics"
import { getBonusConfig, updateBonusConfig } from "./profiles"
import { bulkSetTaskPeriod, getTasks, setTaskPayrollPeriod, updateTask } from "./tasks"
import { getMemberUnpaidPay, removeMember } from "./workspaces"
import * as workspacesClient from "./workspaces"

// Payroll periods outside lib/api/payroll.ts: the task, finance, report, bonus-tier and member calls (contract §1.8,
// §4, §8, §9, "Round B changes").

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()

beforeEach(() => {
  const body = JSON.stringify({ code: 200, message: "Success", data: {} })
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

function sent() {
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const [url, init] = fetchMock.mock.calls[0]
  const parsed = new URL(url)
  return {
    path: parsed.pathname,
    query: Object.fromEntries(parsed.searchParams.entries()),
    method: (init?.method ?? "GET").toUpperCase(),
    body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
  }
}

describe("task periods (contract §4)", () => {
  it("moves one task with only the period and the version", async () => {
    await setTaskPayrollPeriod("task-1", "pp-1", 4)
    expect(sent()).toEqual({
      path: "/api/v1/tasks/task-1",
      query: {},
      method: "PATCH",
      body: { payrollPeriodId: "pp-1", version: 4 },
    })
  })

  it("sends payrollPeriodId through the task update alongside other fields", async () => {
    await updateTask("task-1", { title: "Cut 2", payrollPeriodId: "pp-1", version: 4 })
    expect(sent().body).toEqual({ title: "Cut 2", payrollPeriodId: "pp-1", version: 4 })
  })

  it("moves many tasks through bulk/period", async () => {
    await bulkSetTaskPeriod("ws-1", { items: [{ taskId: "t-1", version: 3 }], payrollPeriodId: "pp-1" })
    expect(sent()).toEqual({
      path: "/api/v1/workspaces/ws-1/tasks/bulk/period",
      query: {},
      method: "POST",
      body: { items: [{ taskId: "t-1", version: 3 }], payrollPeriodId: "pp-1" },
    })
  })

  it("filters the task list by period, or by no period", async () => {
    await getTasks("ws-1", { periodId: "pp-1", page: 0 })
    expect(sent().query).toEqual({ periodId: "pp-1", page: "0" })

    fetchMock.mockClear()
    await getTasks("ws-1", { periodId: "none" })
    expect(sent().query).toEqual({ periodId: "none" })

    fetchMock.mockClear()
    await getTasks("ws-1")
    expect(sent().query).toEqual({})
  })
})

describe("finance by period (contract §9)", () => {
  it("lists unbilled tasks for a client, with the period filter only when given", async () => {
    await getUnbilledTasks("ws-1", 7)
    expect(sent()).toMatchObject({ path: "/api/v1/workspaces/ws-1/finance/unbilled-tasks", query: { clientId: "7" } })

    fetchMock.mockClear()
    await getUnbilledTasks("ws-1", 7, "none")
    expect(sent().query).toEqual({ clientId: "7", periodId: "none" })

    fetchMock.mockClear()
    await getUnbilledTasks("ws-1", 7, "pp-1")
    expect(sent().query).toEqual({ clientId: "7", periodId: "pp-1" })
  })

  it("lists invoices for a client and a period", async () => {
    await getClientInvoices("ws-1", 7, "all")
    expect(sent()).toMatchObject({
      path: "/api/v1/workspaces/ws-1/finance/invoices",
      query: { clientId: "7", periodId: "all" },
    })
  })

  it("sends the invoice's payroll period in the preview/create body", async () => {
    await previewInvoice("ws-1", {
      clientId: 7,
      taskIds: ["t-1"],
      billingProfileId: "bp-1",
      requestedDepositDeduction: 0,
      payrollPeriodId: "pp-1",
    })
    expect(sent().body).toMatchObject({ payrollPeriodId: "pp-1", taskIds: ["t-1"] })
  })
})

describe("reports by period (contract round B, §8)", () => {
  it("leaves periodId out for the server's default", async () => {
    await getLeaderboard("ws-1")
    expect(sent()).toMatchObject({ path: "/api/v1/workspaces/ws-1/leaderboard", query: {} })
  })

  it("sends a period id or all", async () => {
    await getLeaderboard("ws-1", "pp-1")
    expect(sent().query).toEqual({ periodId: "pp-1" })

    fetchMock.mockClear()
    await getTeamAnalytics("ws-1", "all")
    expect(sent()).toMatchObject({ path: "/api/v1/workspaces/ws-1/analytics", query: { periodId: "all" } })

    fetchMock.mockClear()
    await getUserPerformance("ws-1", "u-1", "pp-1")
    expect(sent()).toMatchObject({
      path: "/api/v1/workspaces/ws-1/analytics/users/u-1/performance",
      query: { periodId: "pp-1" },
    })

    fetchMock.mockClear()
    await getProductionAnalytics("ws-1", { from: "2026-10-01", periodId: "all" })
    expect(sent()).toMatchObject({
      path: "/api/v1/workspaces/ws-1/production-analytics",
      query: { from: "2026-10-01", periodId: "all" },
    })
  })
})

describe("bonus tiers (contract §1.8)", () => {
  it("reads and replaces the whole tier list", async () => {
    await getBonusConfig("p-1")
    expect(sent()).toMatchObject({ path: "/api/v1/profiles/p-1/bonus-config", method: "GET" })

    fetchMock.mockClear()
    const tiers = [
      { rank: 1, enabled: true, percent: 10 },
      { rank: 3, enabled: false, percent: 2.5 },
    ]
    await updateBonusConfig("p-1", { tiers })
    expect(sent()).toEqual({ path: "/api/v1/profiles/p-1/bonus-config", query: {}, method: "PATCH", body: { tiers } })
  })
})

describe("members and unpaid pay (contract §4.6)", () => {
  it("asks for the unpaid-pay pre-check before a removal", async () => {
    await getMemberUnpaidPay("ws-1", "u-1")
    expect(sent()).toEqual({
      path: "/api/v1/workspaces/ws-1/members/u-1/unpaid-pay",
      query: {},
      method: "GET",
      body: undefined,
    })
  })

  it("removes a member and hands back what they were still owed", async () => {
    const unpaidPay = { userId: "u-1", hasUnpaidPay: true, taskCount: 1, amountVnd: 100, periods: [] }
    const body = JSON.stringify({ code: 200, message: "Success", data: { userId: "u-1", removed: true, unpaidPay } })
    fetchMock.mockResolvedValueOnce({ status: 200, ok: true, statusText: "OK", text: async () => body } as unknown as Response)

    const { data } = await removeMember("ws-1", "u-1")
    expect(sent()).toMatchObject({ path: "/api/v1/workspaces/ws-1/members/u-1", method: "DELETE" })
    expect(data.unpaidPay.hasUnpaidPay).toBe(true)
  })

  it("has no Roll over client any more", () => {
    expect(Object.keys(workspacesClient)).not.toContain("rolloverWorkspace")
  })
})
