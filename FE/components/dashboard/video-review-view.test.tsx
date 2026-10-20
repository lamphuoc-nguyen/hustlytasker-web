import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ReviewAssetVersionItem, TaskResponse, TaskReviewAssetResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { approveAndSendToClient, getReviewAssetForTask, getTask, getWorkspaceSettings } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { NO_VERSION_SEND_BACK } from "@/lib/next-step"
import VideoReviewView from "@/components/dashboard/video-review-view"

// The video review page with one ready cut waiting for the team's decision (A2), seen by a workspace owner. Media,
// drawing and the other panels have their own tests — here they only need to exist. Who is looking (user, board role,
// roster) is switchable per test.
const viewer = vi.hoisted(() => ({
  userId: "owner",
  role: "OWNER" as string,
  members: [] as WorkspaceMemberRow[],
}))
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }) }))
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
  useWorkspaceMembers: () => ({ members: viewer.members }),
}))
vi.mock("@/lib/hooks/use-entitlements", () => ({ useEntitlements: () => ({ hasFeature: () => false }) }))
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => ({ byId: new Map(), foldersByClient: new Map() }),
}))
// The overlay's top bar has its own tests (WP1.C); here it only lays out the slots this page passes in.
vi.mock("@/components/dashboard/task-view/task-view-header", () => ({
  default: ({
    leftActions,
    status,
    rightActions,
  }: {
    leftActions?: React.ReactNode
    status?: React.ReactNode
    rightActions?: React.ReactNode
  }) => (
    <header data-testid="task-view-header">
      {leftActions}
      {status}
      {rightActions}
    </header>
  ),
}))
vi.mock("@/lib/hooks/use-signed-hls", () => ({
  useSignedHlsPlayback: () => null,
  qualityLevels: () => [],
  setQualityLevel: vi.fn(),
}))
vi.mock("@/components/dashboard/review/review-player-bar", () => ({ default: () => null, PlayerTool: () => null }))
vi.mock("@/components/dashboard/review/review-versions-popover", () => ({ default: () => null }))
vi.mock("@/components/dashboard/review-asset-status", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-stage-select", () => ({
  default: ({ canEdit }: { canEdit: boolean }) => <span data-testid="stage-select" data-can-edit={String(canEdit)} />,
}))
vi.mock("@/components/dashboard/task-view/task-guided-actions", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-status-history", () => ({
  StatusHistorySection: () => null,
  TaskStatusHistorySection: () => null,
}))
vi.mock("@/components/dashboard/client-invite/invite-client-dialog", () => ({
  InviteClientDialog: () => null,
  InviteClientMenuItem: () => null,
}))

const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })

const TASK = {
  id: "task-1",
  title: "Launch cut",
  workspaceId: "ws-1",
  status: "Đã nộp video (nội bộ)", // A2 — submitted for internal review
  kind: "MEDIA",
  version: 4,
  clientId: null,
  assigneeId: "editor",
  clientReview: null,
  clientDownloadGranted: false,
} as TaskResponse

const ASSET = {
  assetId: "asset-1",
  versionId: "v-1",
  versionNumber: 1,
  headVersionId: "v-1",
  headVersionNumber: 1,
  pipelineStatus: "READY",
  mediaKind: "VIDEO",
  fileName: "launch.mp4",
  statusId: null,
  rowVersion: 0,
  callerCanSendToClient: true,
} as unknown as TaskReviewAssetResponse

const VERSION = {
  id: "v-1",
  versionNumber: 1,
  fileName: "launch.mp4",
  pipelineStatus: "READY",
  current: true,
  commentCount: 0,
  createdAt: "2026-10-15T00:00:00Z",
} as ReviewAssetVersionItem

vi.mock("@/lib/api", async (importOriginal) => {
  const empty = async () => ({ code: 200, message: "OK", data: [] })
  return {
    ...(await importOriginal<typeof import("@/lib/api")>()),
    getTask: vi.fn(),
    getReviewAssetForTask: vi.fn(),
    getReviewAssetVersions: vi.fn(async () => ({ code: 200, message: "OK", data: { versions: [VERSION] } })),
    getReviewComments: vi.fn(empty),
    getReviewClientComments: vi.fn(empty),
    getReviewAssetStatusHistory: vi.fn(empty),
    getTaskProjectFiles: vi.fn(() => new Promise(() => {})),
    getReviewPlaybackTicket: vi.fn(() => new Promise(() => {})),
    getWorkspaceSettings: vi.fn(async () => ({
      code: 200,
      message: "OK",
      data: { clientDownloadPolicy: "ALWAYS" } as WorkspaceSettingsResponse,
    })),
    approveAndSendToClient: vi.fn(() => new Promise(() => {})),
    // At Sent to client the page asks once whether the client's link still works; left pending = the link is live.
    getReviewClientLink: vi.fn(() => new Promise(() => {})),
  }
})

const DEFAULT_SETTINGS = { clientDownloadPolicy: "ALWAYS" } as WorkspaceSettingsResponse

beforeEach(() => {
  viewer.userId = "owner"
  viewer.role = "OWNER"
  viewer.members = []
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(DEFAULT_SETTINGS))
})

afterEach(() => {
  cleanup()
})

async function renderPage() {
  vi.mocked(getTask).mockResolvedValue(ok(TASK))
  vi.mocked(getReviewAssetForTask).mockResolvedValue(ok(ASSET))
  render(<VideoReviewView taskId="task-1" />)
  await screen.findByRole("button", { name: "Approve & send" })
}

describe("VideoReviewView — descriptions behind a (?)", () => {
  it("Share: each card keeps its title as the action; its description is in the card's (?), which never copies", async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    await renderPage()

    fireEvent.click(screen.getByRole("button", { name: "Share" }))
    const tip = await screen.findByRole("button", { name: "About the task link" })
    expect(tip).toHaveAccessibleDescription("For your team — it opens this view.")
    expect(screen.getByText("For your team — it opens this view.")).not.toBeVisible()

    fireEvent.click(tip)
    expect(writeText).not.toHaveBeenCalled()
    // The card's action keeps the sentence as its description, like the Invite client card.
    expect(screen.getByRole("button", { name: "Copy link to this task" })).toHaveAccessibleDescription(
      "For your team — it opens this view."
    )
    fireEvent.click(screen.getByRole("button", { name: "Copy link to this task" }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))

    // Not sent to the client yet: that state line stays printed; the download card's rule is in its (?).
    expect(screen.getByText(/This version hasn't been sent to the client yet\./)).toBeVisible()
    expect(await screen.findByText("Client downloads · Always")).toBeVisible()
  })

  it("Share, once sent to the client: the Client review link card gets the same (?) as its sibling cards", async () => {
    vi.mocked(getTask).mockResolvedValue(ok({ ...TASK, status: "Đã gửi video (khách)" } as TaskResponse))
    vi.mocked(getReviewAssetForTask).mockResolvedValue(ok(ASSET))
    render(<VideoReviewView taskId="task-1" />)
    fireEvent.click(await screen.findByRole("button", { name: "Share" }))

    const action = await screen.findByRole("button", { name: "Client review link" })
    const tip = screen.getByRole("button", { name: "About Client review link" })
    expect(tip).toHaveAccessibleDescription("Where your client watches, comments and approves.")
    expect(action).toHaveAccessibleDescription("Where your client watches, comments and approves.")
    expect(screen.getByText("Where your client watches, comments and approves.")).not.toBeVisible()
    // The (?) sits above the card's stretched action, never inside it.
    expect(action).not.toContainElement(tip)
  })

  it("Filter: each audience option keeps its name as the button and its hint behind its (?)", async () => {
    await renderPage()
    fireEvent.click(screen.getByRole("button", { name: "Filter comments" }))

    const teamOnly = await screen.findByRole("button", { name: "Team only" })
    expect(screen.getByRole("button", { name: "About Team only" })).toHaveAccessibleDescription(
      "Internal — the client never sees them"
    )
    expect(screen.getByRole("button", { name: "About Everyone" })).toHaveAccessibleDescription("The team's and the client's")
    expect(screen.getByRole("button", { name: "About Client" })).toHaveAccessibleDescription("From the client's review link")
    expect(screen.getByText("Internal — the client never sees them")).not.toBeVisible()

    expect(teamOnly).toHaveAttribute("aria-pressed", "false")
    fireEvent.click(screen.getByRole("button", { name: "About Team only" }))
    expect(teamOnly).toHaveAttribute("aria-pressed", "false")
    fireEvent.click(teamOnly)
    expect(screen.getByRole("button", { name: "Team only" })).toHaveAttribute("aria-pressed", "true")
  })

  it("Approve & send: who gets a message is behind the title's (?); the consequences stay; it opens on Cancel and still sends", async () => {
    await renderPage()
    fireEvent.click(screen.getByRole("button", { name: "Approve & send" }))

    const dialog = await screen.findByRole("dialog", { name: "Approve and send to client?" })
    expect(within(dialog).getByRole("button", { name: "About sending to the client" })).toHaveAccessibleDescription(
      "Client contacts invited to this task get a message with their link."
    )
    expect(within(dialog).getByText("Client contacts invited to this task get a message with their link.")).not.toBeVisible()
    expect(within(dialog).getByText("The client will receive access to this version.")).toBeVisible()
    expect(within(dialog).getByText("Internal comments remain private.")).toBeVisible()
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus())

    fireEvent.click(within(dialog).getByRole("button", { name: "Approve & send" }))
    await waitFor(() => expect(approveAndSendToClient).toHaveBeenCalledTimes(1))
  })

  it("Request changes keeps what survives and the no-comments warning printed", async () => {
    await renderPage()
    fireEvent.click(screen.getByRole("button", { name: "Request changes" }))
    const dialog = await screen.findByRole("dialog", { name: "Request changes" })
    expect(within(dialog).getByText("The current version and its feedback are preserved.")).toBeVisible()
    expect(within(dialog).getByText(/There are no open comments on this version\./)).toBeVisible()
  })

  it("Transcript, History and an empty client list keep their headline; the why is behind the (?)", async () => {
    await renderPage()

    fireEvent.click(screen.getByRole("tab", { name: "Transcript" }))
    expect(screen.getByText("No transcript yet")).toBeVisible()
    expect(screen.getByRole("button", { name: "About transcripts" })).toHaveAccessibleDescription(
      "Timecoded transcripts need a speech-to-text service, which isn't connected to this workspace."
    )

    fireEvent.click(screen.getByRole("tab", { name: "History" }))
    expect(screen.getByRole("heading", { name: "Versions and review" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Versions and review" })).toHaveAccessibleDescription(
      "Only what changed the work's state. Comments are in their own tab — writing one never moves the task."
    )

    fireEvent.click(screen.getByRole("tab", { name: "Review" }))
    fireEvent.click(screen.getByRole("button", { name: "Filter comments" }))
    fireEvent.click(await screen.findByRole("button", { name: "Client" }))
    expect(await screen.findByText("No client comments yet.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About client comments" })).toHaveAccessibleDescription(
      "Client comments show up here once the client reviews the link you sent."
    )
  })
})

/* ---- WP1.D: the next-step strip, the decision area and its one lime button ---- */

const A3 = "Đang sửa feedback (nội bộ)" // Fixing internal feedback
const A5 = "Đã gửi video (khách)" // Sent to client
const A6 = "Đã nhận feedback (khách)" // Client requested changes
const A7 = "Đã sửa feedback (khách)" // Client feedback fixed
const IN_PROGRESS = "Đang thực hiện"
const ASSIGNED = "Nhận task"
const OVERDUE = "Quá hạn"

const MIA: WorkspaceMemberRow = { userId: "mgr", role: "ADMIN", username: "mia", displayName: "Mia", avatarUrl: null }
const EDDIE: WorkspaceMemberRow = { userId: "editor", role: "MEMBER", username: "eddie", displayName: "Eddie", avatarUrl: null }

const EDITOR = { userId: "editor", role: "MEMBER" }
const OWNER = { userId: "owner", role: "OWNER" }
const SUPERVISOR = { userId: "mgr", role: "ADMIN" }

interface Case {
  as: { userId: string; role: string }
  task?: Partial<TaskResponse>
  /** null = nothing uploaded on this task (the API answers without `data`). */
  asset?: Partial<TaskReviewAssetResponse> | null
  settings?: Partial<WorkspaceSettingsResponse>
  variant?: "page" | "overlay"
}

async function renderCase({ as, task = {}, asset = {}, settings = {}, variant = "page" }: Case) {
  viewer.userId = as.userId
  viewer.role = as.role
  viewer.members = [MIA, EDDIE]
  vi.mocked(getTask).mockResolvedValue(ok({ ...TASK, managerId: "mgr", ...task } as TaskResponse))
  vi.mocked(getReviewAssetForTask).mockResolvedValue(
    asset === null
      ? ({ code: 200, message: "OK" } as Awaited<ReturnType<typeof getReviewAssetForTask>>)
      : ok({ ...ASSET, ...asset } as TaskReviewAssetResponse)
  )
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok({ ...DEFAULT_SETTINGS, ...settings } as WorkspaceSettingsResponse))
  const view = render(<VideoReviewView taskId="task-1" variant={variant} />)
  // The strip waits for the task, its version answer and the viewer.
  await waitFor(() => expect(strip()).not.toBeNull())
  return view
}

function strip(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="next-step-strip"]')
}

/** The strip's state line — its one role="status". */
function stripLine(): string {
  return strip()?.querySelector('[role="status"]')?.textContent ?? ""
}

/** Lime = the Button's default variant (bg-primary + text-primary-foreground). */
function limeButtons(): HTMLElement[] {
  return screen.queryAllByRole("button").filter((b) => b.className.includes("text-primary-foreground"))
}

describe("VideoReviewView — next step and decisions (WP1.D)", () => {
  it("Supervisor on Submitted for review with a version: both decisions at the default size, only Approve & send lime", async () => {
    await renderCase({ as: SUPERVISOR })
    await waitFor(() => expect(stripLine()).toBe("Your turn: review V1, then approve & send or request changes."))

    const group = screen.getByRole("group", { name: "Review decision" })
    const request = within(group).getByRole("button", { name: "Request changes" })
    const approve = within(group).getByRole("button", { name: "Approve & send" })
    for (const button of [request, approve]) {
      expect(button.className).toContain("h-8")
      expect(button.className).not.toContain("h-7")
    }
    expect(limeButtons()).toEqual([approve])
    // What a decision means lives in the strip's (?), never in a title= on the group.
    expect(group).not.toHaveAttribute("title")
    expect(screen.getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "Resolving comments doesn't approve the cut."
    )
  })

  it("Editor on Submitted for review, extended permissions off: no decisions; the strip names the Manager", async () => {
    await renderCase({
      as: EDITOR,
      asset: { callerCanSendToClient: false },
      settings: { extendedEditorPermissions: false },
    })
    await waitFor(() => expect(stripLine()).toBe("With Mia for review."))
    expect(screen.queryByRole("group", { name: "Review decision" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Request changes" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Approve & send" })).toBeNull()
    expect(screen.getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "Approve & send isn't yours here — the board keeps sending to the client with a manager."
    )
    expect(limeButtons()).toHaveLength(0)
  })

  it("Editor on Submitted for review, extended permissions on and allowed: the server's Approve & send, lime", async () => {
    await renderCase({
      as: EDITOR,
      asset: { callerCanSendToClient: true },
      settings: { extendedEditorPermissions: true, supervisorReviewEveryRound: false },
    })
    await waitFor(() => expect(stripLine()).toBe("You may approve & send V1, or wait for Mia's review."))
    // Request changes stays a board manager's (canRequestChanges is unchanged).
    expect(screen.queryByRole("button", { name: "Request changes" })).toBeNull()
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "Approve & send" })])
  })

  it("Extended permissions on, but the server says no (supervisor review every round, sent before): as when off", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: A7 },
      asset: { callerCanSendToClient: false },
      settings: { extendedEditorPermissions: true, supervisorReviewEveryRound: true },
    })
    await waitFor(() => expect(stripLine()).toBe("With Mia for review."))
    expect(screen.queryByRole("button", { name: "Approve & send" })).toBeNull()
    expect(limeButtons()).toHaveLength(0)
  })

  it("D11 — Submitted for review with no version: Request changes hidden, the Delivery link, the stage-menu path", async () => {
    await renderCase({
      as: OWNER,
      task: { productLink: "https://drive.example.com/file/abc?usp=sharing" },
      asset: null,
    })
    expect(stripLine()).toBe(NO_VERSION_SEND_BACK)
    expect(screen.queryByRole("button", { name: "Request changes" })).toBeNull()
    // hasDecision follows what is rendered: no empty decision group.
    expect(screen.queryByRole("group", { name: "Review decision" })).toBeNull()
    expect(screen.getByText("Delivery link")).toBeVisible()
    expect(screen.getByRole("link", { name: /drive\.example\.com\/file\/abc/ })).toHaveAttribute(
      "href",
      "https://drive.example.com/file/abc?usp=sharing"
    )
    // The stage menu the line points to is on the page for a board manager.
    expect(screen.getByTestId("stage-select")).toHaveAttribute("data-can-edit", "true")
    expect(limeButtons()).toHaveLength(0)
  })

  it("Delivery link only at Submitted for review with no version", async () => {
    await renderCase({ as: OWNER, task: { productLink: "https://drive.example.com/file/abc" } })
    await screen.findByRole("button", { name: "Approve & send" })
    expect(screen.queryByText("Delivery link")).toBeNull()
    cleanup()

    await renderCase({
      as: OWNER,
      task: { status: IN_PROGRESS, productLink: "https://drive.example.com/file/abc" },
      asset: null,
    })
    expect(screen.queryByText("Delivery link")).toBeNull()
  })

  it("Fixing internal feedback, the editor, T3 on: upload first (lime); Confirm fix done stays outline", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: A3 },
      asset: { callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: true },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: upload a new version with the fixes."))
    expect(screen.getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "When it's ready, the open notes are marked resolved and the task moves on by itself."
    )
    const upload = screen.getByRole("button", { name: "New Version" })
    const confirm = screen.getByRole("button", { name: "Confirm fix done" })
    expect(limeButtons()).toEqual([upload])
    expect(upload.className).toContain("h-8")
    expect(confirm.className).toContain("h-8")
  })

  it("Fixing internal feedback, the editor, T3 off: upload, then Confirm fix done", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: A3 },
      asset: { callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: false },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: upload a new version, then press Confirm fix done."))
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "New Version" })])
  })

  it("Client requested changes, the editor, T3 on: upload first, never Confirm fix done first", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: A6, clientReview: "CHANGES" },
      asset: { callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: true },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: upload a new version with the fixes."))
    expect(stripLine()).not.toMatch(/Confirm fix done/)
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "New Version" })])
  })

  it("Sent to client and approved by the client: Mark complete is the one lime", async () => {
    await renderCase({ as: OWNER, task: { status: A5, clientReview: "APPROVED" } })
    await waitFor(() => expect(stripLine()).toBe("Client approved V1. Mark complete."))
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "Mark complete" })])
    expect(screen.queryByRole("button", { name: "Approve & send" })).toBeNull()
  })

  it("No explanation is carried only by title=", async () => {
    await renderCase({ as: EDITOR, asset: { callerCanSendToClient: false } })
    const moved =
      /Resolving comments|Decisions on this cut|Upload a version|still processing|with the client now|isn't yours here|expired or was revoked|Applies to the latest cut|Nothing to decide/
    for (const el of document.querySelectorAll("[title]")) {
      expect(el.getAttribute("title") ?? "").not.toMatch(moved)
    }
  })

  it("Page variant: the status chip carries the turn; people are chips, You for the viewer", async () => {
    await renderCase({ as: EDITOR, asset: { callerCanSendToClient: false } })
    await waitFor(() =>
      expect(document.querySelector('[data-slot="status-chip"]')).toHaveTextContent("Submitted for review · with Mia")
    )
    const chips = [...document.querySelectorAll('[data-slot="person-chip"]')]
    // Avatar initials first, then the name ("You" for the viewer).
    expect(chips).toHaveLength(2)
    expect(chips[0]).toHaveTextContent(/You$/)
    expect(chips[0]).toHaveAttribute("data-you", "true")
    expect(chips[1]).toHaveTextContent(/Mia$/)
    expect(chips[1]).not.toHaveAttribute("data-you")
    expect(screen.getByText("Assigned to")).toBeVisible()
    expect(screen.getByText("Managed by")).toBeVisible()
    // A non-manager reads the status from the chip; the stage menu is a manager's.
    expect(screen.queryByTestId("stage-select")).toBeNull()
    // The old 11 px status pill is gone.
    expect(document.querySelector(".text-\\[11px\\]")).toBeNull()
  })

  it("Page variant: a task with no Manager says so, and any board manager reads the step as theirs", async () => {
    await renderCase({ as: OWNER, task: { managerId: null } })
    await waitFor(() => expect(screen.getByText("No manager")).toBeVisible())
    expect(stripLine()).toBe("Your turn: review V1, then approve & send or request changes.")
  })

  it("Overlay: the strip sits under the top bar; the decisions stay in it, with one lime", async () => {
    await renderCase({ as: SUPERVISOR, variant: "overlay" })
    const header = screen.getByTestId("task-view-header")
    const group = within(header).getByRole("group", { name: "Review decision" })
    expect(within(group).getByRole("button", { name: "Request changes" })).toBeVisible()
    const box = strip()!
    expect(header.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(header).not.toContainElement(box)
    // The strip holds no action of its own here — only its (?).
    expect(within(box).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["About next step"])
    await waitFor(() => expect(stripLine()).toBe("Your turn: review V1, then approve & send or request changes."))
    expect(limeButtons()).toHaveLength(1)
  })

  // The header's Start / Submit for review (TaskGuidedActions, mocked out here) take the lime by the same limeAction:
  // on those statuses this page's own buttons stay outline, so the view never has two.
  it("Assigned, the editor: Start is the header's lime, so the upload stays outline; C1 on puts E1 in the (?)", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: ASSIGNED },
      asset: null,
      settings: { moveToReviewWhenReady: true },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: press Start, then upload your cut."))
    // TaskSyncServiceImpl Table A, E1: a cut finished before Start moves the task to Overdue, the managers are told.
    expect(screen.getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "Uploading before Start moves the task to Overdue and tells your manager."
    )
    const upload = screen.getByRole("button", { name: "Upload file" })
    expect(upload.className).toContain("h-8")
    expect(limeButtons()).toHaveLength(0)
  })

  it("Assigned with C1 off: the same line and no (?) — nothing moves the task on upload", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: ASSIGNED },
      asset: null,
      settings: { moveToReviewWhenReady: false },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: press Start, then upload your cut."))
    expect(screen.queryByRole("button", { name: "About next step" })).toBeNull()
  })

  it("In progress with a ready cut, the editor: Submit for review is the header's lime; New Version stays outline", async () => {
    await renderCase({ as: EDITOR, task: { status: IN_PROGRESS }, asset: { callerCanSendToClient: false } })
    await waitFor(() => expect(stripLine()).toBe("Submit for review when this cut is ready for a reviewer."))
    const upload = screen.getByRole("button", { name: "New Version" })
    expect(upload.className).not.toContain("text-primary-foreground")
    expect(limeButtons()).toHaveLength(0)
    expect(screen.queryByRole("group", { name: "Review decision" })).toBeNull()
  })

  it("Fixing internal feedback with no version: Confirm fix done isn't offered (its endpoint needs a version)", async () => {
    await renderCase({ as: EDITOR, task: { status: A3 }, asset: null, settings: { autoSubmitRevisedVersions: true } })
    await waitFor(() => expect(stripLine()).toBe("Your turn: upload a new version with the fixes."))
    expect(screen.queryByRole("button", { name: "Confirm fix done" })).toBeNull()
    expect(screen.queryByRole("group", { name: "Review decision" })).toBeNull()
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "Upload file" })])
  })

  it("Overdue, a board manager: the step is theirs, from the stage menu on the page", async () => {
    await renderCase({ as: SUPERVISOR, task: { status: OVERDUE } })
    await waitFor(() => expect(stripLine()).toBe("Your turn: decide what happens next, from the stage menu."))
    expect(screen.getByTestId("stage-select")).toHaveAttribute("data-can-edit", "true")
    expect(limeButtons()).toHaveLength(0)
  })

  it("Overdue, the editor: a manager decides, and the (?) says a new version doesn't change that", async () => {
    await renderCase({ as: EDITOR, task: { status: OVERDUE }, asset: { callerCanSendToClient: false } })
    await waitFor(() => expect(stripLine()).toBe("Mia decides what happens next."))
    expect(screen.getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "A new version doesn't move it out of Overdue — a manager does."
    )
    expect(screen.queryByTestId("stage-select")).toBeNull()
  })

  it("Submitted for review, the first cut still processing: the decisions wait for it, as the strip says", async () => {
    await renderCase({
      as: SUPERVISOR,
      asset: { pipelineStatus: "PROCESSING", headVersionId: null, headVersionNumber: null },
    })
    await waitFor(() => expect(stripLine()).toBe("This version is still processing."))
    expect(screen.getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "The decision opens once it's ready to watch."
    )
    // Nothing finished to send or send back yet (Approve & send would only answer 1562): no decision beside that line.
    expect(screen.queryByRole("group", { name: "Review decision" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Request changes" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Approve & send" })).toBeNull()
    expect(limeButtons()).toHaveLength(0)
  })

  it("A newer cut still processing behind a finished head: the decision stays on the head, and the strip names it", async () => {
    await renderCase({
      as: SUPERVISOR,
      asset: {
        versionId: "v-2",
        versionNumber: 2,
        pipelineStatus: "PROCESSING",
        headVersionId: "v-1",
        headVersionNumber: 1,
      },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: review V1, then approve & send or request changes."))
    const group = screen.getByRole("group", { name: "Review decision" })
    expect(within(group).getByRole("button", { name: "Request changes" })).toBeVisible()
    expect(limeButtons()).toEqual([within(group).getByRole("button", { name: "Approve & send" })])
  })

  it("A failed upload with nothing finished: no strip, never \"still processing\"", async () => {
    viewer.userId = EDITOR.userId
    viewer.role = EDITOR.role
    viewer.members = [MIA, EDDIE]
    vi.mocked(getTask).mockResolvedValue(ok({ ...TASK, managerId: "mgr", status: IN_PROGRESS } as TaskResponse))
    vi.mocked(getReviewAssetForTask).mockResolvedValue(
      ok({
        ...ASSET,
        pipelineStatus: "FAILED",
        headVersionId: null,
        headVersionNumber: null,
        callerCanSendToClient: false,
      } as TaskReviewAssetResponse)
    )
    render(<VideoReviewView taskId="task-1" />)
    // The page has settled: the task, the viewer and the roster are in (the chip carries the turn).
    await waitFor(() =>
      expect(document.querySelector('[data-slot="status-chip"]')).toHaveTextContent("In progress · with you")
    )
    // …and the version answer: the stage shows the failure.
    expect(await screen.findByText("This upload failed.")).toBeVisible()
    expect(strip()).toBeNull()
    expect(screen.queryByText(/still processing/)).toBeNull()
  })

  it("Nothing extra while the version answer is still loading: no strip, no Delivery link", async () => {
    viewer.userId = OWNER.userId
    viewer.role = OWNER.role
    vi.mocked(getTask).mockResolvedValue(
      ok({ ...TASK, productLink: "https://drive.example.com/file/abc" } as TaskResponse)
    )
    vi.mocked(getReviewAssetForTask).mockReturnValue(new Promise(() => {}))
    render(<VideoReviewView taskId="task-1" />)
    await screen.findByText("Launch cut")
    expect(strip()).toBeNull()
    expect(screen.queryByText("Delivery link")).toBeNull()
  })
})
