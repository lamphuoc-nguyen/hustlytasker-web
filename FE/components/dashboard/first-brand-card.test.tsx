import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import FirstBrandCard from "./first-brand-card"

const openSample = vi.fn()

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ reload: vi.fn() }) }))
vi.mock("@/lib/hooks/use-sample-project", () => ({
  useSampleProject: () => ({ busy: false, sampleBrand: null, open: openSample }),
}))
vi.mock("@/components/dashboard/create-client-dialog", () => ({ default: () => null }))

describe("FirstBrandCard — descriptions behind a (?) (help tips)", () => {
  it("puts what a brand is behind a (?) after the heading", () => {
    render(<FirstBrandCard workspaceId="ws-1" />)
    const text = "Everything — projects, tasks, reviews — lives under a brand. Start with the one you're working on now."

    expect(screen.getByRole("heading", { name: "Create your first brand" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About brands" })).toHaveAccessibleDescription(text)
    expect(screen.getByText(text)).not.toBeVisible()
  })

  it("keeps the sample prompt and its button, with what the sample holds in a tip that doesn't open it", () => {
    render(<FirstBrandCard workspaceId="ws-1" />)
    const text = "A campaign with media, a document and a parent deliverable. Remove it whenever you like."

    expect(screen.getByText("Not sure how to set it up?")).toBeVisible()
    expect(screen.getByRole("button", { name: "Explore a sample project" })).toBeVisible()
    const tip = screen.getByRole("button", { name: "About the sample project" })
    expect(tip).toHaveAccessibleDescription(text)
    expect(screen.getByText(text)).not.toBeVisible()
    fireEvent.pointerDown(tip, { pointerType: "touch" })
    fireEvent.click(tip)
    expect(openSample).not.toHaveBeenCalled()
  })

  it("shows each step by name, its detail behind the step's own (?)", () => {
    render(<FirstBrandCard workspaceId="ws-1" />)

    expect(screen.getByText("Add a project")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Add a project" })).toHaveAccessibleDescription(
      "A campaign or project under the brand, from the tree on the left."
    )
    expect(screen.getByText("A campaign or project under the brand, from the tree on the left.")).not.toBeVisible()
    expect(screen.getAllByRole("button", { name: /^About (Create a brand|Add a project|Create the first task|Share with your client)$/ })).toHaveLength(4)
  })
})
