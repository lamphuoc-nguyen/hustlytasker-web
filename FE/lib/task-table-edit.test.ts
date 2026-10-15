import { beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError, updateTask, type TaskListItemResponse } from "@/lib/api"
import { getTaskResources, addTaskResource, type TaskResourceItem } from "@/lib/api/task-resources"
import { appendTaskResource, patchTaskSelection } from "./task-table-edit"
vi.mock("@/lib/api", async original => ({ ...await original<typeof import("@/lib/api")>(), updateTask: vi.fn() }))
vi.mock("@/lib/api/task-resources", () => ({ getTaskResources: vi.fn(), addTaskResource: vi.fn() }))
const a = { id: "a", title: "First", version: 2 } as TaskListItemResponse
const b = { id: "b", title: "Second", version: 7 } as TaskListItemResponse
const reload = vi.fn()
beforeEach(() => { vi.clearAllMocks(); vi.mocked(updateTask).mockResolvedValue({ data: {} } as never) })
describe("task table bulk edits", () => {
  it("updates only notes with each task's own version", async () => {
    expect(await patchTaskSelection([a,b], { notesEn: "<p>New note</p>", notesVi: "" }, reload)).toBeNull()
    expect(vi.mocked(updateTask).mock.calls).toEqual([
      ["a", { notesEn: "<p>New note</p>", notesVi: "", version: 2 }],
      ["b", { notesEn: "<p>New note</p>", notesVi: "", version: 7 }],
    ])
  })
  it("does not retry or overwrite a version conflict, and continues the remaining selection", async () => {
    vi.mocked(updateTask).mockRejectedValueOnce(new ApiError(409,"Conflict",1128))
    const error = await patchTaskSelection([a,b], { managerId: "owner" }, reload)
    expect(error).toContain("Saved 1 of 2 tasks")
    expect(error).toContain("First: Changed by someone else")
    expect(updateTask).toHaveBeenCalledTimes(2)
    expect(reload).toHaveBeenCalledTimes(1)
  })
  it("appends a URL while preserving each task's existing files and other URLs", async () => {
    const existing = [{ slot:"BROLLS",kind:"FILE",resourceFileId:"file-old" }, { slot:"BROLLS",kind:"URL",url:"https://example.com/old" }] as TaskResourceItem[]
    vi.mocked(getTaskResources).mockResolvedValue({ data: existing } as never)
    const item = { slot:"BROLLS",kind:"URL",url:"https://example.com/new" } as const
    expect(await appendTaskResource([a,b],item,reload)).toBeNull()
    expect(vi.mocked(addTaskResource).mock.calls).toEqual([["a",item],["b",item]])
    expect(existing).toHaveLength(2)
  })
  it("does not duplicate an already attached resource on a partial-success retry", async () => {
    const item = { slot:"COLLECT_FILES",kind:"FILE",resourceFileId:"shared-upload" } as const
    vi.mocked(getTaskResources).mockResolvedValueOnce({ data:[{...item,id:"r1"}] } as never).mockResolvedValueOnce({data:[]} as never)
    expect(await appendTaskResource([a,b],item,reload)).toBeNull()
    expect(addTaskResource).toHaveBeenCalledExactlyOnceWith("b",item)
  })
})
