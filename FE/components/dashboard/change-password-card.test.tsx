import { describe, expect, it } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import ChangePasswordCard from "./change-password-card"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the card shows its title and form; what changing does is in the (?). */

const ABOUT = "Changing your password signs you out on every other device. You stay signed in here."

describe("ChangePasswordCard — help tip", () => {
  it("keeps what a password change does behind the title's (?)", () => {
    render(<ChangePasswordCard />)

    expect(screen.getByRole("heading", { name: "Password" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Password" })).toHaveAccessibleDescription(ABOUT)
    expect(screen.getByText(ABOUT)).not.toBeVisible()

    // The form itself — fields, rules and the action — is unchanged.
    expect(screen.getByLabelText("Current password")).toBeVisible()
    expect(screen.getByText("At least 8 characters")).toBeVisible()
    expect(screen.getByRole("button", { name: "Change password" })).toBeDisabled()
  })

  it("still shows validation errors in place", () => {
    render(<ChangePasswordCard />)
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "Same-pass1!" } })
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "Same-pass1!" } })

    expect(screen.getByText("Choose a password different from your current one.")).toBeVisible()
  })
})
