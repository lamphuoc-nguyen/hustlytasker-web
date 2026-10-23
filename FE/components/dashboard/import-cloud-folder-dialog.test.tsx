import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import ImportCloudFolderDialog from "./import-cloud-folder-dialog"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the import dialog prints what to paste and the private-folder step (it
// carries a link, so it stays a visible line); what an import makes sits behind the (?) after the title.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const HELP = "Every file in it (up to 200) becomes a new unassigned task named after the file."

describe("Import tasks from a folder — help tip", () => {
  it("keeps the instruction and the Integrations link printed; the rest is the title's (?)", async () => {
    render(<ImportCloudFolderDialog workspaceId="ws-1" onImported={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Import from folder" }))
    const dialog = await screen.findByRole("dialog")

    expect(within(dialog).getByText("Paste a Google Drive folder link.")).toBeVisible()
    expect(within(dialog).getByRole("link", { name: "Folder settings → Storage connections" })).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About Import tasks from a folder" })).toHaveAccessibleDescription(HELP)
    expect(dialog).toHaveAccessibleDescription(`Paste a Google Drive folder link. ${HELP}`)
    // The link field still takes the focus as the dialog opens, not the (?) above it.
    await waitFor(() => expect(within(dialog).getByRole("textbox", { name: "Folder link" })).toHaveFocus())
  })
})
