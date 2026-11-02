import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import ReviewComposer from "./review-composer"

/**
 * CO-08 (WP3.F, E8): the video review composer's "Send comment" is an outline button, never a lime fill, so a video task
 * view keeps one lime fill (its next action), whether or not the note can be sent yet.
 */

function renderComposer(overrides: Partial<React.ComponentProps<typeof ReviewComposer>> = {}) {
  const props: React.ComponentProps<typeof ReviewComposer> = {
    title: "New note",
    anchor: "0:12",
    mode: "timecoded",
    onModeChange: vi.fn(),
    draft: "",
    onDraftChange: vi.fn(),
    placeholder: "Leave a note",
    maxLength: 2000,
    posting: false,
    error: null,
    canSend: false,
    pendingFiles: [],
    attachAccept: "image/*",
    canAttachMore: true,
    onAddFiles: vi.fn(),
    onRemoveFile: vi.fn(),
    audience: "internal",
    onSubmit: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  }
  render(<ReviewComposer {...props} />)
  return props
}

/** Buttons painted with the lime fill (`bg-primary` is the Button default variant's fill). */
const limeButtons = () =>
  [...document.querySelectorAll("button")].filter((button) => button.className.split(/\s+/).includes("bg-primary"))

describe("ReviewComposer — the note's moment", () => {
  it("the moment is a button when it can go somewhere", () => {
    const onAnchorClick = vi.fn()
    renderComposer({ anchor: "0:12", onAnchorClick })

    fireEvent.click(screen.getByRole("button", { name: "0:12" }))

    expect(onAnchorClick).toHaveBeenCalledTimes(1)
  })

  it("offers the playhead's moment only when given one, and uses it on request", () => {
    const onRetarget = vi.fn()
    renderComposer({ anchor: "0:12", retargetLabel: "0:20", onRetarget })

    fireEvent.click(screen.getByRole("button", { name: "Use 0:20" }))

    expect(onRetarget).toHaveBeenCalledTimes(1)
  })

  it("a General note has no moment to move", () => {
    renderComposer({ anchor: "0:12", mode: "general", retargetLabel: "0:20", onRetarget: vi.fn() })

    expect(screen.queryByRole("button", { name: "Use 0:20" })).toBeNull()
    expect(screen.queryByText("0:12")).toBeNull()
  })

  it("Discard shows only when there's something to throw away", () => {
    const onDiscard = vi.fn()
    renderComposer({ onDiscard })
    fireEvent.click(screen.getByRole("button", { name: "Discard" }))
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })

  it("no Discard on an empty note", () => {
    renderComposer()

    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull()
  })

  it("isn't a dialog: an open note must not silence the player's keys", () => {
    renderComposer()

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.getByRole("group", { name: "New note" })).toHaveAttribute("data-review-composer")
  })

  it("Enter sends; Enter while an input method is composing doesn't", () => {
    const props = renderComposer({ canSend: true, draft: "Sửa đoạn này" })
    const box = screen.getByPlaceholderText("Leave a note")

    fireEvent.keyDown(box, { key: "Enter", isComposing: true })
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 })
    expect(props.onSubmit).not.toHaveBeenCalled()

    fireEvent.keyDown(box, { key: "Enter" })
    expect(props.onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe("ReviewComposer — Send comment", () => {
  it("is outline, not lime, while nothing can be sent (disabled)", () => {
    renderComposer({ canSend: false })
    const send = screen.getByRole("button", { name: "Send comment" })
    expect(send).toBeDisabled()
    expect(send).toHaveClass("border-border", "bg-background")
    expect(send).not.toHaveClass("bg-primary")
    expect(limeButtons()).toHaveLength(0)
  })

  it("stays outline once the note can be sent, and sends on click", () => {
    const props = renderComposer({ canSend: true, draft: "Cut the intro shorter" })
    const send = screen.getByRole("button", { name: "Send comment" })
    expect(send).toBeEnabled()
    expect(send).not.toHaveClass("bg-primary")
    expect(limeButtons()).toHaveLength(0)
    fireEvent.click(send)
    expect(props.onSubmit).toHaveBeenCalledTimes(1)
  })

  it("stays outline while the note is being posted", () => {
    renderComposer({ canSend: false, posting: true, draft: "Cut the intro shorter" })
    expect(screen.getByRole("button", { name: "Send comment" })).not.toHaveClass("bg-primary")
    expect(limeButtons()).toHaveLength(0)
  })

  it("on a reply to the client's thread too", () => {
    renderComposer({ canSend: true, draft: "Done", audience: "client", mode: undefined, onModeChange: undefined })
    expect(screen.getByText("Client can see")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Send comment" })).not.toHaveClass("bg-primary")
    expect(limeButtons()).toHaveLength(0)
  })

  it("shows who reads the note at 12 px", () => {
    renderComposer()
    expect(screen.getByText("Internal").closest("span")).toHaveClass("text-xs")
  })

  it("shows the note's time position at 12 px, never 11", () => {
    renderComposer({ anchor: "0:12", mode: "timecoded" })
    const anchor = screen.getByText("0:12")
    expect(anchor).toHaveClass("text-xs", "font-mono")
    expect(anchor).not.toHaveClass("text-[11px]")
  })
})
