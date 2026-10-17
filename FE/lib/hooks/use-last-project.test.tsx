import { act, renderHook } from "@testing-library/react"
import { beforeEach, expect, it } from "vitest"
import { useLastProject } from "./use-last-project"

beforeEach(() => localStorage.clear())

it("keeps the source month, subfolder and view when returning from another section", () => {
  const first = renderHook(useLastProject)
  act(() => first.result.current.remember(34, "delivery", "september", "kanban"))
  expect(first.result.current.path).toBe("/dashboard/projects/34?folder=delivery&folderScope=september&view=kanban")
  first.unmount()
  const reloaded = renderHook(useLastProject)
  expect(reloaded.result.current.projectId).toBe(34)
  expect(reloaded.result.current.path).toBe("/dashboard/projects/34?folder=delivery&folderScope=september&view=kanban")
})

it("accepts existing project bookmarks while rejecting arbitrary routes or query parameters", () => {
  localStorage.setItem("velox-last-project", "/dashboard/projects/34?folder=delivery")
  const legacy = renderHook(useLastProject)
  expect(legacy.result.current.projectId).toBe(34)
  legacy.unmount()
  localStorage.setItem("velox-last-project", "/dashboard/projects/34?redirect=https://example.com")
  const invalid = renderHook(useLastProject)
  expect(invalid.result.current.path).toBeNull()
  invalid.unmount()
  localStorage.setItem("velox-last-project", "https://example.com/dashboard/projects/34")
  expect(renderHook(useLastProject).result.current.path).toBeNull()
})
