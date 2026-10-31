import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook } from "@testing-library/react"

import type { UserResponse } from "@/lib/api"
import { useWelcome } from "./use-welcome"

function account(id: string, impersonator: UserResponse["impersonator"] = null) {
  return { id, impersonator } as UserResponse
}

describe("useWelcome", () => {
  beforeEach(() => localStorage.clear())

  it("waits for the account to load", () => {
    expect(renderHook(() => useWelcome(null)).result.current.pending).toBe(false)
  })

  it("is pending until finished, then stays finished in this browser", () => {
    const first = renderHook(() => useWelcome(account("a")))
    expect(first.result.current.pending).toBe(true)

    act(() => first.result.current.finish())

    expect(first.result.current.pending).toBe(false)
    expect(renderHook(() => useWelcome(account("a"))).result.current.pending).toBe(false)
  })

  it("is per account: a second account on the same browser still gets it", () => {
    const first = renderHook(() => useWelcome(account("a")))
    act(() => first.result.current.finish())

    expect(renderHook(() => useWelcome(account("b"))).result.current.pending).toBe(true)
  })

  it("still closes when the browser won't store that it was seen", () => {
    const hook = renderHook(() => useWelcome(account("a")))
    const store = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError")
    })

    act(() => hook.result.current.finish())
    store.mockRestore()

    expect(hook.result.current.pending).toBe(false)
  })

  it("doesn't show to someone impersonating the account, and leaves it for the account's owner", () => {
    const admin = { id: "admin", username: "admin", displayName: null }

    expect(renderHook(() => useWelcome(account("a", admin))).result.current.pending).toBe(false)
    expect(renderHook(() => useWelcome(account("a"))).result.current.pending).toBe(true)
  })
})
