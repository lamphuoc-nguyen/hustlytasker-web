import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"

import ImpersonateDialog, { IMPERSONATE_NOTE } from "./impersonate-dialog"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getUserProfile: vi.fn(), impersonate: vi.fn() }
})

describe("ImpersonateDialog — description behind the title's (?)", () => {
  it("moves the description into a tip, keeps it for screen readers and opens on the username", async () => {
    render(<ImpersonateDialog open onOpenChange={vi.fn()} />)
    const dialog = await screen.findByRole("dialog", { name: "View as another user" })

    expect(within(dialog).getByRole("button", { name: "About viewing as another user" })).toHaveAccessibleDescription(
      IMPERSONATE_NOTE
    )
    // Still the dialog's description, but no longer printed.
    expect(dialog).toHaveAccessibleDescription(IMPERSONATE_NOTE)
    expect(within(dialog).getByText(IMPERSONATE_NOTE, { selector: "[data-slot=dialog-description]" })).toHaveClass(
      "sr-only"
    )
    // Typing can start at once: the username has focus, not the (?) — and no tip popped open.
    await waitFor(() => expect(within(dialog).getByRole("textbox", { name: "Username" })).toHaveFocus())
    expect(document.querySelector("[data-slot=tooltip-content]")).toBeNull()
  })
})
