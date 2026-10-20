import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ReviewAssetVersionItem, TaskResponse, TaskReviewAssetResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { approveAndSendToClient, getReviewAssetForTask, getTask } from "@/lib/api"
import VideoReviewView from "@/components/dashboard/video-review-view"

// The video review page with one ready cut waiting for the team's decision (A2), seen by a workspace owner. Media,
// drawing and the other panels have their own tests — here they only need to exist.
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }) }))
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
vi.mock("@/lib/hooks/use-entitlements", () => ({ useEntitlements: () => ({ hasFeature: () => false }) }))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ byId: new Map() }) }))
vi.mock("@/lib/hooks/use-signed-hls", () => ({
  useSignedHlsPlayback: () => null,
  qualityLevels: () => [],
  setQualityLevel: vi.fn(),
}))
vi.mock("@/components/dashboard/review/review-player-bar", () => ({ default: () => null, PlayerTool: () => null }))
vi.mock("@/components/dashboard/review/review-versions-popover", () => ({ default: () => null }))
vi.mock("@/components/dashboard/review-asset-status", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-stage-select", () => ({ default: () => null }))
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
  }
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
