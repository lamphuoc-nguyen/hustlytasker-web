import { beforeEach, expect, it, vi } from "vitest"
import { apiFetch } from "./client"
import { getAllProfileTasks, getProfileTasks } from "./profile-tasks"
import type { TaskListItemResponse } from "./types"

vi.mock("./client", () => ({ apiFetch: vi.fn() }))
const page = (ids: string[], number: number, totalPages: number) => ({ code: 200, message: "OK", data: {
  content: ids.map(id => ({ id } as TaskListItemResponse)), number, totalPages, last: number === totalPages - 1,
} })
beforeEach(() => vi.resetAllMocks())

it("loads every page, preserving task identity instead of silently truncating at 200", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(page(Array.from({ length: 200 }, (_, i) => `task-${i}`), 0, 2))
    .mockResolvedValueOnce(page(["task-200", "task-201"], 1, 2))
  const result = await getAllProfileTasks("team")
  expect(result).toHaveLength(202)
  expect(result.at(-1)?.id).toBe("task-201")
  expect(apiFetch).toHaveBeenNthCalledWith(2, "/api/v1/profiles/team/tasks?page=1&size=200")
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
it("encodes team IDs and repeated multi-select filters", async () => {
  vi.mocked(apiFetch).mockResolvedValue(page([], 0, 1))
  await getProfileTasks("team/a", { assigneeIds: ["one", "two"], kinds: ["MEDIA", "DOCUMENT"], page: 2 })
  expect(apiFetch).toHaveBeenCalledWith("/api/v1/profiles/team%2Fa/tasks?assigneeIds=one&assigneeIds=two&kinds=MEDIA&kinds=DOCUMENT&page=2")
})
