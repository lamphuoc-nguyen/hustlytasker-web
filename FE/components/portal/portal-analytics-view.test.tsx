import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import type { PortalTask } from "@/lib/api"
import PortalAnalyticsView from "./portal-analytics-view"

const SCOPE =
  "Counted from the deliveries on this link — their status and dates. Nothing about the team's own work is here: no people, hours or costs."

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
    deliverable: {
      versionNumber: 1,
      sizeBytes: 1000,
      mediaKind: "VIDEO",
      durationMs: null,
      uploadedAt: "2026-10-01T10:00:00",
      playbackId: null,
      thumbnailToken: null,
    },
    ...overrides,
  }
}

describe("PortalAnalyticsView — descriptions behind a (?) (help tips)", () => {
  it("puts what each figure counts behind a (?) after its name, and the scope note behind the first", () => {
    render(<PortalAnalyticsView tasks={[task({})]} projects={[{ id: 7, name: "Northstar" }]} />)

    expect(screen.getByRole("button", { name: "About Delivered to you" })).toHaveAccessibleDescription(
      `Pieces sent for your review so far. ${SCOPE}`
    )
    expect(screen.getByRole("button", { name: "About Awaiting your review" })).toHaveAccessibleDescription(
      "Waiting on your approval or changes."
    )
    expect(screen.getByRole("button", { name: "About Your average response" })).toHaveAccessibleDescription(
      "From a piece reaching you to your decision on it."
    )
    // No longer printed: each sentence only lives in its tip's hidden description.
    // (Two paragraphs share one hidden description, so match the first by pattern.)
    expect(screen.getByText(/^Pieces sent for your review so far\./)).not.toBeVisible()
    expect(screen.getByText("Waiting on your approval or changes.")).not.toBeVisible()
    expect(screen.queryByText(SCOPE, { selector: "p" })).toBeNull()
  })

  it("keeps the state lines printed: nothing waiting, and why there's no average yet", () => {
    render(<PortalAnalyticsView tasks={[]} projects={[]} />)

    expect(screen.getByText("Nothing is waiting on you.")).toBeVisible()
    expect(screen.getByText("Shown once you've decided on a delivery.")).toBeVisible()
    expect(screen.getAllByText("0")).toHaveLength(2)
    expect(screen.getByText("—")).toBeVisible()
  })

  it("shows no state line under a figure that has one to show", () => {
    render(
      <PortalAnalyticsView
        tasks={[task({ status: "APPROVED", needsYourAction: false, clientReviewedAt: "2026-10-03T10:00:00" })]}
        projects={[{ id: 7, name: "Northstar" }]}
      />
    )

    expect(screen.queryByText("Nothing is waiting on you.")).toBeVisible()
    expect(screen.queryByText("Shown once you've decided on a delivery.")).toBeNull()
    expect(screen.getByText("2 days")).toBeVisible()
    expect(screen.getByText("1 of 1 decided")).toBeVisible()
  })
})
