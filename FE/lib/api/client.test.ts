import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ACCESS_DENIED_EVENT, ApiError, SESSION_EXPIRED_EVENT, TASK_START_REQUIRED_EVENT, apiFetch } from "./client"

/**
 * QA VQ-08 / VQ-09: since round 3 the server refuses an access token whose sign-in was logged out, and refuses to
 * refresh a sign-in past its 30-day cap (401, code 1005, nothing revoked). These pin what the web client does then:
 * one refresh attempt, no retry loop, and one "session expired" signal per refused request — the dashboard shell turns
 * that signal into the login page.
 */

function reply(status: number, body?: unknown): Response {
  const text = body === undefined ? "" : JSON.stringify(body)
  return {
    status,
    ok: status >= 200 && status < 300,
    statusText: `HTTP ${status}`,
    text: async () => text,
    json: async () => JSON.parse(text),
  } as unknown as Response
}

const EXPIRED = { code: 1005, message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" }
const OK = { code: 200, message: "OK", data: { id: "u-1" } }

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
let expiredEvents = 0
const countExpired = () => {
  expiredEvents += 1
}

/** The paths fetched so far, in order, without the API origin. */
const paths = () => fetchMock.mock.calls.map(([url]) => String(url).replace(/^https?:\/\/[^/]+/, ""))
const refreshCalls = () => paths().filter((p) => p === "/api/auth/refresh").length

/** Answers by path: `routes[path]` is a list of replies used in order (the last one repeats). */
function serve(routes: Record<string, Array<Response | Promise<Response>>>) {
  const used: Record<string, number> = {}
  fetchMock.mockImplementation(async (url) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, "")
    const list = routes[path]
    if (!list) throw new Error(`unexpected fetch ${path}`)
    const i = Math.min(used[path] ?? 0, list.length - 1)
    used[path] = (used[path] ?? 0) + 1
    return list[i]
  })
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  localStorage.clear()
  expiredEvents = 0
  window.addEventListener(SESSION_EXPIRED_EVENT, countExpired)
})

afterEach(() => {
  window.removeEventListener(SESSION_EXPIRED_EVENT, countExpired)
  vi.unstubAllGlobals()
})

describe("apiFetch after the session is gone (QA VQ-08 / VQ-09)", () => {
  it("a refused refresh (logged out, or past the 30-day cap) ends the session: no retry, no second refresh", async () => {
    serve({ "/api/v1/users/me": [reply(401, EXPIRED)], "/api/auth/refresh": [reply(401, EXPIRED)] })

    const result = apiFetch("/api/v1/users/me")
    await expect(result).rejects.toBeInstanceOf(ApiError)
    await expect(result).rejects.toMatchObject({ status: 401, code: 1005 })

    expect(paths()).toEqual(["/api/v1/users/me", "/api/auth/refresh"])
    expect(expiredEvents).toBe(1)
  })

  it("never loops: each later 401 tries the refresh once and stops", async () => {
    serve({ "/api/v1/notifications": [reply(401, EXPIRED)], "/api/auth/refresh": [reply(401, EXPIRED)] })

    for (let i = 0; i < 3; i += 1) {
      await expect(apiFetch("/api/v1/notifications")).rejects.toMatchObject({ status: 401 })
    }

    expect(fetchMock).toHaveBeenCalledTimes(6)
    expect(refreshCalls()).toBe(3)
    expect(expiredEvents).toBe(3)
  })

  it("requests sent before a refused refresh end the session without queueing their own refresh", async () => {
    // A dashboard losing its session has many requests in flight; refreshing them one by one behind the lock kept the
    // page on "Loading…" for minutes. Only the first refresh is tried; the others end the session at once.
    let refuse: (r: Response) => void = () => {}
    const refusal = new Promise<Response>((resolve) => {
      refuse = resolve
    })
    serve({ "/api/v1/tasks": [reply(401, EXPIRED)], "/api/auth/refresh": [refusal] })

    const first = apiFetch("/api/v1/tasks")
    await vi.waitFor(() => expect(refreshCalls()).toBe(1))
    refuse(reply(401, EXPIRED))
    await expect(first).rejects.toMatchObject({ status: 401 })
    // Sent before the refusal landed (same clock reading as the first request).
    const late = vi.spyOn(Date, "now").mockReturnValue(Date.now() - 1000)
    await expect(apiFetch("/api/v1/tasks")).rejects.toMatchObject({ status: 401 })
    late.mockRestore()

    expect(refreshCalls()).toBe(1)
    expect(expiredEvents).toBe(2)
  })

  it("requests refused together share one refresh", async () => {
    let answerRefresh!: (response: Response) => void
    const refresh = new Promise<Response>((resolve) => {
      answerRefresh = resolve
    })
    serve({
      "/api/v1/a": [reply(401, EXPIRED)],
      "/api/v1/b": [reply(401, EXPIRED)],
      "/api/v1/c": [reply(401, EXPIRED)],
      "/api/auth/refresh": [refresh],
    })

    const all = Promise.allSettled([apiFetch("/api/v1/a"), apiFetch("/api/v1/b"), apiFetch("/api/v1/c")])
    await vi.waitFor(() => expect(refreshCalls()).toBe(1))
    answerRefresh(reply(401, EXPIRED))
    const results = await all

    expect(results.every((r) => r.status === "rejected")).toBe(true)
    expect(refreshCalls()).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it("a 401 that survives a fresh refresh (the sign-in was ended meanwhile) ends the session without refreshing again", async () => {
    serve({ "/api/v1/tasks": [reply(401, EXPIRED)], "/api/auth/refresh": [reply(200, { code: 200, message: "OK" })] })

    await expect(apiFetch("/api/v1/tasks")).rejects.toMatchObject({ status: 401 })

    expect(paths()).toEqual(["/api/v1/tasks", "/api/auth/refresh", "/api/v1/tasks"])
    expect(expiredEvents).toBe(1)
  })

  it("does not refresh for the auth routes themselves (logout, sign out everywhere)", async () => {
    serve({ "/api/auth/logout-all-devices": [reply(401, EXPIRED)] })

    await expect(apiFetch("/api/auth/logout-all-devices", { method: "POST" })).rejects.toMatchObject({ status: 401 })

    expect(paths()).toEqual(["/api/auth/logout-all-devices"])
    expect(expiredEvents).toBe(0)
  })
})

describe("apiFetch when the refresh works", () => {
  it("retries the request once with the same headers — an Idempotency-Key survives the retry (QA VQ-03)", async () => {
    serve({
      "/api/v1/workspaces/ws-1/finance/payments": [reply(401, EXPIRED), reply(200, OK)],
      "/api/auth/refresh": [reply(200, { code: 200, message: "OK" })],
    })

    const { data } = await apiFetch("/api/v1/workspaces/ws-1/finance/payments", {
      method: "POST",
      headers: { "Idempotency-Key": "key-1" },
      body: "{}",
    })

    expect(data).toEqual({ id: "u-1" })
    expect(paths()).toEqual([
      "/api/v1/workspaces/ws-1/finance/payments",
      "/api/auth/refresh",
      "/api/v1/workspaces/ws-1/finance/payments",
    ])
    const keyOf = (call: number) => new Headers(fetchMock.mock.calls[call][1]?.headers).get("Idempotency-Key")
    expect(keyOf(0)).toBe("key-1")
    expect(keyOf(2)).toBe("key-1")
    expect(expiredEvents).toBe(0)
  })
})

describe("apiFetch — start gate (1550)", () => {
  it("signals the task named in the path when a content request answers 1550, and still throws", async () => {
    serve({ "/api/v1/tasks/task%201/resources": [reply(403, { code: 1550, message: "Bấm Bắt đầu" })] })
    const started = vi.fn()
    const denied = vi.fn()
    window.addEventListener(TASK_START_REQUIRED_EVENT, started)
    window.addEventListener(ACCESS_DENIED_EVENT, denied)

    await expect(apiFetch("/api/v1/tasks/task%201/resources")).rejects.toMatchObject({ status: 403, code: 1550 })
    expect(started).toHaveBeenCalledOnce()
    expect((started.mock.calls[0][0] as CustomEvent).detail).toEqual({ taskId: "task 1" })
    // Not an access change: the open views keep their folder.
    expect(denied).not.toHaveBeenCalled()

    window.removeEventListener(TASK_START_REQUIRED_EVENT, started)
    window.removeEventListener(ACCESS_DENIED_EVENT, denied)
  })
})
