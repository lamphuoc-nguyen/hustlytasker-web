import { beforeEach, expect, it, vi } from "vitest"
import { apiFetch } from "./client"
import { getAllProfileTasks, getProfileTasks } from "./profile-tasks"
import type { TaskListItemResponse } from "./types"

vi.mock("./client", () => ({ apiFetch: vi.fn() }))
const page = (ids: string[], number: number, totalPages: number) => ({ code: 200, message: "OK", data: {
  content: ids.map(id => ({ id } as TaskListItemResponse)), number, totalPages, last: number === totalPages - 1,
} })
beforeEach(() => vi.resetAllMocks())

it("loads every page, preserving task identity instead of silently truncating at one page", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(page(Array.from({ length: 500 }, (_, i) => `task-${i}`), 0, 2))
    .mockResolvedValueOnce(page(["task-500", "task-501"], 1, 2))
  const result = await getAllProfileTasks("team")
  expect(result).toHaveLength(502)
  expect(result.at(-1)?.id).toBe("task-501")
  expect(apiFetch).toHaveBeenNthCalledWith(2, "/api/v1/profiles/team/tasks?page=1&size=500")
})
it("asks for open tasks only on every page when told to", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(page(["a"], 0, 2)).mockResolvedValueOnce(page(["b"], 1, 2))
  await getAllProfileTasks("team", () => true, { finished: false })
  expect(apiFetch).toHaveBeenNthCalledWith(1, "/api/v1/profiles/team/tasks?finished=false&page=0&size=500")
  expect(apiFetch).toHaveBeenNthCalledWith(2, "/api/v1/profiles/team/tasks?finished=false&page=1&size=500")
})
it("does not return an old team's rows after navigation cancels a request", async () => {
  let current = true
  vi.mocked(apiFetch).mockImplementationOnce(async () => { current = false; return page(["private"], 0, 1) })
  expect(await getAllProfileTasks("old", () => current)).toEqual([])
})
it("reports an incomplete page rather than presenting a silently incomplete global count", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(page([], 0, 2))
  await expect(getAllProfileTasks("team")).rejects.toThrow("changed while loading")
})
it("sends the finished, search and sort params", async () => {
  vi.mocked(apiFetch).mockResolvedValue(page([], 0, 1))
  await getProfileTasks("team", { finished: true, q: "Reel 2", sort: "updatedAt,desc", size: 100 })
  expect(apiFetch).toHaveBeenCalledWith("/api/v1/profiles/team/tasks?finished=true&q=Reel+2&sort=updatedAt%2Cdesc&size=100")
})
it("encodes team IDs and repeated multi-select filters", async () => {
  vi.mocked(apiFetch).mockResolvedValue(page([], 0, 1))
  await getProfileTasks("team/a", { assigneeIds: ["one", "two"], kinds: ["MEDIA", "DOCUMENT"], page: 2 })
  expect(apiFetch).toHaveBeenCalledWith("/api/v1/profiles/team%2Fa/tasks?assigneeIds=one&assigneeIds=two&kinds=MEDIA&kinds=DOCUMENT&page=2")
})
