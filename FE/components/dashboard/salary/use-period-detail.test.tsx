import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { getPayrollPeriodDetail } from "@/lib/api"
import type { ApiResponse, PayrollPeriodDetail } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { testDetail, testPeriodInfo } from "@/lib/test-fixtures/payroll-salary"
import { usePeriodDetail } from "./use-period-detail"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getPayrollPeriodDetail: vi.fn() }
})

const SEP = testDetail()
const OCT = testDetail({ period: testPeriodInfo({ id: "pp-oct", name: "October 2026", status: "OPEN" }) })

beforeEach(() => {
  vi.mocked(getPayrollPeriodDetail).mockReset()
})

describe("usePeriodDetail", () => {
  it("reads nothing without a period", () => {
    const { result } = renderHook(() => usePeriodDetail("ws-1", null))
    expect(result.current.loading).toBe(false)
    expect(result.current.detail).toBeNull()
    expect(getPayrollPeriodDetail).not.toHaveBeenCalled()
  })

  it("drops a late answer for a period no longer shown", async () => {
    let answerSep: (value: ApiResponse<PayrollPeriodDetail>) => void = () => {}
    vi.mocked(getPayrollPeriodDetail).mockImplementation((_ws, periodId) =>
      periodId === "pp-sep"
        ? new Promise((resolve) => {
            answerSep = resolve
          })
        : Promise.resolve(okResponse(OCT))
    )
    const { result, rerender } = renderHook(({ id }) => usePeriodDetail("ws-1", id), { initialProps: { id: "pp-sep" } })
    expect(result.current.loading).toBe(true)

    rerender({ id: "pp-oct" })
    await waitFor(() => expect(result.current.detail?.period.id).toBe("pp-oct"))
    await act(async () => answerSep(okResponse(SEP)))
    expect(result.current.detail?.period.id).toBe("pp-oct")
  })

  it("keeps the figures on screen while a reload runs, and resolves once it lands", async () => {
    vi.mocked(getPayrollPeriodDetail).mockResolvedValue(okResponse(SEP))
    const { result } = renderHook(() => usePeriodDetail("ws-1", "pp-sep"))
    await waitFor(() => expect(result.current.detail).not.toBeNull())
    const first = result.current.generation

    // React runs the reload's render only once act() returns, so the promise is awaited outside it.
    let reloaded: Promise<void> = Promise.resolve()
    act(() => {
      reloaded = result.current.reload()
    })
    expect(result.current.refreshing).toBe(true)
    expect(result.current.detail).not.toBeNull()
    await act(async () => {
      await Promise.resolve()
    })
    await reloaded
    expect(getPayrollPeriodDetail).toHaveBeenCalledTimes(2)
    expect(result.current.generation).not.toBe(first)
    expect(result.current.refreshing).toBe(false)
  })

  it("reports a failure in English, keeping the last figures of the same period", async () => {
    vi.mocked(getPayrollPeriodDetail)
      .mockResolvedValueOnce(okResponse(SEP))
      .mockRejectedValueOnce(new ApiError(404, "Không tìm thấy kỳ", 1603))
    const { result } = renderHook(() => usePeriodDetail("ws-1", "pp-sep"))
    await waitFor(() => expect(result.current.detail).not.toBeNull())
    let reloaded: Promise<void> = Promise.resolve()
    act(() => {
      reloaded = result.current.reload()
    })
    await reloaded
    await waitFor(() => expect(result.current.errorCode).toBe(1603))
    expect(result.current.error).toBe("This payroll period wasn't found in this workspace. Reload and pick another one.")
    expect(result.current.errorCode).toBe(1603)
    expect(result.current.detail?.period.id).toBe("pp-sep")
  })

  it.each([1615, 1103])("discards cached pay when the server revokes access (%s)", async (code) => {
    vi.mocked(getPayrollPeriodDetail).mockResolvedValueOnce(okResponse(SEP)).mockRejectedValueOnce(new ApiError(403, "Denied", code))
    const { result } = renderHook(() => usePeriodDetail("ws-1", "pp-sep"))
    await waitFor(() => expect(result.current.detail).not.toBeNull())
    let reloaded: Promise<void> = Promise.resolve()
    act(() => { reloaded = result.current.reload() })
    await reloaded
    await waitFor(() => expect(result.current.errorCode).toBe(code))
    expect(result.current.detail).toBeNull()
  })
})
