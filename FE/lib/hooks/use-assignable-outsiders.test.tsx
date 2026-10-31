import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError, getAssignableOutsiders } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { useAssignableOutsiders } from "./use-assignable-outsiders"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getAssignableOutsiders: vi.fn() }
})

const MINH = { userId: "minh", username: "minh", displayName: "Minh Le", avatarUrl: null }

beforeEach(() => {
  vi.mocked(getAssignableOutsiders).mockReset().mockResolvedValue(okResponse([MINH]))
})

afterEach(() => {
  vi.restoreAllMocks()
})

// The answers are shared for the whole module, so each test has its own folder.
describe("useAssignableOutsiders", () => {
  it("asks nothing until it is told to, and offers them as Editors", async () => {
    const { result } = renderHook(() => useAssignableOutsiders("ws-offer"))
    expect(getAssignableOutsiders).not.toHaveBeenCalled()
    expect(result.current.outsiders).toEqual([])

    act(() => result.current.load())

    await waitFor(() => expect(result.current.outsiders).toEqual([{ ...MINH, role: "MEMBER" }]))
  })

  it("asks once for the pickers of a list, and a picker mounted later already has the answer", async () => {
    const first = renderHook(() => useAssignableOutsiders("ws-shared"))
    const second = renderHook(() => useAssignableOutsiders("ws-shared"))
    act(() => {
      first.result.current.load()
      second.result.current.load()
    })
    await waitFor(() => expect(second.result.current.outsiders).toHaveLength(1))
    expect(getAssignableOutsiders).toHaveBeenCalledOnce()

    const later = renderHook(() => useAssignableOutsiders("ws-shared"))
    expect(later.result.current.outsiders).toHaveLength(1)
  })

  it("asks again once the answer is old, keeping the old one meanwhile", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000)
    const { result } = renderHook(() => useAssignableOutsiders("ws-old"))
    act(() => result.current.load())
    await waitFor(() => expect(result.current.outsiders).toHaveLength(1))

    now.mockReturnValue(1_000 + 29_000)
    act(() => result.current.load())
    expect(getAssignableOutsiders).toHaveBeenCalledOnce()

    now.mockReturnValue(1_000 + 31_000)
    vi.mocked(getAssignableOutsiders).mockResolvedValue(okResponse([]))
    act(() => result.current.load())
    expect(getAssignableOutsiders).toHaveBeenCalledTimes(2)
    expect(result.current.outsiders).toHaveLength(1)
    await waitFor(() => expect(result.current.outsiders).toEqual([]))
  })

  it("offers nobody after a refusal, and asks again the next time", async () => {
    vi.mocked(getAssignableOutsiders).mockRejectedValueOnce(new ApiError(403, "denied", 1103))
    const { result } = renderHook(() => useAssignableOutsiders("ws-refused"))
    await act(async () => result.current.load())
    expect(result.current.outsiders).toEqual([])

    await act(async () => result.current.load())
    await waitFor(() => expect(result.current.outsiders).toHaveLength(1))
    expect(getAssignableOutsiders).toHaveBeenCalledTimes(2)
  })

  it("does nothing without a folder", () => {
    const { result } = renderHook(() => useAssignableOutsiders(null))
    act(() => result.current.load())
    expect(getAssignableOutsiders).not.toHaveBeenCalled()
    expect(result.current.outsiders).toEqual([])
  })
})
