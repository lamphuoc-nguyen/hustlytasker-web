import { describe, expect, it } from "vitest"
import { render, screen, within } from "@testing-library/react"

import type { ShareContentVersion } from "@/lib/api"
import { CommentsPanel, type GuestNote } from "./guest-comments-panel"

const VIDEO = {
  id: "v1",
  versionNumber: 1,
  fileName: "cut.mp4",
  mediaKind: "VIDEO",
  pipelineStatus: "READY",
  reviewState: "PENDING",
  durationMs: 42_000,
  width: 1920,
  height: 1080,
  commentCount: 0,
  readyAt: null,
} as unknown as ShareContentVersion

function renderPanel(version: ShareContentVersion, allowComments: boolean) {
  const note: GuestNote = {
    key: "v1|root",
    draft: null,
    playheadMs: 0,
    toleranceMs: 50,
    playheadNow: () => 0,
    change: () => {},
    removeReply: () => {},
    retarget: () => {},
    discard: () => {},
    close: () => {},
    hold: () => {},
    goTo: () => {},
    addRange: () => {},
    clearRange: () => {},
    clearDrawing: () => {},
  }
  render(
    <CommentsPanel
      slug="s"
      version={version}
      allowComments={allowComments}
      identity={null}
      threads={[]}
      loaded
      loadError={null}
      note={note}
      activeCommentId={null}
      filter="all"
      onFilterChange={() => {}}
      onOpenNote={() => {}}
      onReply={() => {}}
      onCommentsChange={() => {}}
      onSent={() => {}}
      withIdentity={() => {}}
      reidentify={() => {}}
      onForgetIdentity={() => {}}
      onLinkLost={() => false}
    />
  )
}

describe("Guest review comments — the empty list (WP3.D: the design system's Empty)", () => {
  it("a video the client may comment on: the title, then the one line that says what to do", async () => {
    renderPanel(VIDEO, true)
    const title = await screen.findByText("No comments yet")
    const empty = title.closest('[data-slot="empty"]') as HTMLElement
    expect(empty).not.toBeNull()
    expect(within(empty).getByText("Pause on a moment and leave a note.")).toBeVisible()
  })

  it("a document: the title alone", async () => {
    renderPanel({ ...VIDEO, mediaKind: "PDF" } as ShareContentVersion, true)
    const title = await screen.findByText("No comments yet")
    expect(title.closest('[data-slot="empty"]')).not.toBeNull()
    expect(screen.queryByText("Pause on a moment and leave a note.")).toBeNull()
  })

  it("comments off for this link: says the version has none", async () => {
    renderPanel(VIDEO, false)
    const title = await screen.findByText("No comments on this version.")
    expect(title.closest('[data-slot="empty"]')).not.toBeNull()
  })
})
