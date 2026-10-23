import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import CreateWorkspaceDialog from "./create-workspace-dialog"

const HELP = "Organize brands, projects and tasks in a folder, such as October/2026."

describe("CreateWorkspaceDialog — its description behind a (?) (help tips)", () => {
  it("moves what a folder is into a tip after the title, keeping it the dialog's description", async () => {
    render(<CreateWorkspaceDialog profileId="p-1" open onOpenChange={vi.fn()} onCreated={vi.fn()} />)

    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(HELP)
    expect(screen.getByRole("button", { name: "About folders" })).toHaveAccessibleDescription(HELP)
    expect(screen.getByText(HELP, { selector: '[data-slot="dialog-description"]' })).toHaveClass("sr-only")
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus())
  })
})
