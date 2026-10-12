import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { recordPayment } from "./finance"

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()

beforeEach(() => {
  const body = JSON.stringify({ code: 200, message: "OK", data: { id: "pay-1" } })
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

const sentHeaders = () => new Headers(fetchMock.mock.calls[0][1]?.headers)

describe("recordPayment (QA VQ-03)", () => {
  it("sends the operation key as the Idempotency-Key header, with the payment in the body", async () => {
    await recordPayment("ws-1", { clientId: 7, amount: 100 }, "6f1c2b9e-5d4a-4c3b-9a8f-1e2d3c4b5a69")

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/api\/v1\/workspaces\/ws-1\/finance\/payments$/)
    expect(init?.method).toBe("POST")
    expect(JSON.parse(String(init?.body))).toEqual({ clientId: 7, amount: 100 })
    expect(sentHeaders().get("Idempotency-Key")).toBe("6f1c2b9e-5d4a-4c3b-9a8f-1e2d3c4b5a69")
    expect(sentHeaders().get("Content-Type")).toBe("application/json")
  })

  it("sends no Idempotency-Key without a key", async () => {
    await recordPayment("ws-1", { clientId: 7, amount: 100 })

    expect(sentHeaders().has("Idempotency-Key")).toBe(false)
  })
})
