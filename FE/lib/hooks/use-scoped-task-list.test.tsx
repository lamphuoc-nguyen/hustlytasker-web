import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { getMarketplaceTasks, getTasks, type MyAccessResponse, type TaskListItemResponse } from "@/lib/api"
import { useScopedTaskList } from "./use-scoped-task-list"

vi.mock("@/lib/api", () => ({ getTasks: vi.fn(), getMarketplaceTasks: vi.fn() }))
const money = { role: "ADMIN", permissions: { VIEW_MONEY: { mode: "WORKSPACE" } } } as MyAccessResponse
const noMoney = { role: "ADMIN", permissions: { VIEW_MONEY: { mode: "OFF" } } } as MyAccessResponse
function response(id: string, price: number | null = 300): Awaited<ReturnType<typeof getTasks>> {
  return { code: 200, message: "OK", data: { content: [{ id, clientPrice: price } as TaskListItemResponse], totalElements: 1, totalPages: 1, number: 0, size: 200, first: true, last: true, empty: false } }
}
function pending() {
  let resolve!: (value: Awaited<ReturnType<typeof getTasks>>) => void
  let reject!: (error: Error) => void
  const promise = new Promise<Awaited<ReturnType<typeof getTasks>>>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
beforeEach(() => vi.resetAllMocks())

it("clears old folder rows immediately and ignores its delayed response", async () => {
  const old = pending(), next = pending()
  vi.mocked(getTasks).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
  const { result, rerender } = renderHook(({ folder }) => useScopedTaskList("ws", money, { projectFolderId: folder }), { initialProps: { folder: "old" } })
  rerender({ folder: "new" })
  await act(async () => next.resolve(response("new-task")))
  await act(async () => old.resolve(response("old-task")))
  expect(result.current.tasks.map(task => task.id)).toEqual(["new-task"])
  expect(getTasks).toHaveBeenLastCalledWith("ws", { projectFolderId: "new" })
})

it("removes cached prices as soon as Money is revoked, before the masked response arrives", async () => {
  const masked = pending()
  vi.mocked(getTasks).mockResolvedValueOnce(response("task")).mockReturnValueOnce(masked.promise)
  const { result, rerender } = renderHook(({ access }) => useScopedTaskList("ws", access, {}), { initialProps: { access: money } })
  await waitFor(() => expect(result.current.tasks).toHaveLength(1))
  rerender({ access: noMoney })
  expect(result.current.tasks).toEqual([])
  await act(async () => masked.resolve(response("task", null)))
  expect(result.current.tasks[0].clientPrice).toBeNull()
})

it("hides rows on access invalidation and never revives an in-flight answer", async () => {
  const delayed = pending()
  vi.mocked(getTasks).mockReturnValue(delayed.promise)
  const { result, rerender } = renderHook(({ access }: { access: MyAccessResponse | null }) => useScopedTaskList("ws", access, {}), { initialProps: { access: money as MyAccessResponse | null } })
  rerender({ access: null })
  await act(async () => delayed.resolve(response("secret")))
  expect(result.current.tasks).toEqual([])
  expect(getTasks).toHaveBeenCalledOnce()
})

it("does not let an earlier refresh replace a newer write, even with identical query parameters", async () => {
  const old = pending(), newest = pending()
  vi.mocked(getTasks).mockReturnValueOnce(old.promise).mockReturnValueOnce(newest.promise)
  const { result } = renderHook(() => useScopedTaskList("ws", money, {}))
  let reload!: Promise<void>
  act(() => { reload = result.current.reload() })
  await act(async () => { newest.resolve(response("renamed")); await reload })
  await act(async () => old.reject(new Error("Old failure")))
  expect(result.current.tasks[0].id).toBe("renamed")
  expect(result.current.error).toBeNull()
})

it("ignores a callback retained by an old workspace mutation and does not reload unchanged permissions", async () => {
  vi.mocked(getTasks).mockResolvedValue(response("task"))
  const { result, rerender } = renderHook(({ workspace, access }) => useScopedTaskList(workspace, access, {}), { initialProps: { workspace: "a", access: money } })
  await waitFor(() => expect(result.current.tasks).toHaveLength(1))
  const oldReload = result.current.reload
  rerender({ workspace: "a", access: structuredClone(money) })
  expect(getTasks).toHaveBeenCalledOnce()
  rerender({ workspace: "b", access: money })
  await waitFor(() => expect(getTasks).toHaveBeenCalledTimes(2))
  await act(async () => oldReload())
  expect(getTasks).toHaveBeenCalledTimes(2)
})

it("also scopes marketplace rows and clears them when the pool closes", async () => {
  vi.mocked(getMarketplaceTasks).mockResolvedValue(response("available"))
  const { result, rerender } = renderHook(({ enabled }) => useScopedTaskList("ws", money, { size: 24 }, { marketplace: true, enabled }), { initialProps: { enabled: true } })
  await waitFor(() => expect(result.current.tasks).toHaveLength(1))
  act(() => result.current.removeTask("available"))
  expect(result.current.tasks).toEqual([])
  rerender({ enabled: false })
  expect(getTasks).not.toHaveBeenCalled()
  expect(result.current.tasks).toEqual([])
})
