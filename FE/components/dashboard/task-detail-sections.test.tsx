import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { TagCategoryResponse, TaskMediaOutput, TaskResponse } from "@/lib/api"
import { getMyTags, getTaskMediaSummary, getTaskTags } from "@/lib/api"
import TaskOutputsSection from "@/components/dashboard/task-outputs-section"
import TaskResourceLinks from "@/components/dashboard/task-resource-links"
import TaskTagsSection from "@/components/dashboard/task-tags-section"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getTaskMediaSummary: vi.fn(),
  getTaskTags: vi.fn(),
  getMyTags: vi.fn(),
  bulkUpdateTasks: vi.fn(),
  setTaskTags: vi.fn(),
}))

function ok<T>(data: T) {
  return { code: 200, message: "OK", data }
}

function output(assetId: string, name: string): TaskMediaOutput {
  return {
    assetId,
    name,
    mediaKind: "VIDEO",
    versionNumber: 1,
    playbackId: null,
    thumbnailToken: null,
    durationMs: 30_000,
    openFeedbackCount: 0,
  } as TaskMediaOutput
}

describe("Task detail — section cards keep their description behind the title's (?)", () => {
  it("outputs: the count is the title, the (?) says how outputs relate", async () => {
    vi.mocked(getTaskMediaSummary).mockResolvedValue([
      { taskId: "task-1", outputs: [output("a", "Main video"), output("b", "Opening clip")] },
    ] as Awaited<ReturnType<typeof getTaskMediaSummary>>)
    render(<TaskOutputsSection taskId="task-1" workspaceId="ws-1" taskType="Reel" />)

    expect(await screen.findByRole("heading", { name: "2 outputs" })).toBeVisible()
    const help = "Each output has its own versions and review. They share this task's footage links."
    expect(screen.getByRole("button", { name: "About outputs" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
    expect(screen.getAllByRole("link", { name: "Open output" })).toHaveLength(2)
  })

  it("resources: the (?) after the title says where the project's own resources are", () => {
    const task = { id: "task-1", workspaceId: "ws-1", version: 1, resources: null, references: null } as TaskResponse
    render(<TaskResourceLinks task={task} canEdit onSaved={vi.fn()} />)

    expect(screen.getByRole("heading", { name: "Resources for this video" })).toBeVisible()
    const help = "Shared project resources remain available above the task list."
    expect(screen.getByRole("button", { name: "About Resources for this video" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
    expect(screen.getByRole("button", { name: "Edit Raw footage" })).toBeVisible()
  })

  it("tags: the editor's description moves behind the (?) and stays the dialog's description; the save warning stays", async () => {
    const mine: TagCategoryResponse = { id: "t-mine", name: "Urgent" } as TagCategoryResponse
    const theirs: TagCategoryResponse = { id: "t-theirs", name: "Brand A" } as TagCategoryResponse
    vi.mocked(getTaskTags).mockResolvedValue(ok([theirs]) as Awaited<ReturnType<typeof getTaskTags>>)
    vi.mocked(getMyTags).mockResolvedValue(ok([mine]) as Awaited<ReturnType<typeof getMyTags>>)
    render(<TaskTagsSection taskId="task-1" workspaceId="ws-1" canEdit />)

    fireEvent.click(await screen.findByRole("button", { name: "Edit tags" }))
    const dialog = await screen.findByRole("dialog", { name: "Tags" })
    const help =
      "Tick the tags for this task. Each Owner and Supervisor has their own tags, up to 15 across all their folders. You can only add your own tags."
    expect(within(dialog).getByRole("button", { name: "About Tags" })).toHaveAccessibleDescription(help)
    expect(dialog).toHaveAccessibleDescription(help)
    expect(document.querySelector('[data-slot="dialog-description"]')).toHaveClass("sr-only")

    // What saving will do to the other admin's tag stays printed, in one line; the why is in the (?).
    expect(
      await within(dialog).findByText("“Brand A” was added by another Owner or Supervisor and will come off this task when you save.")
    ).toBeVisible()
    expect(within(dialog).getByRole("checkbox")).toBeVisible()
  })
})
