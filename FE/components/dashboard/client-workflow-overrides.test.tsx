import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ClientResponse } from "@/lib/api"
import ClientWorkflowOverrides from "./client-workflow-overrides"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the brand's override rules print their titles and switches; what each
 * rule does sits behind a (?) after its title, and the switch keeps it as its accessible description.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, setClientRequireLinkPassword: vi.fn() }
})

const CLIENT = { id: 7, name: "Northwind", requireLinkPassword: false } as unknown as ClientResponse

const PASSWORD_ON =
  "On — a portal or review link for this brand only opens once it has a password, and an existing one can't be removed."
const PASSWORD_OFF = "Off — links for this brand open without one. Setting a password stays available per link."
const REVIEW_WINDOW =
  "Nothing closes or approves a client review on a timer, so there's no window to set. Work waits for the client until someone on your team acts."
const REMINDER =
  "Needs the window above. Clients aren't sent reminders today — the only deadline reminder goes to the editor assigned to a task."

function renderOverrides() {
  render(<ClientWorkflowOverrides workspaceId="ws-1" client={CLIENT} canEdit onClientChange={vi.fn()} />)
}

describe("ClientWorkflowOverrides — help tips", () => {
  it("puts the section's scope and the locked-rules note in the heading's tip; a short state line stays", () => {
    renderOverrides()
    const tip = screen.getByRole("button", { name: "About Client workflow overrides" })
    expect(tip).toHaveAccessibleDescription(expect.stringContaining("Rules for Northwind only."))
    expect(tip).toHaveAccessibleDescription(
      expect.stringContaining(
        "Locked rules aren't built yet, so nothing is saved for them. The folder's review rules live in Folder settings; these override nothing there."
      )
    )
    expect(screen.getByText("Rules for Northwind only.", { exact: false })).not.toBeVisible()
    expect(screen.getByText("Locked rules aren't built yet.")).toBeVisible()
  })

  it("explains both positions of the password rule in its tip, and the switch keeps that description", () => {
    renderOverrides()
    const title = "Require a password for shared links"
    const tip = screen.getByRole("button", { name: `About ${title}` })
    expect(tip).toHaveAccessibleDescription(`${PASSWORD_ON} ${PASSWORD_OFF}`)
    expect(screen.getByRole("switch", { name: title })).toHaveAccessibleDescription(`${PASSWORD_ON} ${PASSWORD_OFF}`)
    expect(screen.getByText(PASSWORD_ON, { exact: false })).not.toBeVisible()
  })

  it("moves the locked rules' descriptions into their tips; the switches stay locked and described", () => {
    renderOverrides()
    for (const [title, description] of [
      ["Review window", REVIEW_WINDOW],
      ["Reminder before review window closes", REMINDER],
    ]) {
      expect(screen.getByRole("button", { name: `About ${title}` })).toHaveAccessibleDescription(description)
      const control = screen.getByRole("switch", { name: new RegExp(`^${title}`) })
      expect(control).toHaveAccessibleDescription(description)
      expect(control).toHaveAttribute("aria-disabled", "true")
      expect(screen.getByText(description)).not.toBeVisible()
    }
  })
})
