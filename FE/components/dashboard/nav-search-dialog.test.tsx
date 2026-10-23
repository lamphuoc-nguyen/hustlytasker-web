import { describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import NavSearchDialog from "./nav-search-dialog"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the search says what to do; what it covers is in the title's (?). */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ roots: [], foldersByClient: new Map() }),
  projectFolderHref: () => "/",
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaceId: "ws-1", profileFolders: [] }),
}))

describe("NavSearchDialog — help tip", () => {
  it("keeps the instruction; the scope note is the title's tip, and typing starts at once", async () => {
    render(<NavSearchDialog open onOpenChange={vi.fn()} />)

    expect(await screen.findByText("Type a name.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Search brands and projects" })).toHaveAccessibleDescription(
      "Tasks and files have their own search on their own pages."
    )
    expect(screen.getByText("Tasks and files have their own search on their own pages.")).not.toBeVisible()
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Search brands and projects" })).toHaveFocus())
  })
})
