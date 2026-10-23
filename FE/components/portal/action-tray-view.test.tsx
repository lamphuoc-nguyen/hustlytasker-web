import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { approveDeliverable, requestChanges, type PortalTask } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import { DEFAULT_PORTAL_APPEARANCE } from "@/lib/portal-appearance"
import { formatPortalDateTime } from "@/lib/portal-format"
import { toast } from "@/components/ui/toast"
import ActionTrayView from "./action-tray-view"

vi.mock("@/lib/hooks/use-portal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-portal")>()
  return { ...actual, usePortal: vi.fn() }
})

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, approveDeliverable: vi.fn(), requestChanges: vi.fn() }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(approveDeliverable).mockReset()
  vi.mocked(requestChanges).mockReset()
})

const RATING_HELP = "Your rating goes to the team. You can rate each piece of work once."

function task(overrides: Partial<PortalTask>): PortalTask {
  return {
    id: "t1",
    title: "Main video",
    status: "AWAITING_REVIEW",
    needsYourAction: true,
    deadline: null,
    productLink: "https://example.test/r/abc",
    clientFeedback: null,
    clientReviewedAt: null,
    workspaceId: "ws-1",
    clientId: 7,
    deliverable: null,
    ...overrides,
  }
}

function givenPortal(tasks: PortalTask[], canApprove = true) {
  vi.mocked(usePortal).mockReturnValue({
    token: "tok",
    tasks,
    invoices: [],
    workspaces: [{ id: "ws-1", name: "October" }],
    periods: [],
    brands: [{ id: 7, name: "Northstar", parentId: null }],
    acceptsRequests: true,
    // No header: no typed welcome to wait for.
    appearance: { ...DEFAULT_PORTAL_APPEARANCE, showProjectHeader: false },
    access: { canComment: true, canApprove },
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof usePortal>)
}

function showList() {
  // The view switch is a SegmentedToggle: radio options since D12 (WP3.F, in the same round), plain buttons before it.
  fireEvent.click(screen.queryByRole("radio", { name: "List" }) ?? screen.getByRole("button", { name: "List" }))
}

describe("ActionTrayView — explanations behind a (?) (help tips)", () => {
  it("an empty tray keeps its headline and New request; how the tray fills is in the tip", () => {
    givenPortal([])
    render(<ActionTrayView />)

    expect(screen.getByText("Nothing has been sent to you for review yet.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About your review tray" })).toHaveAccessibleDescription(
      "Finished work lands here first."
    )
    expect(screen.getByText("Finished work lands here first.")).not.toBeVisible()
    expect(screen.getByRole("button", { name: "New request" })).toBeVisible()
  })

  it("a tray where everything is decided says so, with how it clears in the tip", () => {
    givenPortal([task({ status: "APPROVED", needsYourAction: false })])
    render(<ActionTrayView />)
    showList()

    expect(screen.getByText("Every video is decided.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About your review tray" })).toHaveAccessibleDescription(
      "The tray clears itself as you act."
    )
  })

  it("a view-only link prints that it can view, and who approves sits behind a (?)", () => {
    givenPortal([task({})], false)
    render(<ActionTrayView />)
    showList()

    expect(screen.getByText("Your link can view this.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About view-only links" })).toHaveAccessibleDescription(
      "Approval is up to the team's approver."
    )
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
  })

  it("Request changes keeps the instruction printed, short, and the note field takes the first focus", async () => {
    givenPortal([task({})])
    render(<ActionTrayView />)
    showList()
    fireEvent.click(screen.getByRole("button", { name: "Request changes" }))

    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveAccessibleDescription("Tell the team what to adjust on “Main video”.")
    expect(screen.getByText("Tell the team what to adjust on “Main video”.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Request changes" })).toHaveAccessibleDescription(
      "The more specific the better — this goes straight to the people doing the work."
    )
    await waitFor(() => expect(document.activeElement?.tagName).toBe("TEXTAREA"))
  })

  it("the rating dialog's explanation moves to a (?) and stays its accessible description", async () => {
    givenPortal([task({ status: "APPROVED", needsYourAction: false })])
    render(<ActionTrayView />)
    showList()
    fireEvent.click(screen.getByRole("button", { name: "Rate this work" }))

    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveAccessibleDescription(RATING_HELP)
    expect(screen.getByRole("button", { name: "About rating this work" })).toHaveAccessibleDescription(RATING_HELP)
    // Printed nowhere: the dialog's description is screen-reader only, the tip's is hidden.
    expect(screen.getByText(RATING_HELP, { selector: '[data-slot="dialog-description"]' })).toHaveClass("sr-only")
    expect(screen.getByText(RATING_HELP, { selector: "span[hidden]" })).not.toBeVisible()
    // It opens on the first question's stars, not on the (?) in its title.
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName("1 of 5"))
  })
})

// ─── WP3.G: the client decision trace on the portal ──────────────────────────

const V3 = {
  versionNumber: 3,
  sizeBytes: null,
  mediaKind: "VIDEO",
  durationMs: null,
  uploadedAt: null,
  playbackId: null,
  thumbnailToken: null,
}

describe("ActionTrayView — the decision names the version on the card (B8)", () => {
  it("Approve and Request changes name the card's version, each described by the card's title", () => {
    givenPortal([task({ deliverable: V3 })])
    render(<ActionTrayView />)
    showList()

    const approve = screen.getByRole("button", { name: "Approve V3" })
    const changes = screen.getByRole("button", { name: "Request changes on V3" })
    expect(approve).toHaveAccessibleDescription("Main video")
    expect(changes).toHaveAccessibleDescription("Main video")
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
  })

  it("the Request changes dialog names the version in its title", async () => {
    givenPortal([task({ deliverable: V3 })])
    render(<ActionTrayView />)
    showList()
    fireEvent.click(screen.getByRole("button", { name: "Request changes on V3" }))

    const dialog = await screen.findByRole("dialog", { name: /Request changes on V3/ })
    expect(dialog).toHaveAccessibleDescription("Tell the team what to adjust on “Main video”.")
  })

  it("a delivery with no media (a link-only task) keeps the buttons unnamed", () => {
    givenPortal([task({ deliverable: null })])
    render(<ActionTrayView />)
    showList()

    expect(screen.getByRole("button", { name: "Approve" })).toBeVisible()
    expect(screen.getByRole("button", { name: "Request changes" })).toBeVisible()
  })

  it("approving confirms which version was approved", async () => {
    vi.mocked(approveDeliverable).mockResolvedValue({ code: 200, message: "OK", data: undefined })
    const added = vi.spyOn(toast, "add")
    givenPortal([task({ deliverable: V3 })])
    render(<ActionTrayView />)
    showList()
    fireEvent.click(screen.getByRole("button", { name: "Approve V3" }))

    await waitFor(() => expect(approveDeliverable).toHaveBeenCalledWith("tok", "t1"))
    await waitFor(() =>
      expect(added).toHaveBeenCalledWith(
        expect.objectContaining({ type: "success", title: "Approved V3 of \"Main video\"" })
      )
    )
  })

  it("sending notes confirms which version they are on", async () => {
    vi.mocked(requestChanges).mockResolvedValue({ code: 200, message: "OK", data: undefined })
    const added = vi.spyOn(toast, "add")
    givenPortal([task({ deliverable: V3 })])
    render(<ActionTrayView />)
    showList()
    fireEvent.click(screen.getByRole("button", { name: "Request changes on V3" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "The logo at 0:14 is the old one." } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Send notes" }))

    await waitFor(() =>
      expect(requestChanges).toHaveBeenCalledWith("tok", "t1", { feedback: "The logo at 0:14 is the old one." })
    )
    await waitFor(() =>
      expect(added).toHaveBeenCalledWith(
        expect.objectContaining({ type: "success", title: "Your notes on V3 have been sent" })
      )
    )
  })

  it("keeps one lime button per view: only the first card's Approve is filled", () => {
    givenPortal([
      task({ id: "t1", title: "Main video", deliverable: V3 }),
      task({ id: "t2", title: "Teaser", deliverable: { ...V3, versionNumber: 1 } }),
    ])
    render(<ActionTrayView />)
    showList()

    const first = screen.getByRole("button", { name: "Approve V3" })
    const second = screen.getByRole("button", { name: "Approve V1" })
    expect(first).toHaveClass("bg-primary")
    expect(second).not.toHaveClass("bg-primary")
    expect(second).toHaveClass("bg-background")
    expect(second).toHaveAccessibleDescription("Teaser")
  })

  it("prints the status badge at 12 px", () => {
    givenPortal([task({ deliverable: V3 })])
    render(<ActionTrayView />)
    showList()
    expect(screen.getByText("Waiting on you")).toHaveClass("text-xs")
  })
})

describe("ActionTrayView — 'Your notes' on reviewed work is only this round's portal request (CO-23)", () => {
  const NOTE = "The logo at 0:14 is the old one."
  const AT = "2026-10-08T03:00:00Z"

  it("a portal request still open prints the note with its date", () => {
    givenPortal([task({ status: "CHANGES_REQUESTED", needsYourAction: false, clientFeedback: NOTE, clientReviewedAt: AT })])
    render(<ActionTrayView />)
    showList()

    expect(screen.getByText("Your notes")).toBeVisible()
    expect(screen.getByText(`· ${formatPortalDateTime(AT)}`)).toBeVisible()
    expect(screen.getByText(NOTE)).toBeVisible()
  })

  it("an approved task never prints an earlier round's note under the approval's date", () => {
    // Portal Request changes in round 1, then a new send (time cleared) and a portal Approve (time set again).
    givenPortal([task({ status: "APPROVED", needsYourAction: false, clientFeedback: NOTE, clientReviewedAt: AT })])
    render(<ActionTrayView />)
    showList()

    expect(screen.queryByText("Your notes")).toBeNull()
    expect(screen.queryByText(NOTE)).toBeNull()
  })

  it("a request made on the review link (no portal time) does not print the old portal note", () => {
    givenPortal([task({ status: "CHANGES_REQUESTED", needsYourAction: false, clientFeedback: NOTE, clientReviewedAt: null })])
    render(<ActionTrayView />)
    showList()

    expect(screen.queryByText("Your notes")).toBeNull()
    expect(screen.queryByText(NOTE)).toBeNull()
  })
})
