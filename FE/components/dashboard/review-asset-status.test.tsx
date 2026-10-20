import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import { getReviewAssetStatusHistory } from "@/lib/api"
import ReviewAssetStatus from "@/components/dashboard/review-asset-status"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getReviewStatusOptions: vi.fn(async () => ({ code: 200, message: "OK", data: [] })),
  getReviewAssetStatusHistory: vi.fn(async () => ({ code: 200, message: "OK", data: [] })),
  setReviewAssetStatus: vi.fn(),
}))

const HELP =
  "Task status moves (and skipped automations), client decisions, status changes and completion for this video, oldest first."

describe("ReviewAssetStatus — the cut's status history dialog", () => {
  it("keeps what the history lists behind the (?) after its title, and still describes the dialog with it", async () => {
    render(
      <ReviewAssetStatus assetId="asset-1" statusId={null} rowVersion={0} members={[]} onSaved={vi.fn()} onConflict={vi.fn()} />
    )
    fireEvent.click(screen.getByRole("button", { name: "Status history" }))

    const dialog = await screen.findByRole("dialog", { name: "Status history" })
    expect(within(dialog).getByRole("button", { name: "About Status history" })).toHaveAccessibleDescription(HELP)
    expect(dialog).toHaveAccessibleDescription(HELP)
    expect(document.querySelector('[data-slot="dialog-description"]')).toHaveClass("sr-only")
    // The empty state is a state line: it stays printed.
    expect(await within(dialog).findByText("Nothing has happened to this video's status yet.")).toBeVisible()
    expect(getReviewAssetStatusHistory).toHaveBeenCalledWith("asset-1")
  })
})
