import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import type { ShareContentVersion } from "@/lib/api"
import { getGuestNotificationStatus } from "@/lib/api"
import { DecisionDialog, EmailUpdatesStrip } from "./guest-review-dialogs"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getGuestNotificationStatus: vi.fn() }
})

const IDENTITY = { token: "g-1", name: "Jane", email: "jane@client.test" }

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
  commentCount: 0,
  readyAt: null,
} as unknown as ShareContentVersion

function givenSubscribed(subscribed: boolean) {
  vi.mocked(getGuestNotificationStatus).mockResolvedValue({
    code: 200,
    message: "OK",
    data: { subscribed },
  } as unknown as Awaited<ReturnType<typeof getGuestNotificationStatus>>)
}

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

describe("EmailUpdatesStrip — the state and the step printed, the how in a (?) (help tips)", () => {
  it("subscribed: says updates are on for which address; what they bring is in the tip", async () => {
    givenSubscribed(true)
    render(<EmailUpdatesStrip slug="s" assetId="a" identity={IDENTITY} onLinkLost={() => false} />)

    const tip = await screen.findByRole("button", { name: "About email updates" })
    expect(tip).toHaveAccessibleDescription(
      "You'll get an email at jane@client.test when there's news about this video."
    )
    expect(screen.getByText(/^Email updates are on for/)).toBeVisible()
    expect(screen.getByText("jane@client.test")).toBeVisible()
  })

  it("not subscribed: the step to take stays printed, when the code comes is in the tip", async () => {
    givenSubscribed(false)
    render(<EmailUpdatesStrip slug="s" assetId="a" identity={IDENTITY} onLinkLost={() => false} />)

    const tip = await screen.findByRole("button", { name: "About email updates" })
    expect(tip).toHaveAccessibleDescription(
      "After you approve or request changes we email a code to jane@client.test. Enter it here."
    )
    expect(screen.getByText(/^Want emails about new versions\? Enter the code we send to/)).toBeVisible()
    expect(screen.getByRole("textbox", { name: "Code from the email" })).toBeVisible()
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
