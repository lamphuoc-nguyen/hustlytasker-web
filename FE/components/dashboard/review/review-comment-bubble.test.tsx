import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { ReviewCommentResponse } from "@/lib/api"
import { CommentBubble, type CommentActions } from "./review-comment-bubble"

function comment(overrides: Partial<ReviewCommentResponse> = {}): ReviewCommentResponse {
  return {
    id: "c1",
    versionId: "v1",
    parentId: null,
    body: "Logo too small",
    timecodeMs: null,
    durationMs: null,
    pageNumber: null,
    annotation: null,
    internal: true,
    authorId: "u-sup",
    guestName: null,
    resolvedAt: null,
    resolvedById: null,
    editedAt: null,
    createdAt: "2026-10-02T10:00:00Z",
    attachments: [],
    reactions: [],
    ...overrides,
  }
}

function actions(overrides: Partial<CommentActions> = {}): CommentActions {
  return {
    busy: false,
    canEdit: false,
    canDelete: false,
    canResolve: false,
    hasReplies: false,
    editing: false,
    editDraft: "",
    confirmingDelete: false,
    onEditDraftChange: vi.fn(),
    onStartEdit: vi.fn(),
    onSubmitEdit: vi.fn(),
    onCancelEdit: vi.fn(),
    onAskDelete: vi.fn(),
    onCancelDelete: vi.fn(),
    onDelete: vi.fn(),
    onToggleResolved: vi.fn(),
    onReact: vi.fn(),
    ...overrides,
  }
}

function renderBubble(props: Partial<React.ComponentProps<typeof CommentBubble>> = {}) {
  const onSeek = vi.fn()
  const utils = render(
    <CommentBubble
      comment={comment()}
      authorName="Linh"
      isOwn={false}
      onSeek={onSeek}
      actions={actions()}
      {...props}
    />
  )
  return { ...utils, onSeek, article: screen.getByRole("article", { name: `Comment by ${props.authorName ?? "Linh"}` }) }
}

function slot(root: HTMLElement, name: string) {
  return root.querySelector<HTMLElement>(`[data-slot="${name}"]`)
}

/** Every font-size class under the element — none may be below 12 px (text-xs). */
function smallText(root: HTMLElement): string[] {
  return [root, ...root.querySelectorAll<HTMLElement>("*")]
    .flatMap((el) => (el.getAttribute("class") ?? "").split(/\s+/))
    .filter((c) => /^text-\[(9|10|11)px\]$/.test(c))
}

describe("CommentBubble — who wrote it, as words", () => {
  it('tags the viewer\'s own note "You" in the NavLink tone at 12 px, not "(you)"', () => {
    const { article } = renderBubble({ isOwn: true })
    const tag = slot(article, "you-tag")!
    expect(tag).toHaveTextContent(/^You$/)
    expect(tag).toHaveClass("text-xs", "bg-primary/10", "text-primary-ink")
    expect(article).not.toHaveTextContent("(you)")
  })

  it("marks a client's note with the Client source chip: icon and word, neutral, 12 px", () => {
    const { article } = renderBubble({
      comment: comment({ guestName: "Mai", authorId: null, internal: false }),
      authorName: "Mai",
      isClient: true,
    })
    const chip = slot(article, "source-chip")!
    expect(chip).toHaveAttribute("data-source", "client")
    expect(chip).toHaveTextContent(/^Client$/)
    expect(chip).toHaveClass("text-xs", "border-border", "text-foreground")
    expect(chip.className).not.toMatch(/amber/)
    expect(chip.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
  })

  it('says "Internal" in words on the team\'s staff-only note, not only with a lock', () => {
    const { article } = renderBubble({ comment: comment({ internal: true }) })
    const chip = slot(article, "source-chip")!
    expect(chip).toHaveAttribute("data-source", "internal")
    expect(within(article).getByText("Internal")).toBeVisible()
  })

  it("gives a client's decision note (stored internal) the Client chip only", () => {
    const { article } = renderBubble({
      comment: comment({ guestName: "Mai", authorId: null, internal: true }),
      authorName: "Mai",
      isClient: true,
    })
    expect(article.querySelectorAll('[data-slot="source-chip"]')).toHaveLength(1)
    expect(slot(article, "source-chip")).toHaveAttribute("data-source", "client")
    expect(within(article).queryByText("Internal")).not.toBeInTheDocument()
  })

  it("adds no source chip to a staff reply in the client's thread (public, as before)", () => {
    const { article } = renderBubble({ comment: comment({ internal: false, parentId: "root" }) })
    expect(slot(article, "source-chip")).toBeNull()
  })
})

describe("CommentBubble — the moment, as a 12 px chip", () => {
  it("jumps to a note's moment from its timecode chip", () => {
    const { article, onSeek } = renderBubble({ comment: comment({ timecodeMs: 12_000 }) })
    const chip = within(article).getByRole("button", { name: "Go to 0:12" })
    expect(chip).toHaveAttribute("data-slot", "timecode-chip")
    expect(chip).toHaveClass("text-xs", "font-mono")
    fireEvent.click(chip)
    expect(onSeek).toHaveBeenCalledWith(12_000)
  })

  it("shows a range note's start, end and length", () => {
    const { article } = renderBubble({ comment: comment({ timecodeMs: 6_100, durationMs: 5_400 }) })
    expect(within(article).getByRole("button", { name: "Go to 0:06.1 – 0:11.5 (5.4 s)" })).toBeVisible()
  })

  it("opens a document note's page from its page chip, and shows the page as text when the page can't open it", () => {
    const onGoToPage = vi.fn()
    const { article } = renderBubble({ comment: comment({ pageNumber: 3 }), onGoToPage })
    fireEvent.click(within(article).getByRole("button", { name: "Go to page 3" }))
    expect(onGoToPage).toHaveBeenCalledWith(3)
  })

  it("prints the page without a button when there is nothing to open it", () => {
    const { article } = renderBubble({ comment: comment({ pageNumber: 3 }) })
    expect(within(article).queryByRole("button", { name: /page 3/i })).not.toBeInTheDocument()
    expect(slot(article, "timecode-chip")).toHaveTextContent(/^Page 3$/)
  })
})

describe("CommentBubble — editing", () => {
  it("Escape cancels an edit, and goes no further: the task view stays open", () => {
    const onCancelEdit = vi.fn()
    const behind = vi.fn()
    window.addEventListener("keydown", behind)
    renderBubble({ actions: actions({ editing: true, editDraft: "Logo", onCancelEdit }) })

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Edit comment" }), { key: "Escape" })
    window.removeEventListener("keydown", behind)

    expect(onCancelEdit).toHaveBeenCalledOnce()
    expect(behind).not.toHaveBeenCalled()
  })

  it("Escape that ends an input method's word leaves the edit open", () => {
    const onCancelEdit = vi.fn()
    renderBubble({ actions: actions({ editing: true, editDraft: "Logo", onCancelEdit }) })

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Edit comment" }), { key: "Escape", isComposing: true })

    expect(onCancelEdit).not.toHaveBeenCalled()
  })
})

describe("CommentBubble — type floor", () => {
  it("has no cue below 12 px", () => {
    const { article } = renderBubble({
      isOwn: true,
      comment: comment({
        timecodeMs: 1_000,
        reactions: [{ emoji: "👍", count: 2, reactedByMe: false }],
      }),
      onShowDrawing: vi.fn(),
    })
    expect(within(article).getByRole("button", { name: /Drawing/ })).toHaveClass("text-xs")
    expect(smallText(article)).toEqual([])
  })
})
