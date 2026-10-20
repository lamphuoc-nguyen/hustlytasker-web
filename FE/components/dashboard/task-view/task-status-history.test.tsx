import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import { StatusHistorySection } from "@/components/dashboard/task-view/task-status-history"

describe("Status history (spec §14) — the player's History tab block", () => {
  it("keeps the heading and the empty headline; their explanations wait behind a (?) each", () => {
    render(<StatusHistorySection rows={[]} loading={false} error={null} onRetry={() => {}} />)

    expect(screen.getByRole("heading", { name: "Status history" })).toBeVisible()
    const about = "Every move of the task and every automation that was skipped, newest first. Vietnam time."
    expect(screen.getByRole("button", { name: "About Status history" })).toHaveAccessibleDescription(about)
    expect(screen.getByText(about)).not.toBeVisible()

    expect(screen.getByText("No status changes yet")).toBeVisible()
    const empty =
      "Every move of this task — by a person or an automation, and every automation that was skipped — shows up here."
    expect(screen.getByRole("button", { name: "About status changes" })).toHaveAccessibleDescription(empty)
    expect(screen.getByText(empty)).not.toBeVisible()
  })

  it("an error stays printed with its Retry", () => {
    render(<StatusHistorySection rows={[]} loading={false} error="Couldn't load the status history." onRetry={() => {}} />)
    expect(screen.getByText("Couldn't load the status history.")).toBeVisible()
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible()
  })
})
