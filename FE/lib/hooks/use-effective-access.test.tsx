import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"

import { ACCESS_DENIED_EVENT, ApiError } from "@/lib/api/client"
import { getMyAccess } from "@/lib/api"
import type { AccessPermission, AccessPermissionView, ApiResponse, MyAccessResponse } from "@/lib/api"
import { canEdit, canSeeMoney, canSeeView } from "@/lib/access"
import { ACCESS_REFRESH_MS, useEffectiveAccess } from "@/lib/hooks/use-effective-access"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getMyAccess: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "Success", data }
}

const KEYS: AccessPermission[] = [
  "VIEW_WORKLOAD",
  "VIEW_CALENDAR",
  "VIEW_ANALYTICS",
  "VIEW_MONEY",
  "EDIT_BRIEF",
  "EDIT_LINKS",
  "EDIT_CONTACTS",
]

function access(overrides: Partial<Record<AccessPermission, AccessPermissionView>> = {}, role: MyAccessResponse["role"] = "MEMBER"): MyAccessResponse {
  const permissions = {} as Record<AccessPermission, AccessPermissionView>
  for (const key of KEYS) {
    permissions[key] = key.startsWith("VIEW_") && key !== "VIEW_MONEY"
      ? { mode: "OWN", clientIds: [], source: "ROLE_DEFAULT" }
      : { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT" }
  }
  return {
    role,
    businessRole: role === "OWNER" ? "OWNER" : role === "ADMIN" ? "SUPERVISOR" : "EDITOR",
    permissions: { ...permissions, ...overrides },
    managedProjectIds: [],
    delegation: null,
  }
}

const EDITOR = access()
const WIDENED = access({ VIEW_WORKLOAD: { mode: "PROJECTS", clientIds: [10, 11], source: "OWNER" } })

beforeEach(() => {
  vi.mocked(getMyAccess).mockReset()
  // jsdom's visibilityState is read-only; the interval runs only while the tab is visible (usePolling).
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("useEffectiveAccess", () => {
  it("loads the caller's access for the workspace", async () => {
    vi.mocked(getMyAccess).mockResolvedValue(ok(EDITOR))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.access).toEqual(EDITOR))
    expect(result.current.loading).toBe(false)
    expect(getMyAccess).toHaveBeenCalledWith("ws-1")
  })

  it("asks nothing without a workspace", () => {
    const { result } = renderHook(() => useEffectiveAccess(null))
    expect(result.current.access).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(getMyAccess).not.toHaveBeenCalled()
  })

  it("never shows one workspace's access in another, even when the older answer arrives last", async () => {
    let resolveOld: (v: ApiResponse<MyAccessResponse>) => void = () => {}
    vi.mocked(getMyAccess).mockImplementation((ws: string) =>
      ws === "ws-old" ? new Promise((r) => (resolveOld = r)) : Promise.resolve(ok(WIDENED))
    )
    const { result, rerender } = renderHook(({ ws }) => useEffectiveAccess(ws), { initialProps: { ws: "ws-old" } })
    rerender({ ws: "ws-new" })
    await waitFor(() => expect(result.current.access).toEqual(WIDENED))

    await act(async () => resolveOld(ok(EDITOR)))
    expect(result.current.access).toEqual(WIDENED)
  })

  it("re-reads on window focus, so a change the Owner made shows without a reload", async () => {
    vi.mocked(getMyAccess).mockResolvedValueOnce(ok(EDITOR)).mockResolvedValue(ok(WIDENED))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(EDITOR))

    await act(async () => {
      window.dispatchEvent(new Event("focus"))
    })
    await waitFor(() => expect(result.current.access).toEqual(WIDENED))
  })

  it("re-reads on its interval while visible", async () => {
    vi.useFakeTimers()
    vi.mocked(getMyAccess).mockResolvedValue(ok(EDITOR))
    renderHook(() => useEffectiveAccess("ws-1"))
    expect(getMyAccess).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(ACCESS_REFRESH_MS)
    })
    expect(getMyAccess).toHaveBeenCalledTimes(2)
  })

  it("an unchanged re-read keeps the same access object, so context consumers do not re-render", async () => {
    vi.mocked(getMyAccess).mockImplementation(() => Promise.resolve(ok(access())))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(EDITOR))
    const first = result.current.access

    await act(async () => {
      window.dispatchEvent(new Event("focus"))
    })
    await act(async () => {
      window.dispatchEvent(new Event("focus"))
    })
    expect(getMyAccess).toHaveBeenCalledTimes(3)
    expect(result.current.access).toBe(first)
  })

  it("a 1615 re-reads the access and tells the view to close; other errors do not", async () => {
    vi.mocked(getMyAccess).mockResolvedValueOnce(ok(WIDENED)).mockResolvedValue(ok(EDITOR))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(WIDENED))

    let closed = false
    act(() => {
      closed = result.current.handleAccessError(new ApiError(403, "Không có quyền", 1615))
    })
    expect(closed).toBe(true)
    await waitFor(() => expect(result.current.access).toEqual(EDITOR))

    expect(result.current.handleAccessError(new ApiError(403, "Không có quyền", 1103))).toBe(false)
    expect(result.current.handleAccessError(new Error("network"))).toBe(false)
    expect(getMyAccess).toHaveBeenCalledTimes(2)
  })

  it("keeps the last good access when a refresh fails", async () => {
    vi.mocked(getMyAccess).mockResolvedValueOnce(ok(WIDENED)).mockRejectedValue(new ApiError(500, "down"))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(WIDENED))

    await act(async () => {
      result.current.refresh()
    })
    expect(result.current.access).toEqual(WIDENED)
  })

  it("CO-11: stays loading, with no access, while the re-read after a 1615 is in flight", async () => {
    let resolveReread: (v: ApiResponse<MyAccessResponse>) => void = () => {}
    vi.mocked(getMyAccess)
      .mockResolvedValueOnce(ok(WIDENED))
      .mockImplementationOnce(() => new Promise((r) => (resolveReread = r)))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(WIDENED))
    expect(result.current.loading).toBe(false)

    act(() => {
      result.current.handleAccessError(new ApiError(403, "denied", 1615))
    })
    // Fail closed at once, but as "still checking", not as "couldn't check".
    expect(result.current.access).toBeNull()
    expect(result.current.loading).toBe(true)

    await act(async () => resolveReread(ok(EDITOR)))
    expect(result.current.access).toEqual(EDITOR)
    expect(result.current.loading).toBe(false)
  })

  it("CO-11: stops loading with no access when the re-read after a refusal fails (the page's Retry shows)", async () => {
    let rejectReread: (e: unknown) => void = () => {}
    vi.mocked(getMyAccess)
      .mockResolvedValueOnce(ok(WIDENED))
      .mockImplementationOnce(() => new Promise((_, reject) => (rejectReread = reject)))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(WIDENED))

    await act(async () => window.dispatchEvent(new CustomEvent(ACCESS_DENIED_EVENT, { detail: { workspaceId: "ws-1" } })))
    expect(result.current.loading).toBe(true)
    expect(result.current.access).toBeNull()

    await act(async () => rejectReread(new Error("offline")))
    expect(result.current.loading).toBe(false)
    expect(result.current.access).toBeNull()

    // A later good read brings the access back.
    vi.mocked(getMyAccess).mockResolvedValue(ok(EDITOR))
    await act(async () => result.current.refresh())
    await waitFor(() => expect(result.current.access).toEqual(EDITOR))
    expect(result.current.loading).toBe(false)
  })

  it("CO-11: a re-read answering the same rights as before the refusal still ends the loading", async () => {
    vi.mocked(getMyAccess).mockImplementation(() => Promise.resolve(ok(access())))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(EDITOR))

    await act(async () => {
      result.current.handleAccessError(new ApiError(403, "denied", 1615))
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.access).toEqual(EDITOR)
  })

  it("clears stale rights after a financial/export refusal even when the re-read fails", async () => {
    vi.mocked(getMyAccess).mockResolvedValueOnce(ok(WIDENED)).mockRejectedValue(new Error("offline"))
    const { result } = renderHook(() => useEffectiveAccess("ws-1"))
    await waitFor(() => expect(result.current.access).toEqual(WIDENED))
    await act(async () => window.dispatchEvent(new CustomEvent(ACCESS_DENIED_EVENT, { detail: { workspaceId: "ws-other" } })))
    expect(result.current.access).toEqual(WIDENED)
    await act(async () => window.dispatchEvent(new CustomEvent(ACCESS_DENIED_EVENT, { detail: { workspaceId: "ws-1" } })))
    expect(result.current.access).toBeNull()
    expect(getMyAccess).toHaveBeenCalledTimes(2)
  })
})

describe("access helpers", () => {
  it("canSeeView is open for OWN, PROJECTS and WORKSPACE and closed for OFF or unknown access", () => {
    expect(canSeeView(EDITOR, "WORKLOAD")).toBe(true)
    expect(canSeeView(access({ VIEW_CALENDAR: { mode: "OFF", clientIds: [], source: "OWNER" } }), "CALENDAR")).toBe(false)
    expect(canSeeView(null, "ANALYTICS")).toBe(false)
  })

  it("canEdit and canSeeMoney follow the project list, sub-projects included by the server", () => {
    const supervisor = access(
      {
        EDIT_BRIEF: { mode: "PROJECTS", clientIds: [10, 11], source: "OWNER" },
        VIEW_MONEY: { mode: "PROJECTS", clientIds: [10, 11], source: "OWNER" },
      },
      "ADMIN"
    )
    expect(canEdit(supervisor, "BRIEF", 11)).toBe(true)
    expect(canEdit(supervisor, "BRIEF", 20)).toBe(false)
    expect(canEdit(supervisor, "LINKS", 10)).toBe(false)
    expect(canSeeMoney(supervisor, 10)).toBe(true)
    expect(canSeeMoney(supervisor)).toBe(false) // workspace-wide money needs WORKSPACE
    expect(canSeeMoney(access({ VIEW_MONEY: { mode: "WORKSPACE", clientIds: [], source: "MIGRATION" } }))).toBe(true)
    expect(canEdit(null, "CONTACTS", 10)).toBe(false)
  })
})
