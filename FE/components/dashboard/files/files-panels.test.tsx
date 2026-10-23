import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"

import type { ReviewTrashItemResponse } from "@/lib/api"
import { MoveDialog, RECENTLY_DELETED_HELP, RecentlyDeletedList } from "./files-panels"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Storage's panels print names, states and instructions; the sentences
// that explain how something works sit behind a (?) — Recently Deleted's restore rule moves to the page title's (?)
// (files-view), so the list itself no longer prints it.

const ITEM: ReviewTrashItemResponse = {
  type: "ASSET",
  id: "a-1",
  name: "Cut v3.mp4",
  parentId: "f-1",
  parentAlive: true,
  path: "Brand / Launch",
  deletedAt: "2026-10-18T09:00:00Z",
  deletedById: "u-1",
  deleteBatchId: "b-1",
}

describe("Recently deleted list", () => {
  it("lists what can be restored without the banner above it", () => {
    render(
      <RecentlyDeletedList
        items={[ITEM]}
        error={null}
        hasMore={false}
        loadingMore={false}
        restoringId={null}
        onRestore={vi.fn()}
        onLoadMore={vi.fn()}
        onRetry={vi.fn()}
      />
    )
    expect(screen.getByText("Cut v3.mp4")).toBeVisible()
    expect(screen.getByRole("button", { name: "Restore" })).toBeVisible()
    expect(screen.queryByText(RECENTLY_DELETED_HELP)).not.toBeInTheDocument()
  })

  it("keeps the restore rule word for word, for the page title's (?)", () => {
    expect(RECENTLY_DELETED_HELP).toBe(
      "Restoring an item also brings back everything deleted along with it, under its own id — so links and tasks that pointed at it still do."
    )
  })
})

describe("Copy / Move dialog", () => {
  const item = { type: "ASSET" as const, id: "a-1", name: "Cut v3.mp4", containerId: null }

  it("copy: the instruction stays printed; why nothing is uploaded again is the title's (?)", async () => {
    render(
      <MoveDialog mode="copy" item={item} rootFolderId={null} folderOrder={[]} childIds={new Map()} onClose={vi.fn()} onMove={vi.fn()} />
    )
    const dialog = screen.getByRole("dialog")
    const why = "It uses the same media, so nothing is uploaded again."

    expect(within(dialog).getByText("Choose where the copy goes.")).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About copying" })).toHaveAccessibleDescription(why)
    expect(dialog).toHaveAccessibleDescription(`Choose where the copy goes. ${why}`)
    for (const node of within(dialog).getAllByText(why)) expect(node.hidden || node.classList.contains("sr-only")).toBe(true)
    // It opens on the first folder it can take, not on the (?) in its title.
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Assets" })).toHaveFocus())
  })

  it("move: just the instruction, no (?)", () => {
    render(
      <MoveDialog item={{ ...item, containerId: "f-1" }} rootFolderId={null} folderOrder={[]} childIds={new Map()} onClose={vi.fn()} onMove={vi.fn()} />
    )
    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByText("Choose a destination folder.")).toBeVisible()
    expect(within(dialog).queryByRole("button", { name: /^About/ })).not.toBeInTheDocument()
  })
})
