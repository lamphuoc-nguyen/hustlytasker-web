import { useEffect } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { DocumentCommentResponse, TaskDocumentResponse, TaskResponse } from "@/lib/api"
import {
  confirmDocumentFixDone,
  createDocumentVersion,
  getDocumentComments,
  getDocumentVersion,
  getDocumentVersions,
  getTask,
} from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { nextStep } from "@/lib/next-step"
import DocumentReviewView from "@/components/dashboard/review/document-review-view"

/** The viewer and their board role — each test sets the person it needs. */
const viewer = { userId: "owner", role: "OWNER" }
const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "editor", role: "MEMBER", username: "linh", displayName: "Linh", avatarUrl: null },
  { userId: "mgr", role: "ADMIN", username: "mia", displayName: "Mia", avatarUrl: null },
]

vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "profile-1" },
    workspaceId: "ws-1",
    workspaceRole: viewer.role,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: viewer.userId } }) }))
vi.mock("@/lib/hooks/use-workspace-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-workspace-members")>()),
  useWorkspaceMembers: () => ({ members: MEMBERS, loading: false, error: null }),
}))
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => ({ byId: new Map(), foldersByClient: new Map() }),
}))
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
  createDocumentVersion: vi.fn(),
  confirmDocumentFixDone: vi.fn(),
}))
// The editor and the page's other parts have their own tests; here they only need to exist.
vi.mock("@/components/dashboard/task-document-editor", () => ({
  default: function Editor({ onLoaded }: { onLoaded?: (doc: TaskDocumentResponse) => void }) {
    useEffect(() => onLoaded?.({ canEdit: true } as TaskDocumentResponse), [onLoaded])
    return <div>Draft editor</div>
  },
}))
// The header has its own tests; the page variant still uses its responsibility line and turn words.
vi.mock("@/components/dashboard/task-view/task-view-header", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/dashboard/task-view/task-view-header")>()),
  default: () => null,
}))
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

async function renderView(task: TaskResponse = TASK, variant: "page" | "overlay" = "page") {
  render(<DocumentReviewView taskId="task-1" initialTask={task} variant={variant} />)
  await screen.findByText("Draft editor")
}

beforeEach(() => {
  viewer.userId = "owner"
  viewer.role = "OWNER"
})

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

  it("WP3.D: the empty comment list is the design system's Empty, with the same words", async () => {
    await renderView()

    const line = await screen.findByText("Select words in the document to comment on them.")
    expect(line.closest('[data-slot="empty"]')).not.toBeNull()
  })
})

describe("DocumentReviewView — next step, status and decisions (WP1.C)", () => {
  const A2 = "Đã nộp video (nội bộ)"

  function strip() {
    return document.querySelector<HTMLElement>('[data-slot="next-step-strip"]')
  }

  function limeButtons() {
    return Array.from(document.querySelectorAll<HTMLButtonElement>("button.bg-primary"))
  }

  it("testeditor on In progress: the strip says nextStep's line, Submit for review is the only lime", async () => {
    viewer.userId = "editor"
    viewer.role = "MEMBER"
    const task = { ...TASK, assigneeId: "editor", managerId: "mgr" } as TaskResponse
    await renderView(task)

    const expected = nextStep({
      status: task.status,
      kind: "DOCUMENT",
      assigneeId: "editor",
      managerId: "mgr",
      clientReview: null,
      viewer: { userId: "editor", isBoardManager: false },
      names: { assignee: "Linh", manager: "Mia" },
      hasVersion: true,
      versionNumber: 1,
      ready: true,
      guidedAction: "submit",
    })
    await waitFor(() => expect(strip()).not.toBeNull())
    expect(within(strip()!).getByRole("status")).toHaveTextContent(expected.line)
    expect(expected.line).toBe("Your turn: press Submit for review when the draft is ready.")
    // The decision row's old hover title now waits in the strip's (?), after the step's own help.
    expect(within(strip()!).getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "Submitting for review freezes the draft as the next version. Resolving comments doesn't approve the document."
    )

    const submit = screen.getByRole("button", { name: "Submit for review" })
    expect(limeButtons()).toEqual([submit])
    expect(submit).toHaveClass("h-8")
    expect(document.querySelector('[data-slot="document-decisions"]')).not.toHaveAttribute("title")

    // The status as a chip with the turn; the people as chips, "You" for the viewer.
    expect(document.querySelector('[data-slot="status-chip"]')).toHaveTextContent("In progress · with you")
    const line = document.querySelector<HTMLElement>('[data-slot="task-responsibility"]')!
    expect(within(line).getByText("Assigned to").nextElementSibling).toHaveTextContent("You")
    expect(within(line).getByText("Managed by").nextElementSibling).toHaveTextContent("Mia")
  })

  it("testsupervisor on Submitted for review: nextStep's line, Approve is the only lime, both decisions at full size", async () => {
    viewer.userId = "mgr"
    viewer.role = "ADMIN"
    const task = { ...TASK, status: A2, assigneeId: "editor", managerId: "mgr" } as TaskResponse
    await renderView(task)

    const expected = nextStep({
      status: A2,
      kind: "DOCUMENT",
      assigneeId: "editor",
      managerId: "mgr",
      clientReview: null,
      viewer: { userId: "mgr", isBoardManager: true },
      names: { assignee: "Linh", manager: "Mia" },
      hasVersion: true,
      versionNumber: 1,
      ready: true,
      guidedAction: null,
    })
    await waitFor(() => expect(strip()).not.toBeNull())
    expect(within(strip()!).getByRole("status")).toHaveTextContent(expected.line)
    expect(expected.line).toBe("Your turn: review V1, then approve or request changes.")
    expect(within(strip()!).getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "Documents aren't shown on the client portal — approving completes the task for the team. Resolving comments doesn't approve the document."
    )

    const approve = screen.getByRole("button", { name: "Approve" })
    const changes = screen.getByRole("button", { name: "Request changes" })
    expect(limeButtons()).toEqual([approve])
    expect(changes).not.toHaveClass("bg-primary")
    expect(approve).toHaveClass("h-8")
    expect(changes).toHaveClass("h-8")
    expect(document.querySelector('[data-slot="status-chip"]')).toHaveTextContent("Submitted for review · with you")
  })

  it("typing a note never adds a second lime", async () => {
    viewer.userId = "editor"
    viewer.role = "MEMBER"
    await renderView({ ...TASK, assigneeId: "editor" } as TaskResponse)
    fireEvent.change(screen.getByRole("textbox", { name: "Comment" }), { target: { value: "Tighten the intro" } })
    const send = screen.getByRole("button", { name: "Send" })
    expect(send).toBeEnabled()
    expect(send).not.toHaveClass("bg-primary")
    expect(limeButtons()).toHaveLength(1)
  })

  it("the overlay puts the strip under the task header", async () => {
    viewer.userId = "editor"
    viewer.role = "MEMBER"
    await renderView({ ...TASK, assigneeId: "editor" } as TaskResponse, "overlay")
    await waitFor(() => expect(strip()).not.toBeNull())
    expect(within(strip()!).getByRole("status")).toHaveTextContent(
      "Your turn: press Submit for review when the draft is ready."
    )
    // The same band as the video task view's strip: ruled off from the document below it.
    expect(strip()!.parentElement).toHaveClass("border-b", "bg-background")
  })

  it("says nothing extra until the versions answer", async () => {
    let finish!: (value: Awaited<ReturnType<typeof getDocumentVersions>>) => void
    vi.mocked(getDocumentVersions).mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    await renderView()
    expect(strip()).toBeNull()
    finish({ code: 200, message: "OK", data: [] })
    await waitFor(() => expect(strip()).not.toBeNull())
  })

  it("says nothing when the versions can't be read, rather than 'No version yet' beside Approve", async () => {
    viewer.userId = "mgr"
    viewer.role = "ADMIN"
    vi.mocked(getDocumentVersions).mockRejectedValueOnce(new Error("offline"))
    await renderView({ ...TASK, status: A2, assigneeId: "editor", managerId: "mgr" } as TaskResponse)
    // The decisions are still offered (they don't depend on the list) …
    expect(await screen.findByRole("button", { name: "Approve" })).toBeVisible()
    // … but whether a version exists is unknown, so no step is claimed.
    await waitFor(() => expect(getDocumentVersions).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(strip()).toBeNull()
    expect(screen.queryByText("No version yet — there's nothing to decide on.")).not.toBeInTheDocument()
  })

  it("the writer's Accept says why it's off when a frozen version is open, as text", async () => {
    viewer.userId = "editor"
    viewer.role = "MEMBER"
    vi.mocked(getDocumentComments).mockResolvedValueOnce({
      code: 200,
      message: "OK",
      data: [
        {
          id: "s1",
          parentId: null,
          kind: "SUGGESTION",
          revision: 1,
          quote: "Frozen",
          quotePrefix: "",
          quoteSuffix: " words",
          quoteStart: 0,
          suggestion: "Fresh",
          body: "",
          status: "OPEN",
          author: { userId: "mgr", name: "Mia", avatarUrl: null },
          resolvedBy: null,
          resolvedAt: null,
          createdAt: "2026-10-02T03:00:00Z",
          canResolve: true,
          canDecide: true,
          canDelete: false,
        },
      ],
    })
    await renderView({ ...TASK, status: A2, assigneeId: "editor" } as TaskResponse)
    const accept = await screen.findByRole("button", { name: "Accept" })
    expect(accept).toBeDisabled()
    expect(accept).not.toHaveAttribute("title")
    expect(accept).not.toHaveClass("bg-primary")
    expect(screen.getByText("Open the current draft to apply it.")).toBeVisible()
  })
})

describe("DocumentReviewView — Changes made asks once (WP2.A, PLAN-REVIEW #7)", () => {
  const A3 = "Đang sửa feedback (nội bộ)"
  const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })

  function docComment(overrides: Partial<DocumentCommentResponse>): DocumentCommentResponse {
    return {
      id: "c",
      parentId: null,
      kind: "COMMENT",
      revision: 1,
      quote: null,
      quotePrefix: null,
      quoteSuffix: null,
      quoteStart: null,
      suggestion: null,
      body: "Tighten this",
      status: "OPEN",
      author: { userId: "mgr", name: "Mia", avatarUrl: null },
      resolvedBy: null,
      resolvedAt: null,
      createdAt: "2026-10-02T03:00:00Z",
      canResolve: true,
      canDecide: true,
      canDelete: false,
      ...overrides,
    } as DocumentCommentResponse
  }

  afterEach(() => {
    vi.mocked(getDocumentComments).mockImplementation(async () => ok([]))
  })

  it("lists the open comments per version (suggestions and replies apart), says suggestions stay open, then confirms", async () => {
    viewer.userId = "editor"
    viewer.role = "MEMBER"
    // TaskServiceImpl.resolveOpenDocumentNotes: open root COMMENTs of the task, any version; suggestions stay.
    vi.mocked(getDocumentComments).mockImplementation(async () =>
      ok([
        docComment({ id: "c1", revision: 1 }),
        docComment({ id: "c2", revision: 1 }),
        docComment({ id: "c3", revision: 0 }),
        docComment({ id: "r1", parentId: "c1", revision: 1 }),
        docComment({ id: "done", status: "RESOLVED", revision: 1 }),
        docComment({ id: "s1", kind: "SUGGESTION", suggestion: "Fresh", revision: 1 }),
      ])
    )
    const task = { ...TASK, status: A3, assigneeId: "editor", managerId: "mgr" } as TaskResponse
    vi.mocked(getTask).mockResolvedValue(ok({ ...task, version: 7 }))
    vi.mocked(createDocumentVersion).mockResolvedValue(ok({ number: 1, html: null, createdAt: "", createdBy: null }))
    vi.mocked(confirmDocumentFixDone).mockResolvedValue(ok({ ...task, status: "Đã sửa feedback (nội bộ)" }))
    await renderView(task)

    const button = await screen.findByRole("button", { name: "Changes made — review again" })
    expect(button).not.toHaveClass("bg-primary")
    fireEvent.click(button)
    const dialog = await screen.findByRole("dialog", { name: "Changes made — review again?" })
    expect(within(dialog).getByText("Open comments")).toBeVisible()
    expect(await within(dialog).findByText("V1: 2 open · Draft: 1 open")).toBeVisible()
    expect(
      within(dialog).getByText("Confirming marks the open comments resolved and moves the task to Internal feedback fixed.")
    ).toBeVisible()
    expect(within(dialog).getByText("If the draft changed, it's saved as the next version first.")).toBeVisible()
    expect(within(dialog).getByText("Suggested edits stay open.")).toBeVisible()
    // Documents have no trash, and the fix is the draft itself: no trash line, no upload check.
    expect(within(dialog).queryByText(/in the trash/)).toBeNull()
    expect(within(dialog).queryByText(/Upload/)).toBeNull()
    expect(confirmDocumentFixDone).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole("button", { name: "Changes made — review again" }))
    await waitFor(() => expect(confirmDocumentFixDone).toHaveBeenCalledWith("task-1", 7))
    expect(createDocumentVersion).toHaveBeenCalledWith("task-1")
  })

  it("the comments couldn't be read: it says it couldn't count them, never \"No open comments.\"", async () => {
    viewer.userId = "editor"
    viewer.role = "MEMBER"
    vi.mocked(getDocumentComments).mockImplementation(async () => {
      throw new Error("comments down")
    })
    await renderView({ ...TASK, status: A3, assigneeId: "editor" } as TaskResponse)
    fireEvent.click(await screen.findByRole("button", { name: "Changes made — review again" }))
    const dialog = await screen.findByRole("dialog", { name: "Changes made — review again?" })
    expect(await within(dialog).findByText("Couldn't count the open comments.")).toBeVisible()
    expect(within(dialog).queryByText("No open comments.")).toBeNull()
  })

  it("Cancel moves nothing", async () => {
    viewer.userId = "editor"
    viewer.role = "MEMBER"
    vi.mocked(confirmDocumentFixDone).mockClear()
    await renderView({ ...TASK, status: A3, assigneeId: "editor" } as TaskResponse)
    fireEvent.click(await screen.findByRole("button", { name: "Changes made — review again" }))
    const dialog = await screen.findByRole("dialog", { name: "Changes made — review again?" })
    expect(await within(dialog).findByText("No open comments.")).toBeVisible()
    expect(within(dialog).queryByText("Suggested edits stay open.")).toBeNull()
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(confirmDocumentFixDone).not.toHaveBeenCalled()
  })
})
