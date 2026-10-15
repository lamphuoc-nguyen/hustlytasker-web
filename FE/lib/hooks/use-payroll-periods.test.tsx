import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { listPayrollPeriods } from "@/lib/api"
import type { ApiResponse, PayrollPeriod, PayrollPeriodListResponse } from "@/lib/api"
import {
  refreshPayrollPeriods,
  rememberPayrollPeriod,
  resetPayrollPeriodsCache,
  usePayrollPeriods,
} from "@/lib/hooks/use-payroll-periods"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, listPayrollPeriods: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "Success", data }
}

function period(id: string, status: PayrollPeriod["status"], name = id): PayrollPeriod {
  return {
    id,
    workspaceId: "ws-1",
    name,
    status,
    openedAt: null,
    openedById: null,
    lockedAt: null,
    lockedById: null,
    closedAt: null,
    closedById: null,
    legacyMonth: null,
    legacyYear: null,
    version: 0,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    taskCount: 4,
    completedTaskCount: 2,
    unfinishedTaskCount: 2,
    payTotalVnd: 900000,
    bonusTotalVnd: 0,
  }
}

function list(overrides: Partial<PayrollPeriodListResponse> = {}): PayrollPeriodListResponse {
  return { periods: [], defaultPeriodId: null, suggestedName: "October 2026", tasksWithoutPeriodCount: 2, ...overrides }
}

const OCT = period("pp-oct", "OPEN", "October 2026")
const SEP = period("pp-sep", "LOCKED", "September 2026")

beforeEach(() => {
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset()
})

describe("usePayrollPeriods", () => {
  it("is loading (not empty) until the list answers, then exposes it", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list({ periods: [OCT, SEP], defaultPeriodId: "pp-oct" })))
    const { result } = renderHook(() => usePayrollPeriods("ws-1"))

    expect(result.current.loading).toBe(true)
    expect(result.current.loaded).toBe(false)

    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.loading).toBe(false)
    expect(result.current.periods.map((p) => p.id)).toEqual(["pp-oct", "pp-sep"])
    expect(result.current.openPeriods.map((p) => p.id)).toEqual(["pp-oct"])
    expect(result.current.defaultPeriodId).toBe("pp-oct")
    expect(result.current.reportDefaultPeriodId).toBe("pp-oct")
    expect(result.current.suggestedName).toBe("October 2026")
    expect(result.current.tasksWithoutPeriodCount).toBe(2)
    expect(result.current.findPeriod("pp-sep")?.name).toBe("September 2026")
    expect(result.current.findPeriod(null)).toBeUndefined()
    expect(listPayrollPeriods).toHaveBeenCalledWith("ws-1")
  })

  it("handles a workspace with no period at all (periods are created by hand)", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list()))
    const { result } = renderHook(() => usePayrollPeriods("ws-1"))

    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.periods).toEqual([])
    expect(result.current.defaultPeriodId).toBeNull()
    expect(result.current.reportDefaultPeriodId).toBeNull()
    expect(result.current.suggestedName).toBe("October 2026")
  })

  it("defaults reports to the newest period when none is open", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list({ periods: [SEP, period("pp-aug", "CLOSED")] })))
    const { result } = renderHook(() => usePayrollPeriods("ws-1"))

    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.defaultPeriodId).toBeNull()
    expect(result.current.reportDefaultPeriodId).toBe("pp-sep")
  })

  it("shares one read between every user of the same workspace's list", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list({ periods: [OCT], defaultPeriodId: "pp-oct" })))
    const first = renderHook(() => usePayrollPeriods("ws-1"))
    const second = renderHook(() => usePayrollPeriods("ws-1"))

    await waitFor(() => expect(second.result.current.loaded).toBe(true))
    expect(first.result.current.periods).toHaveLength(1)
    expect(listPayrollPeriods).toHaveBeenCalledTimes(1)

    // A third user mounting while the list is fresh reuses it.
    const third = renderHook(() => usePayrollPeriods("ws-1"))
    expect(third.result.current.loaded).toBe(true)
    expect(listPayrollPeriods).toHaveBeenCalledTimes(1)
  })

  it("updates every user after refreshPayrollPeriods (e.g. after a Lock)", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValueOnce(ok(list({ periods: [OCT], defaultPeriodId: "pp-oct" })))
    const a = renderHook(() => usePayrollPeriods("ws-1"))
    const b = renderHook(() => usePayrollPeriods("ws-1"))
    await waitFor(() => expect(a.result.current.loaded).toBe(true))

    vi.mocked(listPayrollPeriods).mockResolvedValueOnce(ok(list({ periods: [{ ...OCT, status: "LOCKED" }] })))
    await act(async () => {
      await refreshPayrollPeriods("ws-1")
    })

    expect(a.result.current.periods[0].status).toBe("LOCKED")
    expect(b.result.current.defaultPeriodId).toBeNull()
    expect(listPayrollPeriods).toHaveBeenCalledTimes(2)
  })

  it("keeps the newest answer when an older read lands later", async () => {
    let answerFirst: (value: ApiResponse<PayrollPeriodListResponse>) => void = () => {}
    vi.mocked(listPayrollPeriods)
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(ok(list({ periods: [OCT, SEP], defaultPeriodId: "pp-oct" })))
    const { result } = renderHook(() => usePayrollPeriods("ws-1"))

    await act(async () => {
      await refreshPayrollPeriods("ws-1")
    })
    expect(result.current.periods).toHaveLength(2)

    await act(async () => {
      answerFirst(ok(list({ periods: [SEP] })))
    })
    expect(result.current.periods).toHaveLength(2)
  })

  it("puts a period a write returned into the list right away", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(ok(list({ periods: [SEP] })))
    const { result } = renderHook(() => usePayrollPeriods("ws-1"))
    await waitFor(() => expect(result.current.loaded).toBe(true))

    const created = { ...period("pp-nov", "OPEN", "November 2026"), taskCount: 0 }
    act(() => rememberPayrollPeriod("ws-1", created))
    expect(result.current.periods.map((p) => p.id)).toEqual(["pp-nov", "pp-sep"])
    expect(result.current.defaultPeriodId).toBe("pp-nov")

    // A rename keeps the list-only counts the write did not send.
    act(() => rememberPayrollPeriod("ws-1", { ...SEP, name: "Sep 2026", taskCount: null }))
    expect(result.current.findPeriod("pp-sep")).toMatchObject({ name: "Sep 2026", taskCount: 4 })
  })

  it("reports a failed read in English and retries on refresh", async () => {
    vi.mocked(listPayrollPeriods).mockRejectedValueOnce(
      new ApiError(403, "Không có quyền truy cập Workspace này", 1103),
    )
    const { result } = renderHook(() => usePayrollPeriods("ws-1"))

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toBe("You don't have access to this workspace.")
    expect(result.current.errorCode).toBe(1103)
    expect(result.current.loading).toBe(false)
    expect(result.current.loaded).toBe(false)

    vi.mocked(listPayrollPeriods).mockResolvedValueOnce(ok(list({ periods: [OCT], defaultPeriodId: "pp-oct" })))
    await act(async () => {
      await result.current.refresh()
    })
    expect(result.current.error).toBeNull()
    expect(result.current.defaultPeriodId).toBe("pp-oct")
  })

  it("reads nothing without a workspace or while disabled", () => {
    const none = renderHook(() => usePayrollPeriods(null))
    const held = renderHook(() => usePayrollPeriods("ws-1", { enabled: false }))

    expect(none.result.current.loading).toBe(false)
    expect(held.result.current.loading).toBe(false)
    expect(held.result.current.periods).toEqual([])
    expect(listPayrollPeriods).not.toHaveBeenCalled()
  })

  it("keeps each workspace's list apart", async () => {
    vi.mocked(listPayrollPeriods).mockImplementation(async (workspaceId) =>
      ok(list(workspaceId === "ws-1" ? { periods: [OCT], defaultPeriodId: "pp-oct" } : {})),
    )
    const { result, rerender } = renderHook(({ ws }) => usePayrollPeriods(ws), { initialProps: { ws: "ws-1" } })
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.periods).toHaveLength(1)

    rerender({ ws: "ws-2" })
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.periods).toEqual([])
  })
})
