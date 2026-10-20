import { useEffect } from "react"
import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { TaskDocumentResponse, TaskResponse } from "@/lib/api"
import { getDocumentVersion } from "@/lib/api"
import DocumentReviewView from "@/components/dashboard/review/document-review-view"

vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "profile-1" },
    workspaceId: "ws-1",
    workspaceRole: "OWNER",
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "owner" } }) }))
vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()),
  useWorkspaceMembers: () => ({ members: [] }),
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ byId: new Map() }) }))
vi.mock("@/lib/hooks/use-polling", () => ({ usePolling: () => {} }))
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDocumentComments: vi.fn(async () => ({ code: 200, message: "OK", data: [] })),
  getDocumentVersions: vi.fn(async () => ({
    code: 200,
    message: "OK",
    data: [{ number: 1, createdAt: "2026-10-01T03:00:00Z" }],
  })),
  getDocumentVersion: vi.fn(async () => ({ code: 200, message: "OK", data: { number: 1, html: "<p>Frozen words</p>" } })),
  getTask: vi.fn(),
}))
// The editor and the page's other parts have their own tests; here they only need to exist.
vi.mock("@/components/dashboard/task-document-editor", () => ({
  default: function Editor({ onLoaded }: { onLoaded?: (doc: TaskDocumentResponse) => void }) {
    useEffect(() => onLoaded?.({ canEdit: true } as TaskDocumentResponse), [onLoaded])
    return <div>Draft editor</div>
  },
}))
vi.mock("@/components/dashboard/task-view/task-view-header", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-stage-select", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-guided-actions", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-status-history", () => ({ TaskStatusHistorySection: () => null }))
vi.mock("@/components/dashboard/review/review-instructions", () => ({ default: () => null }))

const TASK = {
  id: "task-1",
  title: "Script",
  workspaceId: "ws-1",
  status: "Đang thực hiện",
  kind: "DOCUMENT",
  version: 1,
  clientId: null,
  assigneeId: "owner",
} as TaskResponse

async function renderView() {
  render(<DocumentReviewView taskId="task-1" initialTask={TASK} />)
  await screen.findByText("Draft editor")
}

describe("DocumentReviewView — help behind the (?)", () => {
  it("the composer: one (?) explains both kinds of note; only the suggestion's must-do step stays printed", async () => {
    await renderView()

    const tip = await screen.findByRole("button", { name: "About Comment and Suggest edit" })
    const comment = "Comment: select words to anchor the comment, or comment on the whole document."
    const suggest = "Suggest edit: select the words to replace in the document."
    expect(tip).toHaveAccessibleDescription(`${comment} ${suggest}`)
    expect(screen.queryByText("Select words to anchor the comment, or comment on the whole document.")).not.toBeInTheDocument()
    expect(screen.queryByText("Select the words to replace in the document.")).not.toBeInTheDocument()

    // The (?) sits in the comment form: pressing it neither submits nor switches the kind.
    fireEvent.click(tip)
    expect(screen.getByRole("button", { name: "Comment" })).toHaveAttribute("aria-pressed", "true")

    fireEvent.click(screen.getByRole("button", { name: "Suggest edit" }))
    expect(screen.getByText("Select the words to replace in the document.")).toBeVisible()
  })

  it("the versions list: the draft card's description is behind its (?), each card keeps its state, and a card still opens", async () => {
    await renderView()
    fireEvent.click(screen.getByRole("tab", { name: /Versions/ }))

    const draftTip = screen.getByRole("button", { name: "About the current draft" })
    expect(draftTip).toHaveAccessibleDescription("The live text — saved as you type.")
    expect(screen.getByText("Live")).toBeVisible()
    expect(await screen.findByText(/^Frozen /)).toBeVisible()
    expect(screen.getByRole("button", { name: "Current draft (editing)" })).toBeVisible()

    // The (?) on the draft card is not a click on the card.
    fireEvent.click(draftTip)
    expect(getDocumentVersion).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: /^Version 1\s*· Latest$/ }))
    await waitFor(() => expect(getDocumentVersion).toHaveBeenCalledWith("task-1", 1))

    // The open version's banner: the state stays, how to comment moved behind the (?).
    const banner = (await screen.findByText(/Version 1 — frozen text/)).closest("div")!
    expect(within(banner).getByRole("button", { name: "About Version 1" })).toHaveAccessibleDescription(
      "Select words to comment on them."
    )
    expect(within(banner).getByRole("button", { name: "Edit the current draft" })).toBeVisible()
  })
})
