import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { ReviewAssetVersionItem } from "@/lib/api"
import ReviewVersionsPopover, { versionStatusText } from "./review-versions-popover"

function version(id: string, versionNumber: number, overrides: Partial<ReviewAssetVersionItem> = {}): ReviewAssetVersionItem {
  return {
    id,
    versionNumber,
    fileName: `cut-v${versionNumber}.mp4`,
    mimeType: "video/mp4",
    sizeBytes: 1,
    pipelineStatus: "READY",
    reviewState: "AWAITING_REVIEW",
    durationMs: 60_000,
    width: 1920,
    height: 1080,
    uploaderId: null,
    commentCount: 0,
    createdAt: "2026-10-01T10:00:00Z",
    readyAt: "2026-10-01T10:01:00Z",
    current: false,
    playbackId: null,
    thumbnailToken: null,
    ...overrides,
  }
}

describe("versionStatusText", () => {
  it.each([
    [{ pipelineStatus: "UPLOADING", reviewState: "DRAFT" }, "Uploading"],
    [{ pipelineStatus: "UPLOADED", reviewState: "DRAFT" }, "Uploaded"],
    [{ pipelineStatus: "PROCESSING", reviewState: "DRAFT" }, "Processing"],
    [{ pipelineStatus: "FAILED", reviewState: "DRAFT" }, "Failed"],
    [{ pipelineStatus: "READY", reviewState: "AWAITING_REVIEW" }, "Ready"],
    [{ pipelineStatus: "READY", reviewState: "DRAFT" }, "Ready"],
    // Only a decision on the client's review link sets these (GuestDecisionServiceImpl → casReviewState).
    [{ pipelineStatus: "READY", reviewState: "CHANGES_REQUESTED" }, "Client requested changes"],
    [{ pipelineStatus: "READY", reviewState: "APPROVED" }, "Client approved"],
  ] as const)("%o reads %s", (v, text) => {
    expect(versionStatusText(v)).toBe(text)
  })
})

describe("ReviewVersionsPopover", () => {
  function open(versions: ReviewAssetVersionItem[]) {
    render(
      <ReviewVersionsPopover
        versions={versions}
        currentNumber={4}
        value="v3"
        onChange={vi.fn()}
        uploaderName={() => null}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /versions$/ }))
    return screen.findByRole("dialog")
  }

  it("shows every version's own status as text, ready ones included", async () => {
    const panel = await open([
      version("v1", 1, { reviewState: "CHANGES_REQUESTED" }),
      version("v2", 2, { reviewState: "APPROVED" }),
      version("v3", 3),
      version("v4", 4, { pipelineStatus: "PROCESSING", reviewState: "DRAFT", current: true }),
      version("v5", 5, { pipelineStatus: "FAILED", reviewState: "DRAFT" }),
    ])
    const rows = within(panel).getAllByRole("listitem")
    const status = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-slot="version-status"]')
    expect(rows.map((row) => status(row)?.textContent)).toEqual([
      "·Failed",
      "·Processing",
      "·Ready",
      "·Client approved",
      "·Client requested changes",
    ])
    for (const row of rows) expect(status(row)).toHaveClass("text-xs")
    expect(status(rows[0])).toHaveClass("text-destructive")
    // A version that can't be opened yet stays readable: not dimmed.
    expect(within(rows[1]).getByRole("button")).toBeDisabled()
    expect(within(rows[1]).getByRole("button").className).not.toMatch(/opacity/)
  })

  it("prints the version number at 12 px", async () => {
    const panel = await open([version("v3", 3, { current: true })])
    const badge = within(panel).getByText("V3")
    expect(badge).toHaveClass("text-xs")
    const small = [...panel.querySelectorAll<HTMLElement>("*")]
      .flatMap((el) => (el.getAttribute("class") ?? "").split(/\s+/))
      .filter((c) => /^text-\[(9|10|11)px\]$/.test(c))
    expect(small).toEqual([])
  })
})
