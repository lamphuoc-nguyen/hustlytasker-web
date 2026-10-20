import { describe, expect, it, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"

import { getReviewAssetVersions } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewExplorerAssetResponse } from "@/lib/api"
import AssetVersionsDialog from "./asset-versions-dialog"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the versions dialog prints its title and the versions; how the list
// reads and what Split off does sit behind the (?) after the title, and still describe the dialog.

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getReviewAssetVersions: vi.fn() }
})

const ASSET = { id: "a-1", name: "Launch cut.mp4", mediaKind: "VIDEO", versionCount: 1 } as ReviewExplorerAssetResponse
const VERSION = {
  id: "v-1",
  versionNumber: 1,
  fileName: "launch-cut-v1.mp4",
  pipelineStatus: "READY",
  sizeBytes: 1024,
  uploaderId: null,
  commentCount: 0,
  createdAt: "2026-10-18T09:00:00Z",
  current: true,
} as unknown as ReviewAssetVersionItem

const HELP =
  "Newest first. Splitting a version off makes it a separate file in this folder and takes its comments with it."

describe("Asset versions dialog — help tip", () => {
  it("moves the explanation into the title's (?) and keeps it as the dialog's description", async () => {
    vi.mocked(getReviewAssetVersions).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { asset: ASSET, versions: [VERSION] },
    })
    render(<AssetVersionsDialog asset={ASSET} describeError={() => "x"} onClose={vi.fn()} onChanged={vi.fn()} />)
    const dialog = screen.getByRole("dialog")

    expect(await within(dialog).findByText("launch-cut-v1.mp4")).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About versions" })).toHaveAccessibleDescription(HELP)
    expect(dialog).toHaveAccessibleDescription(HELP)
    for (const node of within(dialog).getAllByText(HELP)) expect(node.hidden || node.classList.contains("sr-only")).toBe(true)
  })
})
