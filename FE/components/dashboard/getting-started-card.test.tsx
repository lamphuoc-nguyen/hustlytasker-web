import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { OnboardingProgress } from "@/lib/api"
import { useOnboarding } from "@/lib/hooks/use-onboarding"
import GettingStartedCard from "./getting-started-card"

vi.mock("@/lib/hooks/use-onboarding", () => ({ useOnboarding: vi.fn() }))
vi.mock("@/lib/hooks/use-sample-project", () => ({
  useSampleProject: () => ({ busy: false, sampleBrand: null, open: vi.fn() }),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

function givenProgress(progress: Partial<OnboardingProgress>) {
  const full: OnboardingProgress = {
    brand: true,
    deliverable: false,
    clientAccess: false,
    clientFeedback: false,
    brandId: 7,
    taskId: null,
    ...progress,
  }
  const done = [full.brand, full.deliverable, full.clientAccess, full.clientFeedback].filter(Boolean).length
  vi.mocked(useOnboarding).mockReturnValue({
    progress: full,
    done,
    total: 4,
    complete: done === 4,
    open: true,
    setOpen: vi.fn(),
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useOnboarding>)
}

describe("GettingStartedCard — the count printed, explanations behind a (?) (help tips)", () => {
  it("prints the count and puts what the steps lead to behind the title's (?)", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByText("1 of 4 done")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Getting started" })).toHaveAccessibleDescription(
      "From your first brand to your client's first approval."
    )
    expect(screen.getByText("From your first brand to your client's first approval.")).not.toBeVisible()
  })

  it("each step card shows its title and action; its detail is behind its own (?)", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByRole("button", { name: "About Give your client a way in" })).toHaveAccessibleDescription(
      "Share the project: a portal link, or invite them by email."
    )
    expect(screen.getByText("Share the project: a portal link, or invite them by email.")).not.toBeVisible()
    // The next step keeps its action on the card face.
    expect(screen.getByText("Create a task").closest("a")).toHaveAttribute("href", "/dashboard/projects/7")
  })

  it("the upload step's (?) replaces the 'Raw footage vs. deliverables' popover and holds its text", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.queryByRole("button", { name: /Raw footage vs\. deliverables/ })).toBeNull()
    const tip = screen.getByRole("button", { name: "About Upload a deliverable" })
    // The shared copy (where-files-go.tsx), read the same way as on the project's Raw files card.
    expect(tip).toHaveAccessibleDescription(
      /^Upload a cut on a task — it's what the client reviews\. Raw footage goes elsewhere\. Where raw footage and assets go Raw files & assets: The project's own storage/
    )
    expect(tip).toHaveAccessibleDescription(/Links & resources: Drive folders/)
    expect(tip).toHaveAccessibleDescription(/A task's raw footage: The “Add source” link on one task/)
  })

  it("when complete, says so in the title with the closing note in the tip, and no count", () => {
    givenProgress({ deliverable: true, clientAccess: true, clientFeedback: true })
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByRole("heading", { name: "You're set up — first review round done" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Getting started" })).toHaveAccessibleDescription(
      "Every step happened for real. You can close this for good."
    )
    expect(screen.queryByText(/of 4 done/)).toBeNull()
  })
})
