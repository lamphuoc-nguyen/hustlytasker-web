import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ShareContentVersion } from "@/lib/api"
import { createGuestIdentity } from "@/lib/api"
import { DecisionDialog, IdentityDialog } from "./guest-review-dialogs"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, createGuestIdentity: vi.fn() }
})

const VERSION = {
  id: "v2",
  versionNumber: 2,
  fileName: "cut.mp4",
  mediaKind: "VIDEO",
  pipelineStatus: "READY",
  reviewState: "PENDING",
  durationMs: 42_000,
  width: 1920,
  height: 1080,
  readyAt: null,
} as unknown as ShareContentVersion

function renderDecision(decision: "APPROVE" | "REQUEST_CHANGES", notesPending = false) {
  render(
    <DecisionDialog
      slug="s"
      version={VERSION}
      decision={decision}
      notesPending={notesPending}
      withIdentity={vi.fn()}
      reidentify={vi.fn()}
      onClose={vi.fn()}
      onDone={vi.fn()}
      onLinkLost={() => false}
    />
  )
}

describe("IdentityDialog", () => {
  it("a name is all it asks for: nothing about an email or a code", async () => {
    const stored = { token: "g-1", name: "Jane", email: "" }
    vi.mocked(createGuestIdentity).mockResolvedValue(stored as never)
    const onIdentified = vi.fn()
    render(<IdentityDialog slug="s" reason="Add your name." onClose={vi.fn()} onIdentified={onIdentified} onLinkLost={() => false} />)

    expect(screen.getAllByRole("textbox")).toHaveLength(1)
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "  Jane " } })
    fireEvent.click(screen.getByRole("button", { name: "Continue" }))

    await waitFor(() => expect(onIdentified).toHaveBeenCalledWith(stored))
    expect(createGuestIdentity).toHaveBeenCalledWith("s", { name: "Jane" })
  })

  it("no name, no going on", async () => {
    render(<IdentityDialog slug="s" reason="Add your name." onClose={vi.fn()} onIdentified={vi.fn()} onLinkLost={() => false} />)

    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled()
  })
})

describe("DecisionDialog — instructions short, the rest behind a (?) (help tips)", () => {
  it("approving: the whole description is in the tip and stays the dialog's accessible description", async () => {
    renderDecision("APPROVE")
    const text = "Let the team know this version is good to go. You can add an optional note."

    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(text)
    expect(screen.getByRole("button", { name: "About approving" })).toHaveAccessibleDescription(text)
    expect(screen.getByText(text, { selector: '[data-slot="dialog-description"]' })).toHaveClass("sr-only")
    // Typing starts in the note, not on the (?).
    await waitFor(() => expect(document.activeElement?.tagName).toBe("TEXTAREA"))
  })

  it("asking for changes: the instruction stays printed, the timecode hint moves to the tip", () => {
    renderDecision("REQUEST_CHANGES")

    expect(screen.getByText("Describe the changes you need.")).toBeVisible()
    expect(screen.getByText("Describe the changes you need.")).not.toHaveClass("sr-only")
    expect(screen.getByRole("button", { name: "About requesting changes" })).toHaveAccessibleDescription(
      "Timecoded comments on the video help too."
    )
  })

  it("with comments waiting: what sending does stays printed, no tip", () => {
    renderDecision("REQUEST_CHANGES", true)

    expect(screen.getByText("Your comments on the video go to the team now. Add anything else below.")).toBeVisible()
    expect(screen.queryByRole("button", { name: "About requesting changes" })).toBeNull()
  })
})
