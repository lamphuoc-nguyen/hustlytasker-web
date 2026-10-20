import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { PortalTask } from "@/lib/api"
import DeliverableCalendar from "./deliverable-calendar"

const DUE = "Due date: each piece sits on the day it's due."
const SENT = "Sent to you: each piece sits on the day its latest version was sent to you."

function task(overrides: Partial<PortalTask>): PortalTask {
  return {
    id: "t1",
    title: "Main video",
    status: "AWAITING_REVIEW",
    needsYourAction: true,
    deadline: null,
    productLink: null,
    clientFeedback: null,
    clientReviewedAt: null,
    workspaceId: "ws-1",
    clientId: 7,
    deliverable: null,
    ...overrides,
  }
}

describe("DeliverableCalendar — how dates are placed sits behind a (?) (help tips)", () => {
  it("explains both placements in one tip after the date toggle, not as a line under it", () => {
    render(<DeliverableCalendar tasks={[]} onOpen={vi.fn()} />)

    const tip = screen.getByRole("button", { name: "About calendar dates" })
    expect(tip).toHaveAccessibleDescription(`${DUE} ${SENT}`)
    expect(screen.getByText(/^Due date: each piece sits/)).not.toBeVisible()
    // The tip doesn't change with the toggle — it covers both placements.
    fireEvent.click(screen.getByRole("button", { name: "Sent to you" }))
    expect(screen.getByRole("button", { name: "About calendar dates" })).toHaveAccessibleDescription(`${DUE} ${SENT}`)
  })

  it("keeps the count of pieces it can't place printed", () => {
    render(<DeliverableCalendar tasks={[task({ id: "a" }), task({ id: "b" })]} onOpen={vi.fn()} />)

    expect(screen.getByText("2 pieces have no due date and aren't shown.")).toBeVisible()
  })

  it("prints no count line when every piece has a date", () => {
    render(
      <DeliverableCalendar tasks={[task({ deadline: new Date().toISOString() })]} onOpen={vi.fn()} />
    )

    expect(screen.queryByText(/no due date/)).toBeNull()
  })
})
