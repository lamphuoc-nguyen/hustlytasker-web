import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { ReviewAssetVersionItem } from "@/lib/api"
import { getReviewClientComments, getReviewComments } from "@/lib/api"
import CompareComments from "@/components/dashboard/review/compare-comments"

vi.mock("@/lib/api", () => ({
  getReviewComments: vi.fn(async () => ({ code: 200, message: "OK", data: [] })),
  getReviewClientComments: vi.fn(async () => ({ code: 200, message: "OK", data: [] })),
}))

function version(id: string, versionNumber: number): ReviewAssetVersionItem {
  return { id, versionNumber, pipelineStatus: "READY" } as ReviewAssetVersionItem
}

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
