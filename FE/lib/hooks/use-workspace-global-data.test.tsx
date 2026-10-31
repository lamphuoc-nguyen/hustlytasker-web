import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { getClients, getCommentUnreadCounts, getMyAccess, getProfileMembers, getProjectFolders, getTaskMediaSummary, getWorkspaceMembers, getWorkspaceSettings, type MyAccessResponse, type TaskListItemResponse } from "@/lib/api"
import { ACCESS_DENIED_EVENT } from "@/lib/api/client"
import { getAllProfileTasks } from "@/lib/api/profile-tasks"
import { getProfileFolders, type ProfileFolder } from "@/lib/api/profile-folders"
import { notifyTaskAssigneeSet, TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { commonFolderMembers, readTaskExtras, useWorkspaceGlobalData, type GlobalFolderContext } from "./use-workspace-global-data"

vi.mock("@/lib/api", () => ({ getClients: vi.fn(), getCommentUnreadCounts: vi.fn(), getMyAccess: vi.fn(), getProfileMembers: vi.fn(), getProjectFolders: vi.fn(), getTaskMediaSummary: vi.fn(), getWorkspaceMembers: vi.fn(), getWorkspaceSettings: vi.fn() }))
vi.mock("@/lib/api/profile-tasks", () => ({ getAllProfileTasks: vi.fn() }))
vi.mock("@/lib/api/profile-folders", () => ({ getProfileFolders: vi.fn() }))
const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })
const task = (id: string, workspaceId: string) => ({ id, workspaceId } as TaskListItemResponse)
const folders = [{ id: "oct", profileId: "team", myRole: "OWNER" }, { id: "sep", profileId: "team", myRole: "MEMBER" }] as ProfileFolder[]
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getProfileFolders).mockResolvedValue(ok(folders))
  vi.mocked(getProfileMembers).mockResolvedValue(ok([]))
  vi.mocked(getAllProfileTasks).mockResolvedValue([task("oct-task", "oct"), task("sep-task", "sep"), task("forbidden", "private")])
  vi.mocked(getMyAccess).mockImplementation(async id => ok({ role: id === "oct" ? "OWNER" : "MEMBER", permissions: {} } as MyAccessResponse))
  vi.mocked(getWorkspaceMembers).mockResolvedValue(ok([]))
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok({ lockStatusForEditors: false } as never))
  vi.mocked(getClients).mockResolvedValue(ok([]))
  vi.mocked(getProjectFolders).mockResolvedValue(ok([]))
  vi.mocked(getTaskMediaSummary).mockResolvedValue([])
  vi.mocked(getCommentUnreadCounts).mockResolvedValue(ok({}))
})

it("combines accessible month folders and enriches each task only in its source folder", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.tasks.map(item => item.id)).toEqual(["oct-task", "sep-task"])
  expect(result.current.contexts.map(context => context.access.role)).toEqual(["OWNER", "MEMBER"])
  expect(getTaskMediaSummary).toHaveBeenCalledWith("oct", ["oct-task"])
  expect(getTaskMediaSummary).toHaveBeenCalledWith("sep", ["sep-task"])
  expect(getMyAccess).not.toHaveBeenCalledWith("private")
})
it("reads again when a task goes to someone a folder's roster doesn't hold, so their name shows", async () => {
  vi.mocked(getWorkspaceMembers).mockImplementation(async id => ok(id === "oct" ? [{ id: "m", userId: "lan", workspaceId: "oct", role: "MEMBER", joinedAt: "" }] : []))
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  expect(getAllProfileTasks).toHaveBeenCalledTimes(1)

  act(() => notifyTaskAssigneeSet("oct", "lan"))
  act(() => notifyTaskAssigneeSet("elsewhere", "minh"))
  expect(getAllProfileTasks).toHaveBeenCalledTimes(1)

  act(() => notifyTaskAssigneeSet("oct", "minh"))
  await waitFor(() => expect(getAllProfileTasks).toHaveBeenCalledTimes(2))
})
it("clears data on access refusal without an infinite retry loop", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  act(() => window.dispatchEvent(new CustomEvent(ACCESS_DENIED_EVENT, { detail: { workspaceId: "sep" } })))
  expect(result.current.tasks).toEqual([])
  expect(result.current.contexts).toEqual([])
  expect(result.current.error).toContain("access changed")
  expect(getAllProfileTasks).toHaveBeenCalledTimes(1)
})
it("keeps existing rows mounted during a routine focus refresh with unchanged access", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  let finish!: (tasks: TaskListItemResponse[]) => void
  vi.mocked(getAllProfileTasks).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  act(() => window.dispatchEvent(new Event("focus")))
  expect(result.current.loading).toBe(false)
  expect(result.current.tasks).toHaveLength(2)
  await act(async () => finish([task("oct-task", "oct"), task("sep-task", "sep")]))
  await waitFor(() => expect(result.current.refreshing).toBe(false))
  expect(result.current.tasks).toHaveLength(2)
})
it("clears stale rows when fresh permissions change before enrichment completes", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  vi.mocked(getMyAccess).mockResolvedValue(ok({ role: "MEMBER", permissions: {} } as MyAccessResponse))
  let finish!: (value: Awaited<ReturnType<typeof getTaskMediaSummary>>) => void
  vi.mocked(getTaskMediaSummary).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  act(() => window.dispatchEvent(new Event("focus")))
  await waitFor(() => expect(result.current.tasks).toEqual([]))
  expect(result.current.loading).toBe(true)
  await act(async () => finish([]))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.contexts.every(context => context.access.role === "MEMBER")).toBe(true)
})
it("fails closed when a folder's access cannot be read", async () => {
  vi.mocked(getMyAccess).mockRejectedValue(new Error("revoked"))
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.tasks).toEqual([])
  expect(result.current.error).toBeTruthy()
})
it("never revives a delayed answer from a previously selected team", async () => {
  let finish!: (tasks: TaskListItemResponse[]) => void
  vi.mocked(getAllProfileTasks).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const { result, rerender } = renderHook(({ id }) => useWorkspaceGlobalData(id), { initialProps: { id: "old" } })
  await waitFor(() => expect(getAllProfileTasks).toHaveBeenCalledWith("old", expect.any(Function), { finished: false }))
  rerender({ id: "new" })
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  await act(async () => finish([task("old-private", "oct")]))
  expect(result.current.tasks.some(item => item.id === "old-private")).toBe(false)
})
it("reads open tasks by default and everything for Project Level View, never showing one as the other", async () => {
  const { result, rerender } = renderHook(({ all }) => useWorkspaceGlobalData("team", { includeFinished: all }), { initialProps: { all: false } })
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  expect(getAllProfileTasks).toHaveBeenLastCalledWith("team", expect.any(Function), { finished: false })
  rerender({ all: true })
  expect(result.current.loading).toBe(true)
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  expect(getAllProfileTasks).toHaveBeenLastCalledWith("team", expect.any(Function), {})
})
it("lets a slow read finish instead of restarting it on focus or the minute timer", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    const { result } = renderHook(() => useWorkspaceGlobalData("team"))
    await waitFor(() => expect(result.current.tasks).toHaveLength(2))
    let finish!: (tasks: TaskListItemResponse[]) => void
    vi.mocked(getAllProfileTasks).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    act(() => window.dispatchEvent(new Event("focus")))
    expect(getAllProfileTasks).toHaveBeenCalledTimes(2)
    act(() => { vi.advanceTimersByTime(180_000) })
    act(() => window.dispatchEvent(new Event("focus")))
    expect(getAllProfileTasks).toHaveBeenCalledTimes(2)
    await act(async () => finish([task("oct-task", "oct")]))
    await waitFor(() => expect(result.current.tasks).toHaveLength(1))
    expect(getAllProfileTasks).toHaveBeenCalledTimes(2)
  } finally { vi.useRealTimers() }
})
it("follows a running read with exactly one more after writes, and answers them when that read ends", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  let finishRunning!: (tasks: TaskListItemResponse[]) => void
  let finishNext!: (tasks: TaskListItemResponse[]) => void
  vi.mocked(getAllProfileTasks)
    .mockReturnValueOnce(new Promise(resolve => { finishRunning = resolve }))
    .mockReturnValueOnce(new Promise(resolve => { finishNext = resolve }))
  act(() => window.dispatchEvent(new Event("focus")))
  let answered = false
  void Promise.all([result.current.reload(), result.current.reload()]).then(() => { answered = true })
  act(() => window.dispatchEvent(new Event(TASKS_CHANGED_EVENT)))
  expect(getAllProfileTasks).toHaveBeenCalledTimes(2)
  await act(async () => finishRunning([task("before-write", "oct")]))
  await waitFor(() => expect(getAllProfileTasks).toHaveBeenCalledTimes(3))
  expect(answered).toBe(false)
  await act(async () => finishNext([task("after-write", "oct")]))
  await waitFor(() => expect(answered).toBe(true))
  expect(result.current.tasks.map(item => item.id)).toEqual(["after-write"])
  expect(getAllProfileTasks).toHaveBeenCalledTimes(3)
})
it("answers a queued reload without reading when the team changes", async () => {
  const { result, rerender } = renderHook(({ id }) => useWorkspaceGlobalData(id), { initialProps: { id: "old" } })
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  vi.mocked(getAllProfileTasks).mockReturnValueOnce(new Promise(() => {}))
  act(() => window.dispatchEvent(new Event("focus")))
  const queued = result.current.reload()
  rerender({ id: "new" })
  await queued
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  expect(vi.mocked(getAllProfileTasks).mock.calls.map(([id]) => id)).toEqual(["old", "old", "new"])
})
it("reads a few folders at a time", async () => {
  vi.mocked(getProfileFolders).mockResolvedValue(ok(Array.from({ length: 10 }, (_, index) => ({ id: `folder-${index}` })) as ProfileFolder[]))
  vi.mocked(getAllProfileTasks).mockResolvedValue([])
  let reading = 0
  let peak = 0
  vi.mocked(getMyAccess).mockImplementation(async () => {
    peak = Math.max(peak, ++reading)
    await new Promise(resolve => setTimeout(resolve))
    reading--
    return ok({ role: "OWNER", permissions: {} } as MyAccessResponse)
  })
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.contexts).toHaveLength(10))
  expect(peak).toBe(4)
})
it("names a folder that failed on the first load and shows the rest, hiding only that folder's tasks", async () => {
  vi.mocked(getWorkspaceSettings).mockImplementation(async id => {
    if (id === "sep") throw new Error("timeout")
    return ok({ lockStatusForEditors: false } as never)
  })
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.error).toBeNull()
  expect(result.current.contexts.map(context => context.folder.id)).toEqual(["oct"])
  expect(result.current.tasks.map(item => item.id)).toEqual(["oct-task"])
  expect(result.current.failedFolders.map(folder => folder.id)).toEqual(["sep"])
})
it("keeps a failed folder's earlier context and tasks on a refresh, then clears the failure", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  const earlier = result.current.contexts[1]
  vi.mocked(getClients).mockImplementation(async id => {
    if (id === "sep") throw new Error("timeout")
    return ok([])
  })
  act(() => window.dispatchEvent(new Event("focus")))
  await waitFor(() => expect(result.current.failedFolders.map(folder => folder.id)).toEqual(["sep"]))
  expect(result.current.tasks).toHaveLength(2)
  expect(result.current.contexts[1]).toBe(earlier)
  vi.mocked(getClients).mockResolvedValue(ok([]))
  act(() => window.dispatchEvent(new Event("focus")))
  await waitFor(() => expect(result.current.failedFolders).toEqual([]))
})
it("adds a recovered folder without clearing the rows on screen", async () => {
  vi.mocked(getWorkspaceSettings).mockImplementation(async id => {
    if (id === "sep") throw new Error("timeout")
    return ok({ lockStatusForEditors: false } as never)
  })
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(1))
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok({ lockStatusForEditors: false } as never))
  let finish!: (value: Awaited<ReturnType<typeof getTaskMediaSummary>>) => void
  vi.mocked(getTaskMediaSummary).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  act(() => window.dispatchEvent(new Event("focus")))
  await waitFor(() => expect(getTaskMediaSummary).toHaveBeenCalledTimes(3))
  expect(result.current.tasks).toHaveLength(1)
  await act(async () => finish([]))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
})
it("keeps the last data when a refresh fails, says so, and recovers on the next read", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  vi.mocked(getAllProfileTasks).mockRejectedValueOnce(new Error("timeout"))
  act(() => window.dispatchEvent(new Event("focus")))
  await waitFor(() => expect(result.current.refreshFailed).toBe(true))
  expect(result.current.tasks).toHaveLength(2)
  expect(result.current.contexts).toHaveLength(2)
  expect(result.current.error).toBeNull()
  vi.mocked(getProfileFolders).mockRejectedValueOnce(new Error("timeout"))
  await act(() => result.current.reload())
  expect(result.current.refreshFailed).toBe(true)
  expect(result.current.tasks).toHaveLength(2)
  await act(() => result.current.reload())
  expect(result.current.refreshFailed).toBe(false)
})
it("keeps the last data when every folder fails on a refresh", async () => {
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  vi.mocked(getMyAccess).mockRejectedValue(new Error("timeout"))
  await act(() => result.current.reload())
  expect(result.current.tasks).toHaveLength(2)
  expect(result.current.failedFolders).toHaveLength(2)
  expect(result.current.error).toBeNull()
})
it("shows an error only when a first load has nothing to show", async () => {
  vi.mocked(getAllProfileTasks).mockRejectedValue(new Error("timeout"))
  const { result } = renderHook(() => useWorkspaceGlobalData("team"))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.error).toBe("Could not load your tasks. Please try again.")
  expect(result.current.refreshFailed).toBe(false)
  vi.mocked(getAllProfileTasks).mockResolvedValue([task("oct-task", "oct")])
  await act(() => result.current.reload())
  expect(result.current.error).toBeNull()
  expect(result.current.tasks).toHaveLength(1)
})
it("reads a task's media and unread count in its own folder, in batches of 100", async () => {
  const tasks = [...Array.from({ length: 101 }, (_, index) => task(`oct-${index}`, "oct")), task("sep-0", "sep")]
  vi.mocked(getTaskMediaSummary).mockImplementation(async (_, ids) => ids.map(taskId => ({ taskId } as never)))
  vi.mocked(getCommentUnreadCounts).mockImplementation(async (id, ids) => ok(id === "sep" ? { [ids[0]]: 3 } : {}))
  const { media, unread } = await readTaskExtras(tasks)
  expect(Object.keys(media)).toHaveLength(102)
  expect(unread).toEqual({ "sep-0": 3 })
  expect(getTaskMediaSummary).toHaveBeenCalledTimes(3)
  expect(getCommentUnreadCounts).toHaveBeenCalledWith("sep", ["sep-0"])
})
it("offers only assignees who belong to every selected source folder", () => {
  const contexts = [
    { folder: { id: "oct" }, members: [{ userId: "shared" }, { userId: "oct-only" }] },
    { folder: { id: "sep" }, members: [{ userId: "shared" }, { userId: "sep-only" }] },
  ] as GlobalFolderContext[]
  expect(commonFolderMembers(contexts, [task("a", "oct"), task("b", "sep")]).map(member => member.userId)).toEqual(["shared"])
  expect(commonFolderMembers(contexts, [task("a", "missing")])).toEqual([])
})
