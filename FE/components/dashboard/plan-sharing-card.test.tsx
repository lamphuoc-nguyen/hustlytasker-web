import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import PlanSharingCard from "./plan-sharing-card"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the card prints its figure ("covers up to N agencies"); the sharing rules
 * sit behind a (?) after its title.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getEntitlements: vi.fn(), addPlanPoolMember: vi.fn(), removePlanPoolMember: vi.fn() }
})

const RULES = "Only agencies you own can be added, and everyone's seats count toward the plan."

describe("PlanSharingCard — help tip", () => {
  it("keeps the figure on the card and the rules in the title's tip", () => {
    render(<PlanSharingCard ownerProfileId="p-1" planLabel="Studio" profilesIncluded={3} otherProfiles={[]} />)
    expect(screen.getByText("Studio covers up to 3 agencies, including this one.")).toBeVisible()
    expect(
      screen.getByRole("button", { name: "About Share this plan with your other agencies" })
    ).toHaveAccessibleDescription(RULES)
    expect(screen.getByText(RULES)).not.toBeVisible()
    expect(screen.getByText("You don't own any other agencies yet.")).toBeVisible()
  })
})
