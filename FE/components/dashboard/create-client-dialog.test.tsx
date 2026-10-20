import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import CreateClientDialog from "./create-client-dialog"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the brand type cards print their titles; what each type means sits
 * behind a (?) after the title, kept as the radio's accessible description. A press on the (?) doesn't pick the card.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    createClient: vi.fn(),
    createClientShareLink: vi.fn(),
    setClientBrief: vi.fn(),
    uploadClientLogo: vi.fn(),
  }
})

const CLIENT_HELP = "Your client can review and approve work you share with them."
const INTERNAL_HELP = "For your team only. No external review needed."

function renderDialog() {
  render(<CreateClientDialog open onOpenChange={vi.fn()} workspaceId="ws-1" parent={null} onCreated={vi.fn()} />)
}

describe("CreateClientDialog — brand type cards", () => {
  it("prints the titles; each type's meaning is in its tip and stays the radio's description", async () => {
    renderDialog()
    const client = await screen.findByRole("radio", { name: "Client" })
    const internal = screen.getByRole("radio", { name: "Internal Brand" })
    expect(client).toHaveAccessibleDescription(CLIENT_HELP)
    expect(internal).toHaveAccessibleDescription(INTERNAL_HELP)
    expect(screen.getByRole("button", { name: "About Client" })).toHaveAccessibleDescription(CLIENT_HELP)
    expect(screen.getByRole("button", { name: "About Internal Brand" })).toHaveAccessibleDescription(INTERNAL_HELP)
    expect(screen.getByText(CLIENT_HELP)).not.toBeVisible()
    expect(screen.getByText(INTERNAL_HELP)).not.toBeVisible()
  })

  it("picks a card from its radio, not from its (?)", async () => {
    renderDialog()
    const client = await screen.findByRole("radio", { name: "Client" })
    const internal = screen.getByRole("radio", { name: "Internal Brand" })
    expect(client).toHaveAttribute("aria-checked", "true")

    fireEvent.click(screen.getByRole("button", { name: "About Internal Brand" }))
    expect(internal).toHaveAttribute("aria-checked", "false")

    fireEvent.click(internal)
    expect(internal).toHaveAttribute("aria-checked", "true")
    expect(client).toHaveAttribute("aria-checked", "false")
    // An internal brand has no approver step: the button creates it.
    expect(screen.getByRole("button", { name: /^Create/ })).toBeInTheDocument()
  })
})
