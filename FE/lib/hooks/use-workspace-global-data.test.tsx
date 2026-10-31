import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { getClients, getCommentUnreadCounts, getMyAccess, getProfileMembers, getProjectFolders, getTaskMediaSummary, getWorkspaceMembers, getWorkspaceSettings, type MyAccessResponse, type TaskListItemResponse } from "@/lib/api"
import { ACCESS_DENIED_EVENT } from "@/lib/api/client"
import { getAllProfileTasks } from "@/lib/api/profile-tasks"
import { getProfileFolders, type ProfileFolder } from "@/lib/api/profile-folders"
import { notifyTaskAssigneeSet } from "@/lib/task-events"
import { commonFolderMembers, useWorkspaceGlobalData, type GlobalFolderContext } from "./use-workspace-global-data"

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
  await waitFor(() => expect(getAllProfileTasks).toHaveBeenCalledWith("old", expect.any(Function)))
  rerender({ id: "new" })
  await waitFor(() => expect(result.current.tasks).toHaveLength(2))
  await act(async () => finish([task("old-private", "oct")]))
  expect(result.current.tasks.some(item => item.id === "old-private")).toBe(false)
})
it("offers only assignees who belong to every selected source folder", () => {
  const contexts = [
    { folder: { id: "oct" }, members: [{ userId: "shared" }, { userId: "oct-only" }] },
    { folder: { id: "sep" }, members: [{ userId: "shared" }, { userId: "sep-only" }] },
  ] as GlobalFolderContext[]
  expect(commonFolderMembers(contexts, [task("a", "oct"), task("b", "sep")]).map(member => member.userId)).toEqual(["shared"])
  expect(commonFolderMembers(contexts, [task("a", "missing")])).toEqual([])
})
