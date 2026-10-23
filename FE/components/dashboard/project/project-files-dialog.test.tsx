import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { ProjectFilesDialog } from "./project-files-dialog"
vi.mock("@/components/dashboard/files-view", () => ({ default: ({ embeddedRootId }: { embeddedRootId: string }) => <div><span>{embeddedRootId}</span><button type="button">File action</button></div> }))
describe("project Files dialog", () => {
  it("keeps file actions inside the modal and closes on Escape without changing the URL", async () => {
    const onClose = vi.fn(), url = window.location.href
    render(<ProjectFilesDialog folderId="folder-a" name="October" onClose={onClose} />)
    expect(screen.getByText("folder-a")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "File action" }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(window.location.href).toBe(url)
  })
  it("closes through the visible Close control", async () => {
    const onClose = vi.fn()
    render(<ProjectFilesDialog folderId="folder-a" name="October" onClose={onClose} />)
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  })
  it("says what the dialog is for behind the (?) after its title, and is still described by it", () => {
    const help = "Source files and assets. Uploading here does not create tasks."
    render(<ProjectFilesDialog folderId="folder-a" name="October" onClose={vi.fn()} />)
    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByText("October — Files")).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "About Files" })).toHaveAccessibleDescription(help)
    expect(dialog).toHaveAccessibleDescription(help)
    // Not printed: the tip's hidden copy and the screen-reader-only description are the only places it lives.
    for (const node of within(dialog).getAllByText(help)) expect(node.hidden || node.classList.contains("sr-only")).toBe(true)
  })
})
