import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import ImportBrandsDialog from "./import-brands-dialog"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the import dialog's subtitle sits behind the (?) after its title and
 * stays the dialog's accessible description; the dialog still opens on the file chooser.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, createClient: vi.fn() }
})

const HELP =
  "A CSV with a brand column and an optional project column. Nothing is written until you have seen what it would do."

describe("ImportBrandsDialog — help tip", () => {
  it("moves the subtitle into the title's tip and keeps it as the dialog's description", async () => {
    render(<ImportBrandsDialog open onOpenChange={vi.fn()} workspaceId="ws-1" existing={[]} onImported={vi.fn()} />)
    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveAccessibleDescription(HELP)
    expect(screen.getByRole("button", { name: "About Import brands & projects" })).toHaveAccessibleDescription(HELP)
    expect(document.querySelector("[data-slot=dialog-description]")).toHaveClass("sr-only")
    // The file chooser keeps the first focus, and its own format line stays.
    const chooser = screen.getByRole("button", { name: /Choose a file or drop it here/ })
    await waitFor(() => expect(chooser).toHaveFocus())
    expect(screen.getByText(/\.csv · up to 200 rows/)).toBeVisible()
  })
})
