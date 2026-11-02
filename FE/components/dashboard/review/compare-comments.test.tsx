import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { ReviewAssetVersionItem, ReviewCommentResponse } from "@/lib/api"
import { getReviewClientComments, getReviewComments } from "@/lib/api"
import CompareComments from "@/components/dashboard/review/compare-comments"

vi.mock("@/lib/api", () => ({
  getReviewComments: vi.fn(async () => ({ code: 200, message: "OK", data: [] })),
  getReviewClientComments: vi.fn(async () => ({ code: 200, message: "OK", data: [] })),
}))

function version(id: string, versionNumber: number): ReviewAssetVersionItem {
  return { id, versionNumber, pipelineStatus: "READY" } as ReviewAssetVersionItem
}

describe("CompareComments — going from a note", () => {
  const NOTE = {
    id: "n",
    versionId: "a",
    parentId: null,
    body: "Too long",
    timecodeMs: 3_000,
    durationMs: null,
    createdAt: "2026-10-16T08:00:00Z",
    resolvedAt: null,
  } as ReviewCommentResponse

  afterEach(() => {
    vi.mocked(getReviewComments).mockImplementation(async () => ({ code: 200, message: "OK", data: [] }))
  })

  function renderList() {
    vi.mocked(getReviewComments).mockImplementation(async (id) => ({ code: 200, message: "OK", data: id === "a" ? [NOTE] : [] }))
    const handlers = { onSeek: vi.fn(), onPick: vi.fn(), onOpen: vi.fn(), onLoaded: vi.fn() }
    render(
      <CompareComments
        versions={[version("a", 1), version("b", 2)]}
        leftId="a"
        rightId="b"
        authorName={() => "Someone"}
        {...handlers}
      />
    )
    return handlers
  }

  it("clicking it goes to its moment and tells the page whose note it is", async () => {
    const { onSeek, onPick } = renderList()

    fireEvent.click(await screen.findByRole("button", { name: /Too long/ }))

    expect(onSeek).toHaveBeenCalledWith(3_000)
    expect(onPick).toHaveBeenCalledWith(NOTE)
  })

  it("Open hands it to the normal review, where it can be answered", async () => {
    const { onOpen } = renderList()

    fireEvent.click(await screen.findByRole("button", { name: "Open this note from Someone" }))

    expect(onOpen).toHaveBeenCalledWith(NOTE)
  })

  it("reports what it read, for the timeline", async () => {
    const { onLoaded } = renderList()

    await screen.findByRole("button", { name: /Too long/ })

    expect(onLoaded).toHaveBeenCalledWith([{ comment: NOTE, client: false }])
  })
})

describe("CompareComments — the review panel while two versions are compared", () => {
  it("moves the sync note behind the (?) after Comparing; the scope switch and the empty line stay", async () => {
    render(
      <CompareComments
        versions={[version("a", 1), version("b", 2)]}
        leftId="a"
        rightId="b"
        authorName={() => "Someone"}
        onSeek={vi.fn()}
      />
    )

    expect(await screen.findByText("No comments on these versions.")).toBeVisible()
    expect(getReviewComments).toHaveBeenCalledWith("a")
    expect(getReviewClientComments).toHaveBeenCalledWith("b")
    expect(screen.getByText("Comparing")).toBeVisible()

    const sync = "Approximate sync — within about a tenth of a second, not frame-exact."
    const scope = "Picking whose comments to see changes no approval."
    expect(screen.getByRole("button", { name: "About comparing versions" })).toHaveAccessibleDescription(`${sync} ${scope}`)
    expect(screen.getByText(sync, { exact: false })).not.toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Left (v1)" }))
    expect(screen.getByRole("button", { name: "Left (v1)" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("No comments on this version.")).toBeVisible()
  })
})
