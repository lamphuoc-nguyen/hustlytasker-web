import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import CreateProfileDialog from "./create-profile-dialog"

const HELP =
  "An agency holds your people and folders. You'll be its Owner, and can create your first folder right after."

describe("CreateProfileDialog — its description behind a (?) (help tips)", () => {
  it("moves what a workspace is into a tip after the title, keeping it the dialog's description", async () => {
    render(<CreateProfileDialog open onOpenChange={vi.fn()} onCreated={vi.fn()} />)

    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(HELP)
    expect(screen.getByRole("button", { name: "About agencies" })).toHaveAccessibleDescription(HELP)
    expect(screen.getByText(HELP, { selector: '[data-slot="dialog-description"]' })).toHaveClass("sr-only")
    // Typing starts in the name field, not on the (?).
    await waitFor(() => expect(screen.getByLabelText("Agency name")).toHaveFocus())
  })
})
