import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import TrashView from "./trash-view"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Trash prints its title and tabs; what it holds, and why deleted files
// are restored from Storage, sit behind (?) tips. The way to Storage stays a visible button.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar", role: "OWNER" },
    workspaceId: "ws-1",
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ reload: vi.fn() }) }))
vi.mock("@/lib/hooks/use-workspace-members", () => ({ useWorkspaceMembers: () => ({ members: [] }) }))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))
vi.mock("@/components/dashboard/cancelled-tasks-panel", () => ({ default: () => <p>Cancelled tasks panel</p> }))
vi.mock("@/components/dashboard/client-trash-list", () => ({ default: () => <p>Brands trash</p> }))

describe("Trash — help tips", () => {
  it("what Trash holds is the title's (?), not a printed line", () => {
    render(<TrashView />)
    const help = "Cancelled tasks, deleted brands and deleted files."
    expect(screen.getByRole("heading", { name: "Trash" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Trash" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })

  it("Files tab: the way to Recently deleted stays a button, the reason is its (?)", () => {
    render(<TrashView />)
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Files" }))
    fireEvent.click(screen.getByRole("tab", { name: "Files" }))
    const help =
      "Deleted files and folders stay in Recently deleted on the Files page, where they can be restored into their folders."

    expect(screen.getByText("Open Recently deleted").closest("a")).toHaveAttribute("href", "/dashboard/files?section=trash")
    expect(screen.getByText("Open Recently deleted")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Recently deleted" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })
})
