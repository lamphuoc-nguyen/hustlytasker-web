import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { PortalTask } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import { DEFAULT_PORTAL_APPEARANCE } from "@/lib/portal-appearance"
import ActionTrayView from "./action-tray-view"

vi.mock("@/lib/hooks/use-portal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-portal")>()
  return { ...actual, usePortal: vi.fn() }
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
  fireEvent.click(screen.getByRole("button", { name: "List" }))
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
