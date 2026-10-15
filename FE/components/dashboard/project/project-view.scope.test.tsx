import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactElement } from "react"

import { bulkSetTaskFolder, createTask, createTaskBatch, getTask } from "@/lib/api"
import type { ApiResponse } from "@/lib/api"
import { createTasksInScope } from "@/components/dashboard/create-task/new-task-menu"
import { leaveFolderHref, projectViewHref, requestedProjectView } from "@/components/dashboard/project/project-scope"
import ProjectPage from "@/app/(dashboard)/dashboard/projects/[clientId]/page"

// Video review R1 (V08) — a subfolder is the page's task SCOPE, whatever the view: List / Kanban / Folders keep it, a
// reload or Back reopens it, only "Back to project" leaves it, and a task created there is filed by the create itself.

vi.mock("@/components/dashboard/project/project-view", () => ({ default: () => null }))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    createTask: vi.fn(),
    createTaskBatch: vi.fn(),
    getTask: vi.fn(),
    bulkSetTaskFolder: vi.fn(),
    setTaskTags: vi.fn(),
  }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const BASE = "https://velox.test/dashboard/projects/427"

describe("project address — the subfolder is kept across views (V08)", () => {
  it("switching List / Kanban / Folders keeps ?folder=", () => {
    const inFolder = `${BASE}?view=folders&folder=f-x`
    expect(projectViewHref(inFolder, "list")).toBe("/dashboard/projects/427?view=list&folder=f-x")
    expect(projectViewHref(`${BASE}?folder=f-x&view=list`, "kanban")).toBe("/dashboard/projects/427?folder=f-x&view=kanban")
    expect(projectViewHref(`${BASE}?folder=f-x&view=kanban`, "folders")).toBe(
      "/dashboard/projects/427?folder=f-x&view=folders"
    )
    // Other parameters stay too (an open task, the discussion dock).
    expect(projectViewHref(`${BASE}?folder=f-x&task=t-1`, "kanban")).toBe(
      "/dashboard/projects/427?folder=f-x&task=t-1&view=kanban"
    )
  })

  it("'Back to project' drops only the folder — the view stays", () => {
    expect(leaveFolderHref(`${BASE}?folder=f-x&view=kanban`)).toBe("/dashboard/projects/427?view=kanban")
    expect(leaveFolderHref(`${BASE}?view=folders&folder=f-x`)).toBe("/dashboard/projects/427?view=folders")
    expect(leaveFolderHref(`${BASE}?folder=f-x`)).toBe("/dashboard/projects/427")
  })

  it("reads all six page views from the address", () => {
    expect(requestedProjectView("list")).toBe("list")
    expect(requestedProjectView("kanban")).toBe("kanban")
    expect(requestedProjectView("folders")).toBe("folders")
    expect(requestedProjectView("calendar")).toBe("calendar")
    expect(requestedProjectView("workload")).toBe("workload")
    expect(requestedProjectView("analytics")).toBe("analytics")
    expect(requestedProjectView("unknown")).toBeUndefined()
    expect(requestedProjectView(null)).toBeUndefined()
  })
})

describe("project route — reload / Back reopen the same subfolder in the same view (V08)", () => {
  async function routeProps(query: Record<string, string>) {
    const element = (await ProjectPage({
      params: Promise.resolve({ clientId: "427" }),
      searchParams: Promise.resolve(query),
    })) as ReactElement<Record<string, unknown>>
    return element.props
  }

  it("a subfolder on the board stays a board in that subfolder", async () => {
    const props = await routeProps({ folder: "f-x", view: "kanban" })
    expect(props).toMatchObject({ clientId: 427, folderId: "f-x", folderView: false, initialView: "kanban" })
  })

  it("a folder alone no longer forces the Folders view", async () => {
    const props = await routeProps({ folder: "f-x" })
    expect(props).toMatchObject({ folderId: "f-x", folderView: false })
    expect(props.initialView).toBeUndefined()
  })

  it("the tree's folder link still opens the Folders view of that folder", async () => {
    const props = await routeProps({ view: "folders", folder: "f-x" })
    expect(props).toMatchObject({ folderId: "f-x", folderView: true })
  })

  it("the project itself has no folder", async () => {
    const props = await routeProps({ view: "list" })
    expect(props).toMatchObject({ folderId: null, folderView: false, initialView: "list" })
  })
})

describe("createTasksInScope — a task made in a subfolder is filed by the create itself (V08)", () => {
  beforeEach(() => {
    vi.mocked(createTask).mockReset()
    vi.mocked(createTaskBatch).mockReset()
    vi.mocked(getTask).mockReset()
    vi.mocked(bulkSetTaskFolder).mockReset()
  })

  it("one task: projectFolderId is in the create request, with no follow-up filing call", async () => {
    vi.mocked(createTask).mockResolvedValue(ok({ id: "t-1" }) as never)
    const result = await createTasksInScope("ws-1", { clientId: 427, folderId: "f-x" }, {
      kind: "MEDIA",
      titles: ["Untitled task"],
    })

    expect(result).toEqual({ ids: ["t-1"], warning: undefined })
    expect(createTask).toHaveBeenCalledWith("ws-1", expect.objectContaining({ clientId: 427, projectFolderId: "f-x" }))
    expect(getTask).not.toHaveBeenCalled()
    expect(bulkSetTaskFolder).not.toHaveBeenCalled()
  })

  it("several tasks: every batch row carries the folder", async () => {
    vi.mocked(createTaskBatch).mockResolvedValue(ok({ count: 2, taskIds: ["t-1", "t-2"], skipped: [] }))
    await createTasksInScope("ws-1", { clientId: 427, folderId: "f-x" }, { kind: "MEDIA", titles: ["A", "B"] })

    const rows = vi.mocked(createTaskBatch).mock.calls[0][1].rows
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => row.projectFolderId === "f-x")).toBe(true)
    expect(bulkSetTaskFolder).not.toHaveBeenCalled()
  })

  it("the project's top level sends no folder", async () => {
    vi.mocked(createTask).mockResolvedValue(ok({ id: "t-1" }) as never)
    await createTasksInScope("ws-1", { clientId: 427, folderId: null }, { kind: "MEDIA", titles: ["Top"] })
    expect(vi.mocked(createTask).mock.calls[0][1].projectFolderId).toBeUndefined()
  })

  it("a refused folder (another project's) is an error, not a task at the top level", async () => {
    const { ApiError } = await import("@/lib/api")
    vi.mocked(createTask).mockRejectedValue(new ApiError(400, "Task không thuộc project của thư mục này", 1366))
    const result = await createTasksInScope("ws-1", { clientId: 427, folderId: "f-other" }, {
      kind: "MEDIA",
      titles: ["Wrong folder"],
    })
    expect(result).toHaveProperty("error")
    expect(bulkSetTaskFolder).not.toHaveBeenCalled()
  })
})
