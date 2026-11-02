import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type {
  ReviewAssetVersionItem,
  ReviewAssetVersionsResponse,
  ReviewCommentResponse,
  TaskClientNoteResponse,
  TaskResponse,
  TaskReviewAssetResponse,
  WorkspaceSettingsResponse,
} from "@/lib/api"
import {
  ApiError,
  approveAndSendToClient,
  confirmReviewFixDone,
  getCommentUnreadCounts,
  getReviewAssetForTask,
  getReviewAssetVersions,
  getReviewClientComments,
  getReviewComments,
  getTask,
  getTaskClientNotes,
  getWorkspaceSettings,
} from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { NO_VERSION_SEND_BACK } from "@/lib/next-step"
import VideoReviewView, { productLinkLabel, submitAfterUploadStep } from "@/components/dashboard/video-review-view"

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
    turnFacts,
  }: {
    leftActions?: React.ReactNode
    status?: React.ReactNode
    rightActions?: React.ReactNode
    turnFacts?: { callerCanSendToClient?: boolean | null; settings?: { extendedEditorPermissions?: boolean | null } | null }
  }) => (
    <header
      data-testid="task-view-header"
      // CO-15 / CO-16: what the page hands the header for its turn words.
      data-turn-send={turnFacts ? String(turnFacts.callerCanSendToClient) : "(none)"}
      data-turn-extended={turnFacts ? String(turnFacts.settings?.extendedEditorPermissions) : "(none)"}
    >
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
vi.mock("@/components/dashboard/review/review-player-bar", () => ({
  REVIEW_SHORTCUTS: [], default: () => null, PlayerTool: () => null }))
// The versions popover has its own tests; here it lays out the per-cut tools this page passes in (Compare, CO-05).
vi.mock("@/components/dashboard/review/review-versions-popover", () => ({
  default: ({ footer }: { footer?: React.ReactNode }) => <div data-testid="versions-popover">{footer}</div>,
}))
vi.mock("@/components/dashboard/review-asset-status", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-stage-select", () => ({
  default: ({ canEdit, turn }: { canEdit: boolean; turn?: string | null }) => (
    <span
      data-testid="stage-select"
      data-can-edit={String(canEdit)}
      data-turn={turn === undefined ? "(from header)" : String(turn)}
    />
  ),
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
    confirmReviewFixDone: vi.fn(async () => ({ code: 200, message: "OK", data: {} })),
    getCommentUnreadCounts: vi.fn(async () => ({ code: 200, message: "OK", data: {} })),
    // At Sent to client the page asks once whether the client's link still works; left pending = the link is live.
    getReviewClientLink: vi.fn(() => new Promise(() => {})),
    getTaskClientNotes: vi.fn(),
  }
})

const DEFAULT_SETTINGS = { clientDownloadPolicy: "ALWAYS" } as WorkspaceSettingsResponse

beforeEach(() => {
  viewer.userId = "owner"
  viewer.role = "OWNER"
  viewer.members = []
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(DEFAULT_SETTINGS))
  // The reads a test may serve differently, back to one ready cut with no notes.
  vi.mocked(getReviewAssetVersions).mockImplementation(async () => ok({ versions: [VERSION] } as ReviewAssetVersionsResponse))
  vi.mocked(getReviewComments).mockImplementation(async () => ok([]))
  vi.mocked(getReviewClientComments).mockImplementation(async () => ok([]))
  vi.mocked(getCommentUnreadCounts).mockImplementation(async () => ok({}))
  // B2: by default the API has no client-notes route (a server before V101) — the page keeps the task's own note.
  vi.mocked(getTaskClientNotes).mockReset().mockRejectedValue(new ApiError(404, "Not Found"))
  vi.mocked(getReviewAssetVersions).mockClear()
  vi.mocked(getReviewComments).mockClear()
  vi.mocked(getCommentUnreadCounts).mockClear()
  vi.mocked(confirmReviewFixDone).mockClear()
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
      "Timecoded transcripts need a speech-to-text service, which isn't connected to this folder."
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

  it("WP3.D: the empty states are the design system's Empty — a title and one line", async () => {
    await renderPage()

    // No comment on the version yet: a title, then the one line that says what to do.
    const title = await screen.findByText(/^No comments( on V\d+)? yet$/)
    const empty = title.closest('[data-slot="empty"]')
    expect(empty).not.toBeNull()
    expect(within(empty as HTMLElement).getByText(/^(Play the video and press Comment to leave the first note\.|Press Comment to leave the first note on this page\.|It starts clean\.)$/)).toBeVisible()

    fireEvent.click(screen.getByRole("tab", { name: "Transcript" }))
    expect(screen.getByText("No transcript yet").closest('[data-slot="empty"]')).not.toBeNull()
  })
})

/* ---- WP1.D: the next-step strip, the decision area and its one lime button ---- */

const A3 = "Đang sửa feedback (nội bộ)" // Fixing internal feedback
const A4 = "Đã sửa feedback (nội bộ)" // Internal feedback fixed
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
  onOpenChat?: () => void
}

async function renderCase({ as, task = {}, asset = {}, settings = {}, variant = "page", onOpenChat }: Case) {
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
  const view = render(<VideoReviewView taskId="task-1" variant={variant} onOpenChat={onOpenChat} />)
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
      "Approve & send isn't yours here — this folder keeps sending to the client with a manager."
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
      "A cut that finishes processing before you press Start moves the task to Overdue and tells your manager."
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

/* ---- WP2.A: Open feedback wired in, Confirm fix done asks once, CO-04 / CO-05 ---- */

const V1 = { ...VERSION, id: "v-1", versionNumber: 1, current: false, commentCount: 3 } as ReviewAssetVersionItem
const V2 = { ...VERSION, id: "v-2", versionNumber: 2, current: true, fileName: "launch-v2.mp4" } as ReviewAssetVersionItem

function reviewNote(id: string, versionId: string, overrides: Partial<ReviewCommentResponse> = {}): ReviewCommentResponse {
  return {
    id,
    versionId,
    parentId: null,
    body: `note ${id}`,
    timecodeMs: null,
    durationMs: null,
    pageNumber: null,
    annotation: null,
    internal: true,
    authorId: "mgr",
    guestName: null,
    resolvedAt: null,
    resolvedById: null,
    editedAt: null,
    createdAt: "2026-10-16T08:00:00Z",
    attachments: [],
    reactions: [],
    ...overrides,
  }
}

/** Two ready cuts, V2 the head: Mia's two notes and the client's one on V1, one note of Mia's on V2. */
function serveTwoVersions({ v2Notes = true }: { v2Notes?: boolean } = {}) {
  vi.mocked(getReviewAssetVersions).mockImplementation(async () => ok({ versions: [V2, V1] } as ReviewAssetVersionsResponse))
  const team: Record<string, ReviewCommentResponse[]> = {
    "v-1": [
      reviewNote("n-intro", "v-1", { timecodeMs: 12_000, body: "Trim the intro" }),
      reviewNote("n-logo", "v-1", { timecodeMs: 41_000, body: "Logo too small" }),
    ],
    "v-2": v2Notes ? [reviewNote("n-music", "v-2", { timecodeMs: 5_000, body: "Music too loud" })] : [],
  }
  const client: Record<string, ReviewCommentResponse[]> = {
    "v-1": [
      reviewNote("n-client", "v-1", {
        timecodeMs: 3_000,
        body: "Swap the end card",
        guestName: "Mai",
        authorId: null,
        internal: false,
      }),
    ],
  }
  vi.mocked(getReviewComments).mockImplementation(async (id) => ok(team[id] ?? []))
  vi.mocked(getReviewClientComments).mockImplementation(async (id) => ok(client[id] ?? []))
}

const ON_V2 = { versionId: "v-2", versionNumber: 2, headVersionId: "v-2", headVersionNumber: 2 }

function openFeedbackRegion(): HTMLElement {
  return screen.getByRole("region", { name: "Open feedback" })
}

function feedbackNotes(region: HTMLElement): HTMLElement[] {
  return [...region.querySelectorAll<HTMLElement>('[data-slot="open-feedback-note"]')]
}

describe("VideoReviewView — Open feedback in the review panel (WP2.A)", () => {
  it("is a panel tab that loads only when shown; the editor reads V1's notes labelled V1 on A3", async () => {
    serveTwoVersions()
    await renderCase({ as: EDITOR, task: { status: A3 }, asset: { ...ON_V2, callerCanSendToClient: false } })
    const tab = await screen.findByRole("tab", { name: "Open feedback" })
    // Not shown: the page read its own version list once, and Open feedback asked for nothing.
    await waitFor(() => expect(getReviewAssetVersions).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole("region", { name: "Open feedback" })).toBeNull()
    expect(getReviewComments).not.toHaveBeenCalledWith("v-1")

    fireEvent.click(tab)
    const region = await screen.findByRole("region", { name: "Open feedback" })
    await waitFor(() => expect(feedbackNotes(region)).toHaveLength(4))
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(2)
    // Newest version first, then by moment.
    expect(feedbackNotes(region).map((n) => n.dataset.version)).toEqual(["2", "1", "1", "1"])
    const intro = feedbackNotes(region).find((n) => n.textContent?.includes("Trim the intro"))!
    expect(intro).toHaveTextContent("V1")
    expect(intro).toHaveAttribute("data-version", "1")
    expect(feedbackNotes(region).find((n) => n.textContent?.includes("Swap the end card"))).toHaveAttribute(
      "data-source",
      "client"
    )
    // The tab names its count once read (4 notes, no portal note).
    expect(screen.getByRole("tab", { name: "Open feedback" })).toHaveTextContent("4")
  })

  it("a click on a V1 note switches to V1 at its moment, and the list stays open", async () => {
    serveTwoVersions()
    await renderCase({ as: EDITOR, task: { status: A3 }, asset: { ...ON_V2, callerCanSendToClient: false } })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })
    fireEvent.click(await within(region).findByRole("button", { name: /Trim the intro/ }))

    // V1 is on screen: its threads are read and the player says which version it shows.
    await waitFor(() => expect(getReviewComments).toHaveBeenCalledWith("v-1"))
    expect(await screen.findByText("Viewing Version 1 and its feedback")).toBeVisible()
    expect(openFeedbackRegion()).toBeVisible()
    // Once V1's stream is attached, the player goes to the note's moment (12 s).
    const video = document.querySelector("video")!
    fireEvent(video, new Event("loadedmetadata"))
    expect(video.currentTime).toBe(12)
  })

  it("while CHANGES and clientReviewedAt are set, the portal note comes first: Client · portal · <date>", async () => {
    serveTwoVersions()
    await renderCase({
      as: EDITOR,
      task: {
        status: A6,
        clientReview: "CHANGES",
        clientFeedback: "Please use the new logo.",
        clientReviewedAt: `${new Date().getFullYear()}-10-18T09:00:00Z`,
      },
      asset: { ...ON_V2, callerCanSendToClient: false },
    })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })
    await waitFor(() => expect(feedbackNotes(region)).toHaveLength(4))
    const first = within(region).getByRole("list", { name: "Open notes" }).firstElementChild!
    expect(first).toHaveAttribute("data-slot", "open-feedback-portal-note")
    expect(first).toHaveTextContent(/Client.*portal.*Oct 18/)
    expect(first).toHaveTextContent("Please use the new logo.")
  })

  it("no portal note without a review time (a stale note from an earlier round, PLAN-REVIEW #3)", async () => {
    serveTwoVersions()
    await renderCase({
      as: EDITOR,
      task: { status: A6, clientReview: "CHANGES", clientFeedback: "Old round's note", clientReviewedAt: null },
      asset: { ...ON_V2, callerCanSendToClient: false },
    })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })
    await waitFor(() => expect(feedbackNotes(region)).toHaveLength(4))
    expect(region.querySelector('[data-slot="open-feedback-portal-note"]')).toBeNull()
    expect(region).not.toHaveTextContent("Old round's note")
  })

  it("the client banner links to Open feedback: the tab opens and its title takes focus", async () => {
    serveTwoVersions()
    await renderCase({
      as: EDITOR,
      task: { status: A6, clientReview: "CHANGES" },
      asset: { ...ON_V2, callerCanSendToClient: false },
    })
    fireEvent.click(await screen.findByRole("button", { name: "See open feedback" }))
    expect(screen.getByRole("tab", { name: "Open feedback" })).toHaveAttribute("aria-selected", "true")
    await waitFor(() => expect(screen.getByRole("heading", { name: "Open feedback" })).toHaveFocus())
  })

  it("Client messages are in Chat opens the task chat, with the Chat's unread count (getCommentUnreadCounts)", async () => {
    const onOpenChat = vi.fn()
    vi.mocked(getCommentUnreadCounts).mockResolvedValue(ok({ "task-1": 2 }))
    await renderCase({
      as: EDITOR,
      variant: "overlay",
      onOpenChat,
      task: { clientId: 7 },
      asset: { callerCanSendToClient: false },
    })
    expect(getCommentUnreadCounts).not.toHaveBeenCalled()

    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    await waitFor(() => expect(getCommentUnreadCounts).toHaveBeenCalledWith("ws-1", ["task-1"]))
    const link = await screen.findByRole("button", { name: /^Client messages are in Chat/ })
    await waitFor(() => expect(link).toHaveAccessibleName(/2 unread messages in Chat$/))
    fireEvent.click(link)
    expect(onOpenChat).toHaveBeenCalledTimes(1)
  })

  it("a task under no brand has no client to write: no Chat link, no unread read", async () => {
    await renderCase({ as: EDITOR, variant: "overlay", onOpenChat: vi.fn(), asset: { callerCanSendToClient: false } })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    await screen.findByRole("region", { name: "Open feedback" })
    expect(screen.queryByRole("button", { name: /Client messages are in Chat/ })).toBeNull()
    expect(getCommentUnreadCounts).not.toHaveBeenCalled()
  })

  it("the page variant has no Chat to open: no Chat link and no unread read", async () => {
    await renderCase({ as: EDITOR, task: { clientId: 7 }, asset: { callerCanSendToClient: false } })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    await screen.findByRole("region", { name: "Open feedback" })
    expect(screen.queryByRole("button", { name: /Client messages are in Chat/ })).toBeNull()
    expect(getCommentUnreadCounts).not.toHaveBeenCalled()
  })

  it("Supervisor: the same list; the decisions are unchanged", async () => {
    serveTwoVersions()
    await renderCase({ as: SUPERVISOR, asset: ON_V2 })
    const decisions = () =>
      within(screen.getByRole("group", { name: "Review decision" }))
        .getAllByRole("button")
        .map((b) => b.textContent)
    await waitFor(() => expect(decisions()).toEqual(["Request changes", "Approve & send"]))
    fireEvent.click(screen.getByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })
    await waitFor(() => expect(feedbackNotes(region)).toHaveLength(4))
    expect(decisions()).toEqual(["Request changes", "Approve & send"])
  })

  it("no tab when there's nothing to list (no version, no portal note)", async () => {
    await renderCase({ as: EDITOR, task: { status: IN_PROGRESS }, asset: null })
    expect(screen.queryByRole("tab", { name: "Open feedback" })).toBeNull()
  })
})

describe("VideoReviewView — Confirm fix done asks once (WP2.A, PLAN-REVIEW #7)", () => {
  it("lists the open notes per live version, says trashed versions' notes are resolved too, then confirms", async () => {
    serveTwoVersions({ v2Notes: false })
    const V3 = { ...V2, id: "v-3", versionNumber: 3 } as ReviewAssetVersionItem
    vi.mocked(getReviewAssetVersions).mockImplementation(async () =>
      ok({ versions: [V3, { ...V2, current: false }, V1] } as ReviewAssetVersionsResponse)
    )
    await renderCase({
      as: EDITOR,
      task: { status: A3 },
      asset: { versionId: "v-3", versionNumber: 3, headVersionId: "v-3", headVersionNumber: 3, callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: false },
    })
    fireEvent.click(screen.getByRole("button", { name: "Confirm fix done" }))
    const dialog = await screen.findByRole("dialog", { name: "Confirm fix done?" })
    expect(within(dialog).getByText("Open notes on live versions")).toBeVisible()
    expect(await within(dialog).findByText("V1: 3 open")).toBeVisible()
    expect(within(dialog).getByText("Notes on versions in the trash are resolved too.")).toBeVisible()
    expect(
      within(dialog).getByText("Confirming marks the open notes resolved and moves the task to Internal feedback fixed.")
    ).toBeVisible()
    // V3 is newer than V1, the newest version with open notes: the fix is uploaded.
    expect(within(dialog).queryByText("Upload your fix first?")).toBeNull()
    expect(confirmReviewFixDone).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm fix done" }))
    await waitFor(() => expect(confirmReviewFixDone).toHaveBeenCalledWith("asset-1"))
  })

  it("the editor, with no version newer than the notes: Upload your fix first? and an outline upload", async () => {
    serveTwoVersions()
    await renderCase({
      as: EDITOR,
      task: { status: A6, clientReview: "CHANGES" },
      asset: { ...ON_V2, callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: false },
    })
    fireEvent.click(screen.getByRole("button", { name: "Confirm fix done" }))
    const dialog = await screen.findByRole("dialog", { name: "Confirm fix done?" })
    expect(await within(dialog).findByText("V1: 3 open · V2: 1 open")).toBeVisible()
    expect(within(dialog).getByText(/moves the task to Client feedback fixed\./)).toBeVisible()
    expect(within(dialog).getByText("Upload your fix first?")).toBeVisible()
    const upload = within(dialog).getByRole("button", { name: "Upload a new version" })
    expect(upload.className).not.toContain("text-primary-foreground")

    // The upload is mocked: the client holds a live link (CHANGES), so the page's own "Upload a new version?" asks first.
    fireEvent.click(upload)
    expect(await screen.findByRole("dialog", { name: "Upload a new version?" })).toBeVisible()
    expect(confirmReviewFixDone).not.toHaveBeenCalled()
  })

  it("a board manager confirming for the editor: the same counts, no upload offered", async () => {
    serveTwoVersions()
    await renderCase({ as: SUPERVISOR, task: { status: A3 }, asset: ON_V2 })
    fireEvent.click(screen.getByRole("button", { name: "Confirm fix done" }))
    const dialog = await screen.findByRole("dialog", { name: "Confirm fix done?" })
    expect(await within(dialog).findByText("V1: 3 open · V2: 1 open")).toBeVisible()
    expect(within(dialog).getByText("No newer version yet")).toBeVisible()
    expect(within(dialog).queryByRole("button", { name: "Upload a new version" })).toBeNull()
  })

  it("the versions list can't be read: it says it couldn't count, never \"No open notes.\"", async () => {
    serveTwoVersions()
    vi.mocked(getReviewAssetVersions).mockImplementation(async () => {
      throw new Error("versions down")
    })
    await renderCase({ as: SUPERVISOR, task: { status: A3 }, asset: ON_V2 })
    fireEvent.click(screen.getByRole("button", { name: "Confirm fix done" }))
    const dialog = await screen.findByRole("dialog", { name: "Confirm fix done?" })
    expect(await within(dialog).findByText("Couldn't count the open notes.")).toBeVisible()
    expect(within(dialog).queryByText("No open notes.")).toBeNull()
    // What the server does holds either way (resolveAllOpenRootCommentsOfAsset): the notes, then the move.
    expect(
      within(dialog).getByText("Confirming marks the open notes resolved and moves the task to Internal feedback fixed.")
    ).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "Confirm fix done" })).toBeEnabled()
  })

  it("closes when the task moves on under it (T3 confirmed the fix as it finished): no stale confirmation", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      serveTwoVersions()
      const V3 = { ...V2, id: "v-3", versionNumber: 3, pipelineStatus: "PROCESSING" } as ReviewAssetVersionItem
      vi.mocked(getReviewAssetVersions).mockImplementation(async () =>
        ok({ versions: [V3, { ...V2, current: false }, V1] } as ReviewAssetVersionsResponse)
      )
      const processing = {
        versionId: "v-3",
        versionNumber: 3,
        pipelineStatus: "PROCESSING",
        headVersionId: "v-2",
        headVersionNumber: 2,
        callerCanSendToClient: false,
      } as const
      await renderCase({ as: EDITOR, task: { status: A3 }, asset: processing, settings: { autoSubmitRevisedVersions: true } })
      fireEvent.click(screen.getByRole("button", { name: "Confirm fix done" }))
      const dialog = await screen.findByRole("dialog", { name: "Confirm fix done?" })
      expect(await within(dialog).findByText("V1: 3 open · V2: 1 open")).toBeVisible()

      // V3 finishes; T3 moves the task to Internal feedback fixed and resolves the notes (Table A) — the step is gone.
      vi.mocked(getReviewAssetForTask).mockResolvedValue(
        ok({ ...ASSET, ...processing, pipelineStatus: "READY", headVersionId: "v-3", headVersionNumber: 3 } as TaskReviewAssetResponse)
      )
      vi.mocked(getTask).mockResolvedValue(ok({ ...TASK, managerId: "mgr", status: A4 } as TaskResponse))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000)
      })
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirm fix done?" })).toBeNull())
      expect(screen.queryByRole("button", { name: "Confirm fix done" })).toBeNull()
      expect(confirmReviewFixDone).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("VideoReviewView — the strip after an upload, the drop zone (WP2.A, #4 / #17)", () => {
  it("C1 off, the editor, a finished cut In progress: Your turn: submit V<n> for review.", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: IN_PROGRESS },
      asset: { callerCanSendToClient: false },
      settings: { moveToReviewWhenReady: false },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: submit V1 for review."))
    // No second Submit on the page: the header's guided button is the one (no NextReviewPrompt).
    expect(screen.queryByText("Ready for the next review?")).toBeNull()
    expect(limeButtons()).toHaveLength(0)
  })

  it("C1 on or unknown: the general line stands (a finished cut moves the task by itself, or nobody knows)", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: IN_PROGRESS },
      asset: { callerCanSendToClient: false },
      settings: { moveToReviewWhenReady: true },
    })
    await waitFor(() => expect(stripLine()).toBe("Submit for review when this cut is ready for a reviewer."))
    cleanup()
    await renderCase({ as: EDITOR, task: { status: IN_PROGRESS }, asset: { callerCanSendToClient: false } })
    await waitFor(() => expect(stripLine()).toBe("Submit for review when this cut is ready for a reviewer."))
  })

  it("C1 off but the client's request is open: never Submit (the fix is a new upload first)", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: "Revision", clientReview: "CHANGES" },
      asset: { callerCanSendToClient: false },
      settings: { moveToReviewWhenReady: false },
    })
    await waitFor(() => expect(stripLine()).not.toBe(""))
    expect(stripLine()).not.toMatch(/submit V1/i)
  })

  it("Assigned with nothing uploaded: the drop zone says Press Start first; C1 on puts E1 in its (?)", async () => {
    await renderCase({ as: EDITOR, task: { status: ASSIGNED }, asset: null, settings: { moveToReviewWhenReady: true } })
    expect(await screen.findByText("Press Start first")).toBeVisible()
    expect(screen.getByRole("button", { name: "About uploading for review" })).toHaveAccessibleDescription(
      "Upload a video for review. A cut that finishes processing before you press Start moves the task to Overdue and tells your manager."
    )
    cleanup()
    await renderCase({ as: EDITOR, task: { status: ASSIGNED }, asset: null, settings: { moveToReviewWhenReady: false } })
    expect(await screen.findByText("Press Start first")).toBeVisible()
    expect(screen.getByRole("button", { name: "About uploading for review" })).toHaveAccessibleDescription(
      "Upload a video for review."
    )
  })

  it("In progress with nothing uploaded: the usual drop prompt", async () => {
    await renderCase({ as: EDITOR, task: { status: IN_PROGRESS }, asset: null })
    expect(await screen.findByText("Drop your file here, or click to browse")).toBeVisible()
    expect(screen.queryByText("Press Start first")).toBeNull()
  })

  // BUG-S4-004: only a video can be submitted, so neither the words nor the file picker offer a PDF.
  it("offers video files only, in the picker and in the words", async () => {
    await renderCase({ as: EDITOR, task: { status: IN_PROGRESS }, asset: null })
    await screen.findByText("Drop your file here, or click to browse")
    expect(document.querySelector('input[type="file"]')).toHaveAttribute("accept", "video/*")
    expect(screen.getByRole("button", { name: "About uploading for review" })).toHaveAccessibleDescription(
      "Upload a video for review."
    )
    expect(document.body.textContent).not.toMatch(/video or PDF/)
  })
})

describe("VideoReviewView — one status per view and visible reasons (CO-04, CO-05)", () => {
  it("CO-04 page variant, a board manager: the stage menu replaces the chip and carries the turn", async () => {
    await renderCase({ as: SUPERVISOR })
    await waitFor(() => expect(screen.getByTestId("stage-select")).toHaveAttribute("data-turn", "with you"))
    expect(screen.getByTestId("stage-select")).toHaveAttribute("data-can-edit", "true")
    expect(document.querySelector('[data-slot="status-chip"]')).toBeNull()
    expect(screen.getAllByTestId("stage-select")).toHaveLength(1)
  })

  it("CO-04 overlay: the header gives the stage menu its turn (unchanged)", async () => {
    await renderCase({ as: SUPERVISOR, variant: "overlay" })
    expect(screen.getByTestId("stage-select")).toHaveAttribute("data-turn", "(from header)")
  })

  it("CO-05: why Compare versions is off is visible text, never a title=", async () => {
    await renderCase({ as: SUPERVISOR })
    const compare = within(screen.getByTestId("versions-popover")).getByRole("button", { name: "Compare versions" })
    expect(compare).toBeDisabled()
    expect(compare).not.toHaveAttribute("title")
    // The plan has no version compare in this test (useEntitlements → false).
    expect(screen.getByText("Version compare isn't on this plan.")).toBeVisible()
    expect(compare).toHaveAccessibleDescription("Version compare isn't on this plan.")
  })

  it("CO-05: Download is offered once a version is processed, never disabled with a hidden reason", async () => {
    await renderCase({ as: SUPERVISOR })
    expect(screen.getByRole("button", { name: "Download this version" })).toBeEnabled()
    cleanup()

    await renderCase({
      as: SUPERVISOR,
      asset: { pipelineStatus: "PROCESSING", headVersionId: null, headVersionNumber: null },
    })
    expect(screen.queryByRole("button", { name: "Download this version" })).toBeNull()
    expect(document.querySelector("[title^='Ready to download']")).toBeNull()
  })
})

describe("submitAfterUploadStep — the strip after an upload, true for every C1 value (Table A)", () => {
  const base = {
    status: IN_PROGRESS,
    isAssignee: true,
    guidedAction: "submit" as const,
    moveToReviewWhenReady: false,
    versionNumber: 3,
    ready: true,
  }

  it("C1 off, In progress or Revision, the assignee with a finished cut: Your turn: submit V<n> for review.", () => {
    expect(submitAfterUploadStep(base)).toEqual({
      line: "Your turn: submit V3 for review.",
      help: ["“Move to review when a cut is ready” is off in this folder, so a finished cut doesn't move the task."],
    })
    expect(submitAfterUploadStep({ ...base, status: "Revision" })?.line).toBe("Your turn: submit V3 for review.")
  })

  it.each([
    ["C1 on (the cut moves the task itself)", { moveToReviewWhenReady: true }],
    ["C1 unknown", { moveToReviewWhenReady: undefined }],
    ["C1 not read", { moveToReviewWhenReady: null }],
    ["not the assignee", { isAssignee: false }],
    ["no submit for this viewer (e.g. the client's request is open)", { guidedAction: null }],
    ["the cut is still processing", { ready: false }],
    ["no version number", { versionNumber: null }],
    ["Submitted for review", { status: "Đã nộp video (nội bộ)" }],
    ["Internal feedback fixed", { status: "Đã sửa feedback (nội bộ)" }],
    ["Assigned", { status: ASSIGNED, guidedAction: "start" as const }],
    ["no status", { status: null }],
  ])("%s: null, the general step stands", (_, change) => {
    expect(submitAfterUploadStep({ ...base, ...change })).toBeNull()
  })
})

describe("VideoReviewView — Confirm fix done counts are read as it opens (WP2.A)", () => {
  it("re-reads the open notes even when Open feedback was read before (someone may have resolved some since)", async () => {
    serveTwoVersions()
    await renderCase({ as: EDITOR, task: { status: A3 }, asset: { ...ON_V2, callerCanSendToClient: false } })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })
    await waitFor(() => expect(feedbackNotes(region)).toHaveLength(4))
    expect(getReviewAssetVersions).toHaveBeenCalledTimes(2)

    // Mia resolved V2's note meanwhile.
    serveTwoVersions({ v2Notes: false })
    fireEvent.click(screen.getByRole("button", { name: "Confirm fix done" }))
    const dialog = await screen.findByRole("dialog", { name: "Confirm fix done?" })
    await waitFor(() => expect(getReviewAssetVersions).toHaveBeenCalledTimes(3))
    expect(await within(dialog).findByText("V1: 3 open")).toBeVisible()
  })
})

/* ---- WP3.H: the new backend fields (B2, B4r) and the carry-over items CO-13, CO-15, CO-16 ---- */

describe("VideoReviewView — B2: every stored portal note in Open feedback", () => {
  it("lists them first, newest first, each with its version (\"Current\" on the head) and date, without the task's copy", async () => {
    serveTwoVersions()
    const year = new Date().getFullYear()
    const stored: TaskClientNoteResponse[] = [
      { id: "n2", source: "PORTAL", body: "Please use the new logo.", authorLabel: "Brand A", assetId: "asset-1", versionId: "v-2", versionNumber: 2, createdAt: `${year}-10-18T09:00:00` },
      { id: "n1", source: "PORTAL", body: "Shorter intro", authorLabel: "Brand A", assetId: "asset-1", versionId: "v-1", versionNumber: 1, createdAt: `${year}-10-10T09:00:00` },
    ]
    vi.mocked(getTaskClientNotes).mockResolvedValue(ok(stored))
    await renderCase({
      as: EDITOR,
      task: {
        status: A6,
        clientReview: "CHANGES",
        clientFeedback: "Please use the new logo.",
        clientReviewedAt: `${year}-10-18T09:00:00`,
      },
      asset: { ...ON_V2, callerCanSendToClient: false },
    })
    // Not read before the list shows.
    expect(getTaskClientNotes).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })
    await waitFor(() => expect(region.querySelectorAll('[data-slot="open-feedback-portal-note"]')).toHaveLength(2))
    expect(getTaskClientNotes).toHaveBeenCalledWith("task-1")
    const portal = [...region.querySelectorAll<HTMLElement>('[data-slot="open-feedback-portal-note"]')]
    expect(portal[0]).toHaveTextContent(/V2 · Current.*Client.*portal.*Oct 18.*Brand A.*Please use the new logo\./)
    expect(portal[1]).toHaveTextContent(/V1.*Client.*portal.*Oct 10.*Shorter intro/)
    // The task's own clientFeedback is the newest stored note: it isn't listed twice.
    expect(within(region).getAllByText("Please use the new logo.")).toHaveLength(1)
    const first = within(region).getByRole("list", { name: "Open notes" }).firstElementChild!
    expect(first).toBe(portal[0])
    await waitFor(() => expect(feedbackNotes(region)).toHaveLength(4))
    // The tab counts the list's own entries: 2 portal notes + 4 review notes.
    expect(screen.getByRole("tab", { name: "Open feedback" })).toHaveTextContent("6")
  })

  it("a server before V101: the task's own portal note, as before (only while the request is open and dated)", async () => {
    serveTwoVersions()
    await renderCase({
      as: EDITOR,
      task: {
        status: A6,
        clientReview: "CHANGES",
        clientFeedback: "Please use the new logo.",
        clientReviewedAt: `${new Date().getFullYear()}-10-18T09:00:00Z`,
      },
      asset: { ...ON_V2, callerCanSendToClient: false },
    })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })
    await waitFor(() => expect(feedbackNotes(region)).toHaveLength(4))
    const portal = region.querySelectorAll<HTMLElement>('[data-slot="open-feedback-portal-note"]')
    expect(portal).toHaveLength(1)
    expect(portal[0]).toHaveTextContent(/^Client· portal · Oct 18Please use the new logo\.$/)
  })
})

describe("VideoReviewView — B4r: who saved the link, and the note of the latest submission", () => {
  it("the editor's own submission by link: \"Submitted link\", with the note, who wrote it and the day", async () => {
    await renderCase({
      as: OWNER,
      task: {
        productLink: "https://drive.example.com/file/abc",
        productLinkSource: "EDITOR",
        submitNote: "Music is a placeholder.",
        submitNoteAt: "2026-10-21T09:30:00",
        submitNoteById: "editor",
      },
      asset: null,
    })
    const card = document.querySelector<HTMLElement>('[data-slot="submission"]')!
    expect(within(card).getByText("Submitted link")).toBeVisible()
    expect(within(card).queryByText("Delivery link")).toBeNull()
    expect(within(card).getByRole("link", { name: /drive\.example\.com\/file\/abc/ })).toHaveAttribute(
      "href",
      "https://drive.example.com/file/abc"
    )
    const note = card.querySelector<HTMLElement>('[data-slot="submit-note"]')!
    expect(note).toHaveTextContent(/^Submission note · Eddie · Oct 21, 2026Music is a placeholder\.$/)
  })

  it("a link a manager typed stays the neutral \"Delivery link\"", async () => {
    await renderCase({
      as: OWNER,
      task: { productLink: "https://drive.example.com/file/abc", productLinkSource: "MANAGER", submitNote: null },
      asset: null,
    })
    expect(screen.getByText("Delivery link")).toBeVisible()
    expect(screen.queryByText("Submitted link")).toBeNull()
    expect(document.querySelector('[data-slot="submit-note"]')).toBeNull()
  })

  it("a cut submitted with a note: the note under the step, \"You\" for its writer; no link row", async () => {
    await renderCase({
      as: EDITOR,
      task: {
        productLink: null,
        productLinkSource: null,
        submitNote: "  Colour pass still to come.  ",
        submitNoteAt: "2026-10-20T16:00:00",
        submitNoteById: "editor",
      },
      asset: { callerCanSendToClient: false },
    })
    await waitFor(() => expect(document.querySelector('[data-slot="submit-note"]')).not.toBeNull())
    const note = document.querySelector<HTMLElement>('[data-slot="submit-note"]')!
    expect(note).toHaveTextContent(/^Submission note · You · Oct 20, 2026Colour pass still to come\.$/)
    expect(document.querySelector('[data-slot="delivery-link"]')).toBeNull()
  })

  it("a writer who isn't on the roster is left out, never guessed", async () => {
    await renderCase({
      as: OWNER,
      task: { productLinkSource: null, submitNote: "Done.", submitNoteAt: "2026-10-20T16:00:00", submitNoteById: "someone-else" },
    })
    await waitFor(() => expect(document.querySelector('[data-slot="submit-note"]')).not.toBeNull())
    const note = document.querySelector<HTMLElement>('[data-slot="submit-note"]')!
    expect(note).toHaveTextContent(/^Submission note · Oct 20, 2026Done\.$/)
  })

  it("only while the task waits for a decision: none at Fixing internal feedback", async () => {
    await renderCase({
      as: EDITOR,
      task: { status: A3, productLinkSource: null, submitNote: "Old round's note", submitNoteAt: "2026-10-20T16:00:00", submitNoteById: "editor" },
      asset: { callerCanSendToClient: false },
    })
    expect(document.querySelector('[data-slot="submit-note"]')).toBeNull()
    expect(screen.queryByText("Old round's note")).toBeNull()
  })

  it("names the link by who saved it", () => {
    expect(productLinkLabel("EDITOR")).toBe("Submitted link")
    expect(productLinkLabel("MANAGER")).toBe("Delivery link")
    expect(productLinkLabel("REVIEW_LINK")).toBe("Delivery link")
    expect(productLinkLabel(null)).toBe("Delivery link")
    expect(productLinkLabel(undefined)).toBe("Delivery link")
  })
})

describe("VideoReviewView — CO-13: the fix is up with T3 off", () => {
  it("Fixing internal feedback, the editor: V1 holds the notes, V2 is up — press Confirm fix done, the one lime", async () => {
    serveTwoVersions({ v2Notes: false })
    await renderCase({
      as: EDITOR,
      task: { status: A3 },
      asset: { ...ON_V2, callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: false },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: press Confirm fix done."))
    expect(screen.getByRole("button", { name: "About next step" })).toHaveAccessibleDescription(
      "It marks the open notes resolved and moves the task to Internal feedback fixed."
    )
    const confirm = screen.getByRole("button", { name: "Confirm fix done" })
    expect(limeButtons()).toEqual([confirm])
    expect(screen.getByRole("button", { name: "New Version" }).className).not.toContain("text-primary-foreground")
  })

  it("the newest version still holds notes: upload first, as before (Upload stays the lime)", async () => {
    serveTwoVersions()
    await renderCase({
      as: EDITOR,
      task: { status: A3 },
      asset: { ...ON_V2, callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: false },
    })
    await waitFor(() => expect(getReviewComments).toHaveBeenCalledWith("v-2"))
    await waitFor(() => expect(stripLine()).toBe("Your turn: upload a new version, then press Confirm fix done."))
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "New Version" })])
  })

  it("T3 on or unknown, or a manager viewing: the notes aren't read for it and nothing changes", async () => {
    serveTwoVersions({ v2Notes: false })
    await renderCase({
      as: EDITOR,
      task: { status: A3 },
      asset: { ...ON_V2, callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: true },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: upload a new version with the fixes."))
    expect(getReviewComments).not.toHaveBeenCalledWith("v-1")
    cleanup()

    await renderCase({ as: SUPERVISOR, task: { status: A3 }, asset: ON_V2, settings: { autoSubmitRevisedVersions: false } })
    await waitFor(() => expect(stripLine()).toBe("With Eddie for fixes."))
    expect(getReviewComments).not.toHaveBeenCalledWith("v-1")
    expect(screen.getByRole("button", { name: "Confirm fix done" }).className).not.toContain("text-primary-foreground")
  })

  it("Client requested changes, the editor, no client mark: V2 is up — press Confirm fix done", async () => {
    serveTwoVersions({ v2Notes: false })
    await renderCase({
      as: EDITOR,
      task: { status: A6, clientReview: null },
      asset: { ...ON_V2, callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: false },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: press Confirm fix done."))
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "Confirm fix done" })])
  })

  it("Client requested changes with the client's mark: V2 is the cut the client saw (V1's notes left open) — upload, not Confirm", async () => {
    serveTwoVersions({ v2Notes: false })
    await renderCase({
      as: EDITOR,
      task: { status: A6, clientReview: "CHANGES" },
      asset: { ...ON_V2, callerCanSendToClient: false },
      settings: { autoSubmitRevisedVersions: false },
    })
    await waitFor(() => expect(stripLine()).toBe("Your turn: upload a new version with the fixes."))
    // The notes aren't read for it, and Upload stays the one lime.
    expect(getReviewComments).not.toHaveBeenCalledWith("v-1")
    expect(limeButtons()).toEqual([screen.getByRole("button", { name: "New Version" })])
    expect(screen.getByRole("button", { name: "Confirm fix done" }).className).not.toContain("text-primary-foreground")
  })
})

describe("VideoReviewView — CO-15 / CO-16: the header's turn from what the page read", () => {
  it("hands the overlay header the server's send answer and the board's switches", async () => {
    await renderCase({
      as: EDITOR,
      variant: "overlay",
      asset: { callerCanSendToClient: true },
      settings: { extendedEditorPermissions: true },
    })
    const header = screen.getByTestId("task-view-header")
    await waitFor(() => expect(header).toHaveAttribute("data-turn-extended", "true"))
    expect(header).toHaveAttribute("data-turn-send", "true")
  })

  it("no version yet: the send answer stays unknown (the header falls back to the board role)", async () => {
    await renderCase({ as: EDITOR, variant: "overlay", task: { status: IN_PROGRESS }, asset: null })
    expect(screen.getByTestId("task-view-header")).toHaveAttribute("data-turn-send", "undefined")
  })
})

describe("VideoReviewView — D13: a removed person keeps their name, with the marker", () => {
  const REMOVED_EDITOR = { assigneeRemoved: true, assigneeRemovedFrom: "AGENCY", assigneeRemovedName: "Eddie Lee" } as const

  it("page variant: the removed editor's chip says \"Removed from the agency\", one (?) explains, and it is never their turn", async () => {
    // The roster was read before the removal and still lists Eddie: the task's own fields win.
    await renderCase({ as: SUPERVISOR, task: { status: IN_PROGRESS, ...REMOVED_EDITOR } })
    const assigned = screen.getByText("Assigned to")
    const chip = assigned.querySelector<HTMLElement>('[data-slot="person-chip"]')!
    expect(chip).toHaveAttribute("data-removed", "AGENCY")
    expect(chip).toHaveTextContent("Eddie Lee · Removed from the agency")
    const tip = within(assigned).getByRole("button", { name: "About Removed from the agency" })
    expect(tip).toHaveAccessibleDescription(/assign the task to someone else\.$/)
    expect(screen.getAllByRole("button", { name: /^About (Removed from|No longer in)/ })).toHaveLength(1)
    // The stage menu's turn (a board manager's): nobody named, never "with Eddie".
    expect(screen.getByTestId("stage-select")).toHaveAttribute("data-turn", "null")
    expect(screen.getByText("Managed by")).toHaveTextContent("Managed byMIYou")
  })

  it("a Manager who left the folder: the folder wording, and the one (?) moves after them", async () => {
    await renderCase({
      as: OWNER,
      task: { ...REMOVED_EDITOR, managerRemoved: true, managerRemovedFrom: "FOLDER", managerRemovedName: "Mia" },
    })
    const managed = screen.getByText("Managed by")
    expect(managed.querySelector('[data-slot="person-chip"]')).toHaveTextContent("Mia · No longer in the folder")
    const tips = screen.getAllByRole("button", { name: /^About (Removed from|No longer in)/ })
    expect(tips).toHaveLength(1)
    expect(managed).toContainElement(tips[0])
    expect(tips[0]).toHaveAccessibleDescription(/assign the task to someone else and pick another Manager\.$/)
  })

  it("a Completed task: the (?) never offers reassigning (the server refuses it until reopened), only another Manager", async () => {
    await renderCase({
      as: OWNER,
      task: { status: "Hoàn tất", ...REMOVED_EDITOR, managerRemoved: true, managerRemovedFrom: "FOLDER", managerRemovedName: "Mia" },
    })
    const tip = screen.getByRole("button", { name: /^About (Removed from|No longer in)/ })
    expect(tip).toHaveAccessibleDescription(/They no longer get notifications about this task\. A folder Owner or Supervisor can pick another Manager\.$/)
    expect(tip).not.toHaveAccessibleDescription(/assign the task/)
  })

  it("nothing submitted yet: only a new assignee can submit, so the drop zone says to assign the task", async () => {
    viewer.userId = "mgr"
    viewer.role = "ADMIN"
    viewer.members = [MIA, EDDIE]
    vi.mocked(getTask).mockResolvedValue(ok({ ...TASK, managerId: "mgr", status: IN_PROGRESS, ...REMOVED_EDITOR } as TaskResponse))
    vi.mocked(getReviewAssetForTask).mockResolvedValue({ code: 200, message: "OK" } as Awaited<ReturnType<typeof getReviewAssetForTask>>)
    render(<VideoReviewView taskId="task-1" />)
    expect(await screen.findByText("Assign this task to someone before a video can be submitted.")).toBeVisible()
    expect(screen.queryByText(/^Only .* can submit/)).toBeNull()
  })

  it("a server before D13 (no fields): the roster names the people, as before", async () => {
    await renderCase({ as: SUPERVISOR, task: { status: IN_PROGRESS } })
    expect(screen.getByText("Assigned to")).toHaveTextContent("Eddie")
    expect(document.querySelector("[data-removed]")).toBeNull()
    expect(screen.queryByText(/Removed from|No longer in/)).toBeNull()
    expect(screen.getByTestId("stage-select")).toHaveAttribute("data-turn", "with Eddie")
  })
})
