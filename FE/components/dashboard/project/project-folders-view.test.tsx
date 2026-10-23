import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import ProjectFoldersView, { type ProjectFoldersViewProps } from "./project-folders-view"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the folder name dialog prints its title and field; what a project folder
// is (and that raw files live in Storage) sits behind the (?) after the title, and still describes the dialog. The
// empty states stay printed.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const HELP = "A sub project groups this project's deliverables — by wave or by content. Raw files live in Files, not here."

function renderView(overrides: Partial<ProjectFoldersViewProps> = {}) {
  const props: ProjectFoldersViewProps = {
    tasks: [],
    folders: [],
    foldersLoaded: true,
    folderId: null,
    media: {},
    membersById: new Map(),
    unreadComments: {},
    fields: [],
    canManage: true,
    onOpenFolder: vi.fn(),
    onOpenTask: vi.fn(),
    onCreateFolder: vi.fn(async () => null),
    onRenameFolder: vi.fn(async () => null),
    onDeleteFolder: vi.fn(async () => {}),
    onMoveTasks: vi.fn(async () => {}),
    onCancel: vi.fn(),
    ...overrides,
  }
  return render(<ProjectFoldersView {...props} />)
}

describe("Sub projects — help tip", () => {
  it("New sub project: what a sub project is waits behind the (?) after the title", async () => {
    renderView()
    expect(screen.getByText("No standalone deliverables.")).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "New sub project" }))
    const dialog = await screen.findByRole("dialog", { name: "New sub project" })

    expect(within(dialog).getByRole("button", { name: "About New sub project" })).toHaveAccessibleDescription(HELP)
    expect(dialog).toHaveAccessibleDescription(HELP)
    for (const node of within(dialog).getAllByText(HELP)) expect(node.hidden || node.classList.contains("sr-only")).toBe(true)
    // The name field still takes the focus as the dialog opens.
    await waitFor(() => expect(within(dialog).getByRole("textbox", { name: "Sub project name" })).toHaveFocus())
  })
})
