import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "./client"
import { getMyPayItems } from "./my-pay"

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()

function respond(status: number, body: unknown) {
  const text = JSON.stringify(body)
  fetchMock.mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    statusText: status === 200 ? "OK" : "Error",
    text: async () => text,
  } as unknown as Response)
}

beforeEach(() => {
  fetchMock.mockReset()
  respond(200, {
    code: 200,
    message: "Success",
    data: { workspaceId: "ws-1", payrollPeriodId: null, periodName: null, periodStatus: null, source: "LIVE", paid: false, payoutCurrency: "VND", items: [] },
  })
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function sentPath(): string {
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const url = new URL(fetchMock.mock.calls[0][0])
  return url.pathname + url.search
}

describe("getMyPayItems (plan §8.3)", () => {
  it("reads the caller's own lines of the newest open period, with no user in the URL", async () => {
    await getMyPayItems("ws-1")
    expect(sentPath()).toBe("/api/v1/workspaces/ws-1/payroll/me/items")
    expect((fetchMock.mock.calls[0][1]?.method ?? "GET").toUpperCase()).toBe("GET")
  })

  it("names the period asked for, encoded", async () => {
    await getMyPayItems("ws 1", "pp/sep")
    expect(sentPath()).toBe("/api/v1/workspaces/ws%201/payroll/me/items?periodId=pp%2Fsep")
  })

  it("keeps only the contract's fields — no price, revenue, profit or rate reaches the screen", async () => {
    respond(200, {
      code: 200,
      message: "Success",
      data: {
        workspaceId: "ws-1",
        payrollPeriodId: "pp-oct",
        periodName: "October 2026",
        periodStatus: "OPEN",
        source: "LIVE",
        paid: false,
        payoutCurrency: "VND",
        totalRevenueVnd: 99000000,
        items: [
          {
            kind: "TASK",
            taskId: "t-1",
            title: "Teaser 15s",
            status: "Hoàn tất",
            bucket: "APPROVED",
            brandName: "Brand A",
            projectName: "September campaign",
            valueVnd: 1500000,
            reason: null,
            deadline: "2026-10-24T11:00:00",
            jobPriceUSD: 120,
            clientPrice: 5000000,
            profitVND: 3500000,
            exchangeRate: 25400,
            assigneeId: "u-other",
          },
          { kind: "TASK", taskId: "t-2", title: "Unknown bucket", bucket: "SOMETHING_ELSE", valueVnd: 1 },
        ],
      },
    })
    const { data } = await getMyPayItems("ws-1")
    expect(data).toEqual({
      workspaceId: "ws-1",
      payrollPeriodId: "pp-oct",
      periodName: "October 2026",
      periodStatus: "OPEN",
      source: "LIVE",
      paid: false,
      payoutCurrency: "VND",
      items: [
        {
          kind: "TASK",
          taskId: "t-1",
          title: "Teaser 15s",
          status: "Hoàn tất",
          bucket: "APPROVED",
          brandName: "Brand A",
          projectName: "September campaign",
          valueVnd: 1500000,
          reason: null,
          deadline: "2026-10-24T11:00:00",
        },
      ],
    })
  })

  it("keeps an adjustment's sign and reason", async () => {
    respond(200, {
      code: 200,
      message: "Success",
      data: {
        workspaceId: "ws-1",
        payrollPeriodId: "pp-sep",
        periodName: "September 2026",
        periodStatus: "LOCKED",
        source: "SNAPSHOT",
        paid: true,
        payoutCurrency: "USD",
        items: [
          { kind: "ADJUSTMENT", taskId: null, title: "", status: null, bucket: "APPROVED", brandName: null, projectName: null, valueVnd: -150000, reason: "Value lowered after close", deadline: null },
        ],
      },
    })
    const { data } = await getMyPayItems("ws-1", "pp-sep")
    expect(data.source).toBe("SNAPSHOT")
    expect(data.paid).toBe(true)
    expect(data.items).toEqual([
      expect.objectContaining({ kind: "ADJUSTMENT", taskId: null, valueVnd: -150000, reason: "Value lowered after close" }),
    ])
  })

  it("throws the server's refusal as an ApiError", async () => {
    respond(403, { code: 1103, message: "denied", data: null })
    await expect(getMyPayItems("ws-1")).rejects.toBeInstanceOf(ApiError)
  })
})
