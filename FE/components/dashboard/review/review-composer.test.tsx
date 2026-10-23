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
