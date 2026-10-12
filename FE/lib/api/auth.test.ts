import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { logout, logoutAllDevices } from "./auth"
import { apiFetch } from "./client"

/**
 * r3-final: logout and "sign out everywhere" run under the same cross-tab lock as a session refresh. Interleaved, a refresh
 * either rotated the sign-in while logout was ending it (the rotated sign-in survived the logout), or presented the refresh
 * token logout had just revoked — which the backend treats as theft and answers by signing the user out on every device.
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

const OK = { code: 200, message: "OK" }
const EXPIRED = { code: 1005, message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" }

/** A reply the test sends when it chooses. */
function held(): { promise: Promise<Response>; answer: (response: Response) => void } {
  let answer!: (response: Response) => void
  const promise = new Promise<Response>((resolve) => {
    answer = resolve
  })
  return { promise, answer }
}

/** In-memory Web Locks: one holder per name at a time, the rest wait in order (what navigator.locks does across tabs). */
function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>()
  return {
    request<T>(name: string, fn: () => Promise<T>): Promise<T> {
      const run = (tails.get(name) ?? Promise.resolve()).then(() => fn())
      tails.set(
        name,
        run.catch(() => undefined)
      )
      return run
    },
  }
}

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
const paths = () => fetchMock.mock.calls.map(([url]) => String(url).replace(/^https?:\/\/[^/]+/, ""))
const refreshCalls = () => paths().filter((p) => p === "/api/auth/refresh").length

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

/** Lets pending promise chains run (the lock hand-offs are a few microtasks deep). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  Object.defineProperty(navigator, "locks", { value: fakeLocks(), configurable: true })
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  Object.defineProperty(navigator, "locks", { value: undefined, configurable: true })
})

describe("logout and sign out everywhere hold the auth lock (r3-final)", () => {
  it("a refresh started while logout is in flight waits for it", async () => {
    const logoutReply = held()
    serve({
      "/api/auth/logout": [logoutReply.promise],
      "/api/v1/tasks": [reply(401, EXPIRED)],
      "/api/auth/refresh": [reply(401, EXPIRED)],
    })

    const loggingOut = logout()
    await vi.waitFor(() => expect(paths()).toContain("/api/auth/logout"))
    // Another tab's request comes back 401 and wants to refresh with the cookie logout is revoking.
    const other = apiFetch("/api/v1/tasks").catch((err: unknown) => err)
    await vi.waitFor(() => expect(paths()).toContain("/api/v1/tasks"))
    await settle()
    expect(refreshCalls()).toBe(0)

    logoutReply.answer(reply(200, OK))
    await loggingOut
    await vi.waitFor(() => expect(refreshCalls()).toBe(1))
    expect(paths()).toEqual(["/api/auth/logout", "/api/v1/tasks", "/api/auth/refresh"])
    await other
  })

  it("logout waits for a refresh already in flight, so it never presents the token that refresh is rotating", async () => {
    const refreshReply = held()
    serve({
      "/api/v1/tasks": [reply(401, EXPIRED), reply(200, { ...OK, data: [] })],
      "/api/auth/refresh": [refreshReply.promise],
      "/api/auth/logout": [reply(200, OK)],
    })

    const loading = apiFetch("/api/v1/tasks")
    await vi.waitFor(() => expect(refreshCalls()).toBe(1))
    const loggingOut = logout()
    await settle()
    expect(paths()).not.toContain("/api/auth/logout")

    refreshReply.answer(reply(200, OK))
    await loading
    await loggingOut
    // Logout goes out only once the refresh has answered (the retried request may go either side of it).
    expect(paths().filter((p) => p !== "/api/v1/tasks")).toEqual(["/api/auth/refresh", "/api/auth/logout"])
  })

  it("sign out everywhere waits for a refresh in flight too", async () => {
    const refreshReply = held()
    serve({
      "/api/v1/tasks": [reply(401, EXPIRED), reply(200, { ...OK, data: [] })],
      "/api/auth/refresh": [refreshReply.promise],
      "/api/auth/logout-all-devices": [reply(200, OK)],
    })

    const loading = apiFetch("/api/v1/tasks")
    await vi.waitFor(() => expect(refreshCalls()).toBe(1))
    const signingOut = logoutAllDevices()
    await settle()
    expect(paths()).not.toContain("/api/auth/logout-all-devices")

    refreshReply.answer(reply(200, OK))
    await loading
    await signingOut
    expect(paths().filter((p) => p !== "/api/v1/tasks")).toEqual(["/api/auth/refresh", "/api/auth/logout-all-devices"])
  })
})
