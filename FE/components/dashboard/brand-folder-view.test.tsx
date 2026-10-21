import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import BrandFolderView from "./brand-folder-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): a brand folder's page and its dialogs print titles, counts and
 * states; what a folder is and what the dialogs do sit behind a (?) next to their titles. Dialogs keep their
 * description for screen readers.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    workspaceId: "ws-1",
    profile: { id: "p-1", name: "Northstar Studio", role: "OWNER" },
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))

const tree = vi.hoisted(() => ({
  folders: [] as { id: string; name: string }[],
  roots: [] as { id: number; name: string; brandFolderId: string | null; children: unknown[] }[],
}))

vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({
    roots: tree.roots,
    enabled: true,
    canManage: true,
    reload: vi.fn(),
    applyUpdate: vi.fn(),
    brandFolders: tree.folders,
    brandFoldersLoaded: true,
    reloadBrandFolders: vi.fn(),
  }),
}))

// The project table is its own screen; here it only shows the empty message it was given.
vi.mock("@/components/dashboard/projects-overview", () => ({
  default: ({ emptyMessage }: { emptyMessage: string }) => <p>{emptyMessage}</p>,
}))

const BRANDS_HELP =
  "Tick a brand to file it here; untick it to put it back at the top of the tree. A brand moves with its campaigns, projects and files — this only changes the heading it sits under."
const RENAME_HELP = "The brands inside keep their place — only the heading changes."
const MISSING_HELP =
  "It may have been deleted — the brands that were in it are back at the top of the Global View, with everything under them untouched."

beforeEach(() => {
  tree.folders = [{ id: "f-1", name: "Retail" }]
  tree.roots = [{ id: 1, name: "Northwind", brandFolderId: null, children: [] }]
})

describe("BrandFolderView — help tips", () => {
  it("explains what a folder is behind a (?) after its name; the empty line keeps only its call to action", () => {
    render(<BrandFolderView folderId="f-1" />)
    expect(screen.getByRole("heading", { name: "Retail" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About brand groups" })).toHaveAccessibleDescription(
      "A brand group is a heading, so the brands keep everything they have."
    )
    expect(
      screen.getByText("No brands are filed here yet. Use “Brands in this group” to move some in.")
    ).toBeVisible()
    expect(screen.getByText("0 projects in this group")).toBeVisible()
  })

  it("keeps the missing-folder headline and its way back; the explanation moves into the tip", () => {
    tree.folders = []
    render(<BrandFolderView folderId="f-gone" />)
    expect(screen.getByText("This brand group no longer exists.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About this missing brand group" })).toHaveAccessibleDescription(MISSING_HELP)
    expect(screen.getByText(MISSING_HELP)).not.toBeVisible()
    expect(screen.getByRole("link", { name: "Global View" })).toHaveAttribute("href", "/dashboard/tasks")
  })

  it("Brands in this group: the instructions sit behind the title's (?) and still describe the dialog", async () => {
    render(<BrandFolderView folderId="f-1" />)
    fireEvent.click(screen.getByRole("button", { name: "Brands in this group" }))
    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveAccessibleDescription(BRANDS_HELP)
    expect(screen.getByRole("button", { name: "About Brands in this group" })).toHaveAccessibleDescription(BRANDS_HELP)
    expect(screen.getByText(BRANDS_HELP, { selector: "[data-slot=dialog-description]" })).toHaveClass("sr-only")
    // It still opens on the first brand's checkbox, not on the (?) in its header.
    await waitFor(() => expect(screen.getByRole("checkbox")).toHaveFocus())
  })

  it("Rename brand group: the note moves into the tip; the dialog keeps it as its description", async () => {
    render(<BrandFolderView folderId="f-1" />)
    fireEvent.click(screen.getByRole("button", { name: "Retail actions" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename brand group" }))
    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveAccessibleDescription(RENAME_HELP)
    expect(screen.getByRole("button", { name: "About Rename brand group" })).toHaveAccessibleDescription(RENAME_HELP)
    expect(screen.getByText(RENAME_HELP, { selector: "[data-slot=dialog-description]" })).toHaveClass("sr-only")
    const name = screen.getByRole("textbox", { name: "Brand group name" })
    expect(name).toHaveValue("Retail")
  })

  it("Delete brand group keeps its consequence text visible", async () => {
    render(<BrandFolderView folderId="f-1" />)
    fireEvent.click(screen.getByRole("button", { name: "Retail actions" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete brand group" }))
    await screen.findByRole("dialog")
    expect(screen.getByText(/Only the heading goes\./)).not.toHaveClass("sr-only")
    expect(screen.queryByRole("button", { name: /^About Delete/ })).not.toBeInTheDocument()
  })
})
