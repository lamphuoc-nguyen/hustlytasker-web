import { beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError, updateTaskPricing, type TaskListItemResponse } from "@/lib/api"
import { saveTaskPricing } from "@/lib/task-pricing"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(), updateTaskPricing: vi.fn(),
}))

const first = { id: "a", title: "First", version: 3, clientPrice: 25, clientCurrency: "USD", editorAmount: 10, editorCurrency: "USD" } as TaskListItemResponse
const second = { ...first, id: "b", title: "Second", version: 8, clientPrice: 30, editorAmount: 15 }
const draft = { clientPrice: 50, clientCurrency: "EUR", editorAmount: 200000, editorCurrency: "VND" }
const reload = vi.fn(async () => {})

beforeEach(() => {
  vi.mocked(updateTaskPricing).mockReset().mockResolvedValue({ code: 200, message: "OK", data: {} as never })
  reload.mockClear()
})

describe("saveTaskPricing", () => {
  it.each(["clientCurrency", "clientPrice", "editorCurrency", "editorAmount"] as const)("sends only the changed %s field", async field => {
    await saveTaskPricing([first,second],draft,{ [field]:true },reload)
    expect(vi.mocked(updateTaskPricing).mock.calls).toEqual([
      ["a",{ [field]:draft[field],version:3 }],["b",{ [field]:draft[field],version:8 }],
    ])
  })
  it("applies both sides only when both are explicitly selected", async () => {
    expect(await saveTaskPricing([first, second], draft, { clientPrice: true, clientCurrency: true, editorAmount: true, editorCurrency: true }, reload)).toBeNull()
    expect(vi.mocked(updateTaskPricing).mock.calls).toEqual([
      ["a", { ...draft, version: 3 }], ["b", { ...draft, version: 8 }],
    ])
  })

  it("reports a version conflict without retrying or overwriting another person's edit", async () => {
    vi.mocked(updateTaskPricing).mockRejectedValueOnce(new ApiError(409, "conflict", 1128))
    const result = await saveTaskPricing([first, second], draft, { clientPrice: true, clientCurrency: true }, reload)
    expect(result).toContain("Saved pricing for 1 of 2 tasks")
    expect(result).toContain("First: Changed by someone else")
    expect(updateTaskPricing).toHaveBeenCalledTimes(2)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it("a manual retry uses refreshed versions, keeps concurrent editor changes, and skips already saved quotes", async () => {
    const saved = { ...first, clientPrice: 50, clientCurrency: "EUR", version: 4 }
    const refreshed = { ...second, editorAmount: 99, version: 12 }
    await saveTaskPricing([saved, refreshed], draft, { clientPrice: true, clientCurrency: true }, reload)
    expect(updateTaskPricing).toHaveBeenCalledTimes(1)
    expect(updateTaskPricing).toHaveBeenCalledWith("b", {
      clientPrice: 50, clientCurrency: "EUR", version: 12,
    })
  })

  it("does not claim success if all requests are refused", async () => {
    vi.mocked(updateTaskPricing).mockRejectedValue(new ApiError(403, "denied", 1126))
    expect(await saveTaskPricing([first, second], draft, { clientPrice: true, clientCurrency: true, editorAmount: true, editorCurrency: true }, reload)).toContain("Saved pricing for 0 of 2 tasks. 2 failed.")
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it("leaves everything unchanged if neither side is selected", async () => {
    expect(await saveTaskPricing([first, second], draft, {}, reload)).toBeNull()
    expect(updateTaskPricing).not.toHaveBeenCalled()
  })
})
