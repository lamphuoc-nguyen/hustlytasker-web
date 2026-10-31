import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import type { TaskListItemResponse } from "@/lib/api"
import { getProfileTasks } from "@/lib/api/profile-tasks"
import { readTaskExtras } from "@/lib/hooks/use-workspace-global-data"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { useGlobalFinishedTasks } from "./use-global-finished-tasks"

vi.mock("@/lib/api/profile-tasks", () => ({ getProfileTasks: vi.fn() }))
vi.mock("@/lib/hooks/use-workspace-global-data", () => ({ readTaskExtras: vi.fn() }))

const task = (id: string) => ({ id, workspaceId: "oct" } as TaskListItemResponse)
const page = (ids: string[], total: number, last: boolean) =>
  ({ code: 200, message: "OK", data: { content: ids.map(task), totalElements: total, last } }) as Awaited<ReturnType<typeof getProfileTasks>>
const ids = (rows: TaskListItemResponse[]) => rows.map(row => row.id)
const countReads = () => vi.mocked(getProfileTasks).mock.calls.filter(([, params]) => params?.size === 1)
const rowReads = () => vi.mocked(getProfileTasks).mock.calls.filter(([, params]) => params?.size === 100)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getProfileTasks).mockImplementation(async (_, params) => {
    if (params?.size === 1) return page(["any"], 250, false)
    if (params?.q) return page([`match-${params.q}`], 1, true)
    return params?.page === 0 ? page(["a", "b"], 250, false) : page(["b", "c"], 250, true)
  })
  vi.mocked(readTaskExtras).mockImplementation(async tasks => ({
    media: Object.fromEntries(tasks.map(row => [row.id, { taskId: row.id } as never])), unread: Object.fromEntries(tasks.map(row => [row.id, 1])),
  }))
})

it("reads only the count until the toggle is on", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: false, search: "" }))
  await waitFor(() => expect(result.current.count).toBe(250))
  expect(getProfileTasks).toHaveBeenCalledTimes(1)
  expect(getProfileTasks).toHaveBeenCalledWith("team", { finished: true, size: 1 })
  expect(result.current.tasks).toEqual([])
  expect(result.current.loading).toBe(false)
})
it("reads the last changed tasks first when the toggle is on, and hides them when it goes off", async () => {
  const { result, rerender } = renderHook(({ enabled }) => useGlobalFinishedTasks("team", { enabled, search: "" }), { initialProps: { enabled: false } })
  rerender({ enabled: true })
  expect(result.current.loading).toBe(true)
  await waitFor(() => expect(ids(result.current.tasks)).toEqual(["a", "b"]))
  expect(rowReads()[0]).toEqual(["team", { finished: true, q: undefined, sort: "updatedAt,desc", page: 0, size: 100 }])
  expect(result.current).toMatchObject({ listedCount: 2, hasMore: true, loading: false, media: { a: { taskId: "a" } }, unread: { b: 1 } })
  rerender({ enabled: false })
  expect(result.current.tasks).toEqual([])
  expect(result.current.hasMore).toBe(false)
})
it("adds the next page on load more, without a duplicate and reading extras for the new page only", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: true, search: "" }))
  await waitFor(() => expect(result.current.hasMore).toBe(true))
  await act(() => result.current.loadMore())
  expect(ids(result.current.tasks)).toEqual(["a", "b", "c"])
  expect(result.current).toMatchObject({ listedCount: 3, hasMore: false, loadingMore: false, media: { a: { taskId: "a" }, c: { taskId: "c" } } })
  expect(rowReads().at(-1)?.[1]).toMatchObject({ page: 1 })
  expect(ids([...vi.mocked(readTaskExtras).mock.calls.at(-1)![0]])).toEqual(["b", "c"])
})
it("reads again what is loaded on reload", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: true, search: "" }))
  await waitFor(() => expect(result.current.hasMore).toBe(true))
  await act(() => result.current.loadMore())
  vi.mocked(getProfileTasks).mockClear()
  await act(() => result.current.reload())
  expect(rowReads().map(([, params]) => params?.page)).toEqual([0, 1])
  expect(ids(result.current.tasks)).toEqual(["a", "b", "c"])
})
it("costs one count on reload while the toggle is off", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: false, search: "" }))
  await waitFor(() => expect(result.current.count).toBe(250))
  vi.mocked(getProfileTasks).mockResolvedValue(page(["any"], 251, false))
  act(() => window.dispatchEvent(new Event(TASKS_CHANGED_EVENT)))
  await waitFor(() => expect(result.current.count).toBe(251))
  expect(rowReads()).toEqual([])
})
it("lets a slow read finish instead of restarting it on focus", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: true, search: "" }))
  await waitFor(() => expect(result.current.hasMore).toBe(true))
  let finish!: (answer: ReturnType<typeof page>) => void
  vi.mocked(getProfileTasks).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  vi.mocked(getProfileTasks).mockClear()
  act(() => window.dispatchEvent(new Event("focus")))
  act(() => window.dispatchEvent(new Event("focus")))
  expect(getProfileTasks).toHaveBeenCalledTimes(1)
  await act(async () => finish(page(["fresh"], 1, true)))
  await waitFor(() => expect(ids(result.current.tasks)).toEqual(["fresh"]))
})
it("finds matches through q after a pause in typing, whether or not the toggle is on", async () => {
  const { result, rerender } = renderHook(({ search }) => useGlobalFinishedTasks("team", { enabled: false, search }), { initialProps: { search: "" } })
  rerender({ search: "r" })
  rerender({ search: "re" })
  rerender({ search: " reel " })
  expect(rowReads()).toEqual([])
  await waitFor(() => expect(ids(result.current.tasks)).toEqual(["match-reel"]))
  expect(rowReads()).toHaveLength(1)
  expect(rowReads()[0][1]).toMatchObject({ finished: true, q: "reel", sort: "updatedAt,desc", page: 0, size: 100 })
  expect(result.current.matchCount).toBe(1)
  expect(result.current.media).toEqual({ "match-reel": { taskId: "match-reel" } })
  rerender({ search: "" })
  expect(result.current.tasks).toEqual([])
  expect(result.current.matchCount).toBeNull()
})
it("merges matches with the listed rows without a duplicate", async () => {
  vi.mocked(getProfileTasks).mockImplementation(async (_, params) => params?.q ? page(["b", "old"], 2, true) : page(["a", "b"], 250, true))
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: true, search: "reel" }))
  await waitFor(() => expect(ids(result.current.tasks)).toEqual(["a", "b", "old"]))
})
it("drops the answer for a search text that has since changed", async () => {
  let finish!: (answer: ReturnType<typeof page>) => void
  vi.mocked(getProfileTasks).mockImplementationOnce(async () => page(["any"], 250, false))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const { result, rerender } = renderHook(({ search }) => useGlobalFinishedTasks("team", { enabled: false, search }), { initialProps: { search: "old" } })
  await waitFor(() => expect(rowReads()).toHaveLength(1))
  rerender({ search: "new" })
  await waitFor(() => expect(ids(result.current.tasks)).toEqual(["match-new"]))
  await act(async () => finish(page(["late"], 1, true)))
  expect(ids(result.current.tasks)).toEqual(["match-new"])
})
it("never revives an answer from a previously selected team", async () => {
  let finish!: (answer: ReturnType<typeof page>) => void
  vi.mocked(getProfileTasks).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const { result, rerender } = renderHook(({ id }) => useGlobalFinishedTasks(id, { enabled: false, search: "" }), { initialProps: { id: "old" } })
  rerender({ id: "new" })
  await waitFor(() => expect(result.current.count).toBe(250))
  await act(async () => finish(page(["any"], 9, false)))
  expect(result.current.count).toBe(250)
})
it("says so when a read fails, and clears that on the next good read", async () => {
  vi.mocked(getProfileTasks).mockRejectedValue(new Error("timeout"))
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: true, search: "" }))
  await waitFor(() => expect(result.current.failed).toBe(true))
  expect(result.current.loading).toBe(false)
  vi.mocked(getProfileTasks).mockResolvedValue(page(["a"], 1, true))
  await act(() => result.current.reload())
  expect(result.current.failed).toBe(false)
  expect(ids(result.current.tasks)).toEqual(["a"])
})
it("keeps the loaded rows when load more fails, and can try that page again", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: true, search: "" }))
  await waitFor(() => expect(result.current.hasMore).toBe(true))
  vi.mocked(getProfileTasks).mockRejectedValueOnce(new Error("timeout"))
  await act(() => result.current.loadMore())
  expect(result.current.failed).toBe(true)
  expect(ids(result.current.tasks)).toEqual(["a", "b"])
  await act(() => result.current.loadMore())
  expect(result.current.failed).toBe(false)
  expect(ids(result.current.tasks)).toEqual(["a", "b", "c"])
})
it("keeps a load more that a reload overtakes", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks("team", { enabled: true, search: "" }))
  await waitFor(() => expect(result.current.hasMore).toBe(true))
  await act(async () => {
    void result.current.loadMore()
    await result.current.reload()
  })
  await waitFor(() => expect(result.current.loadingMore).toBe(false))
  expect(ids(result.current.tasks)).toEqual(["a", "b", "c"])
})
it("reads nothing without a profile", async () => {
  const { result } = renderHook(() => useGlobalFinishedTasks(null, { enabled: true, search: "reel" }))
  await new Promise(resolve => setTimeout(resolve, 350))
  expect(getProfileTasks).not.toHaveBeenCalled()
  expect(result.current).toMatchObject({ count: null, tasks: [], loading: false })
  expect(countReads()).toEqual([])
})
