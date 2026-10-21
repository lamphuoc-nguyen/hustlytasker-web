import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import { BoardDialog } from "./hq-dialogs"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the board dialog's subtitle and the starting-columns note sit behind
 * (?)s; the dialog is still described by its subtitle, and typing the name starts at once.
 */

const SCOPE = "Only your agency sees HQ boards — clients never do."
const COLUMNS = "Column names only — the board starts empty, and every column can be renamed or removed later."

describe("BoardDialog — help tips", () => {
  it("New board: the subtitle and the columns note are tips; the name field has focus", async () => {
    render(<BoardDialog folders={[]} onClose={vi.fn()} onSubmit={vi.fn()} />)

    const dialog = await screen.findByRole("dialog")
    expect(screen.getByRole("heading", { name: "New board" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About New board" })).toHaveAccessibleDescription(SCOPE)
    // Still announced with its description, which is only there for assistive tech now.
    expect(dialog).toHaveAccessibleDescription(SCOPE)
    expect(screen.getAllByText(SCOPE).find((el) => el.getAttribute("data-slot") === "dialog-description")).toHaveClass(
      "sr-only"
    )

    // The (?) in the header doesn't take the first focus — the name field does.
    await waitFor(() => expect(screen.getByPlaceholderText("e.g. Production handbook")).toHaveFocus())

    expect(screen.getByRole("button", { name: "About starting columns" })).toHaveAccessibleDescription(COLUMNS)
    expect(screen.getByText(COLUMNS)).not.toBeVisible()
    // The columns each option creates are its value, so they stay on the option.
    expect(screen.getByText("To do · In progress · Done")).toBeVisible()
  })

  it("Edit board has no starting columns, and its tip is named after its own title", async () => {
    render(
      <BoardDialog
        folders={[]}
        board={{
          id: "b-1",
          name: "Handbook",
          description: null,
          folderId: null,
          createdBy: null,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
          itemCount: 0,
          canEdit: true,
          visibility: "TEAM",
          memberCount: 0,
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    )

    await screen.findByRole("dialog")
    expect(screen.getByRole("button", { name: "About Edit board" })).toHaveAccessibleDescription(SCOPE)
    expect(screen.queryByRole("button", { name: "About starting columns" })).not.toBeInTheDocument()
  })
})
