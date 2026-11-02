import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type {
  ReviewAssetVersionItem,
  ReviewAssetVersionsResponse,
  ReviewCommentResponse,
  TaskResponse,
  TaskReviewAssetResponse,
  WorkspaceSettingsResponse,
} from "@/lib/api"
import {
  ApiError,
  createReviewComment,
  getReviewAssetForTask,
  getReviewAssetVersions,
  getReviewClientComments,
  getReviewComments,
  getTask,
  getTaskClientNotes,
  getWorkspaceSettings,
  reopenReviewComment,
  resolveReviewComment,
} from "@/lib/api"
import type { DrawingShape } from "@/lib/review-drawing"
import type { TimeRange } from "@/lib/review-range"
import { uploadFileForTaskReview } from "@/lib/review-upload"
import { installFakeVideo } from "@/lib/testing/fake-video"
import { toast } from "@/components/ui/toast"
import type { TimelineMarker } from "@/components/dashboard/review/review-player-bar"
import VideoReviewView from "@/components/dashboard/video-review-view"

/**
 * The review page's player behaviour, end to end through the page: what opening a note, writing one and the keyboard
 * do to the <video>, the drawing and the post. video-review-view.test.tsx covers the decisions around the player.
 *
 */

interface BarProps {
  currentTime: number
  speed: number
  markers: TimelineMarker[]
  activeMarkerId?: string | null
  range?: TimeRange | null
  playWindow?: { startMs: number; endMs: number; loop: boolean } | null
  shortcutsOpen?: boolean
  onToggleLoop?: () => void
  onCloseWindow?: () => void
  onSeek: (seconds: number) => void
  onScrub?: (seconds: number) => void
  onMarker: (marker: TimelineMarker) => void
  onRangeChange?: (range: TimeRange, previewMs: number) => void
}

const page = vi.hoisted(() => ({
  bar: null as unknown,
  addShape: null as ((shape: unknown) => void) | null,
  changeVersion: null as ((id: string) => void) | null,
}))
const bar = () => page.bar as BarProps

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
vi.mock("@/lib/hooks/use-entitlements", () => ({ useEntitlements: () => ({ hasFeature: () => true }) }))
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => ({ byId: new Map(), foldersByClient: new Map() }),
}))
vi.mock("@/lib/hooks/use-signed-hls", () => ({
  useSignedHlsPlayback: () => null,
  qualityLevels: () => [],
  setQualityLevel: vi.fn(),
}))
// The bar has its own tests: here it hands the test the props the page gave it, and the tools as plain buttons.
vi.mock("@/components/dashboard/review/review-player-bar", () => ({
  REVIEW_SHORTCUTS: [],
  default: (props: { tools?: React.ReactNode }) => {
    page.bar = props
    return <div data-testid="player-bar">{props.tools}</div>
  },
  PlayerTool: ({ label, onClick }: { label: string; onClick: () => void }) => (
    <button type="button" onClick={onClick}>
      {label}
    </button>
  ),
}))
vi.mock("@/components/dashboard/review/drawing-overlay", () => ({
  default: ({
    shapes,
    editable,
    onShapeAdd,
  }: {
    shapes: unknown[]
    editable?: boolean
    onShapeAdd?: (shape: unknown) => void
  }) => {
    page.addShape = onShapeAdd ?? null
    return <div data-testid="overlay" data-shapes={shapes.length} data-editable={String(!!editable)} />
  },
}))
vi.mock("@/components/dashboard/review/review-versions-popover", () => ({
  default: ({ onChange, footer }: { onChange: (id: string) => void; footer?: React.ReactNode }) => {
    page.changeVersion = onChange
    return <div>{footer}</div>
  },
}))
vi.mock("@/components/dashboard/review/pdf-page-view", () => ({ default: () => <div data-testid="pdf-page" /> }))
vi.mock("@/components/dashboard/review-asset-status", () => ({ default: () => null }))
vi.mock("@/components/dashboard/task-view/task-view-header", () => ({ default: () => null }))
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

vi.mock("@/lib/review-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/review-upload")>()),
  uploadFileForTaskReview: vi.fn(async () => {}),
}))

vi.mock("@/lib/api", async (importOriginal) => {
  const empty = async () => ({ code: 200, message: "OK", data: [] })
  return {
    ...(await importOriginal<typeof import("@/lib/api")>()),
    getTask: vi.fn(),
    getReviewAssetForTask: vi.fn(),
    getReviewAssetVersions: vi.fn(),
    getReviewComments: vi.fn(empty),
    getReviewClientComments: vi.fn(empty),
    getReviewAssetStatusHistory: vi.fn(empty),
    getTaskProjectFiles: vi.fn(() => new Promise(() => {})),
    getReviewPlaybackTicket: vi.fn(() => new Promise(() => {})),
    getWorkspaceSettings: vi.fn(),
    getCommentUnreadCounts: vi.fn(async () => ({ code: 200, message: "OK", data: {} })),
    getReviewClientLink: vi.fn(() => new Promise(() => {})),
    getTaskClientNotes: vi.fn(),
    createReviewComment: vi.fn(),
    resolveReviewComment: vi.fn(),
    reopenReviewComment: vi.fn(),
  }
})

const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })

const TASK = {
  id: "task-1",
  title: "Launch cut",
  workspaceId: "ws-1",
  status: "Đã nộp video (nội bộ)",
  kind: "MEDIA",
  version: 4,
  clientId: null,
  assigneeId: "editor",
  clientReview: null,
  clientDownloadGranted: false,
} as TaskResponse

const ASSET = {
  assetId: "asset-1",
  versionId: "v-2",
  versionNumber: 2,
  headVersionId: "v-2",
  headVersionNumber: 2,
  pipelineStatus: "READY",
  mediaKind: "VIDEO",
  fileName: "launch.mp4",
  statusId: null,
  rowVersion: 0,
  callerCanSendToClient: true,
} as unknown as TaskReviewAssetResponse

const V1 = {
  id: "v-1",
  versionNumber: 1,
  fileName: "launch-v1.mp4",
  pipelineStatus: "READY",
  current: false,
  commentCount: 1,
  durationMs: 60_000,
  createdAt: "2026-10-15T00:00:00Z",
} as ReviewAssetVersionItem
const V2 = { ...V1, id: "v-2", versionNumber: 2, current: true, fileName: "launch.mp4" } as ReviewAssetVersionItem

const RECT = { tool: "rect", color: "#ef4444", width: 0.006, x: 0.1, y: 0.1, w: 0.2, h: 0.2 } as DrawingShape
const DRAWING = { kind: "shapes", v: 2, items: [RECT] }

function note(id: string, versionId: string, overrides: Partial<ReviewCommentResponse> = {}): ReviewCommentResponse {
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
    authorId: "owner",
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

const WITH_DRAWING = note("n-drawn", "v-2", { timecodeMs: 3_000, body: "Circle this", annotation: DRAWING })
const PLAIN = note("n-plain", "v-2", { timecodeMs: 8_000, durationMs: 4_000, body: "Too long here" })

let fake: ReturnType<typeof installFakeVideo>

async function renderPage({
  team = [WITH_DRAWING, PLAIN],
  asset = ASSET,
  byVersion,
  task = TASK,
}: {
  team?: ReviewCommentResponse[]
  asset?: TaskReviewAssetResponse
  byVersion?: Record<string, ReviewCommentResponse[]>
  task?: TaskResponse
} = {}) {
  vi.mocked(getTask).mockResolvedValue(ok(task))
  vi.mocked(getReviewAssetForTask).mockResolvedValue(ok(asset))
  vi.mocked(getReviewComments).mockImplementation(async (id) => ok(byVersion ? (byVersion[id] ?? []) : team))
  render(<VideoReviewView taskId="task-1" />)
  await screen.findByRole("button", { name: "Approve & send" })
}

async function renderPlayer(options?: Parameters<typeof renderPage>[0]) {
  await renderPage(options)
  const video = await waitFor(() => {
    const element = document.querySelector("video")
    expect(element).not.toBeNull()
    return element as HTMLVideoElement
  })
  act(() => fake.loadMetadata(video))
  return video
}

const cardOf = (text: string) => screen.getByText(text).closest("[data-thread-id]") as HTMLElement
const overlay = () => screen.queryByTestId("overlay")
const seek = (seconds: number) => act(() => bar().onSeek(seconds))
const composerBox = () => screen.getByPlaceholderText(/Add a comment|Write a reply/) as HTMLTextAreaElement

function type(text: string) {
  fireEvent.change(composerBox(), { target: { value: text } })
}

async function send() {
  fireEvent.keyDown(composerBox(), { key: "Enter" })
  await waitFor(() => expect(createReviewComment).toHaveBeenCalled())
}

const sent = () => vi.mocked(createReviewComment).mock.calls.at(-1)!

beforeEach(() => {
  fake = installFakeVideo()
  // Notes are kept in this browser: one test's draft mustn't greet the next.
  localStorage.clear()
  page.bar = null
  page.addShape = null
  page.changeVersion = null
  // Drawing's toolbar and the composer's focus wait a frame; run them at once.
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0)
    return 0
  })
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    }
  )
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok({ clientDownloadPolicy: "ALWAYS" } as WorkspaceSettingsResponse))
  vi.mocked(getReviewAssetVersions).mockImplementation(async () => ok({ versions: [V2, V1] } as ReviewAssetVersionsResponse))
  vi.mocked(getReviewClientComments).mockImplementation(async () => ok([]))
  vi.mocked(getTaskClientNotes).mockReset().mockRejectedValue(new ApiError(404, "Not Found"))
  vi.mocked(createReviewComment)
    .mockReset()
    .mockImplementation(async (versionId, payload) => ok(note("n-new", versionId, { body: payload.body ?? null })))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("VideoReviewView player — opening a note", () => {
  it("a timeline marker pauses, goes to the moment, highlights the note and shows its drawing", async () => {
    const video = await renderPlayer()
    await act(async () => void (await video.play()))

    act(() => bar().onMarker(bar().markers.find((m) => m.id === WITH_DRAWING.id)!))

    expect(video.paused).toBe(true)
    expect(video.currentTime).toBe(3)
    expect(bar().activeMarkerId).toBe(WITH_DRAWING.id)
    expect(overlay()).toHaveAttribute("data-shapes", "1")
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it("a click on a card's button does that button's job and doesn't open the note", async () => {
    const video = await renderPlayer()

    fireEvent.click(within(cardOf("Too long here")).getByRole("button", { name: "Reply" }))

    expect(video.currentTime).toBe(0)
    expect(bar().activeMarkerId).toBeNull()
  })

  it("selecting a card's text doesn't open the note", async () => {
    const video = await renderPlayer()
    vi.spyOn(window, "getSelection").mockReturnValue({ toString: () => "Too long" } as Selection)

    fireEvent.click(screen.getByText("Too long here"))

    expect(video.currentTime).toBe(0)
  })

  it("a timecode pauses at the note's start and never plays on by itself", async () => {
    const video = await renderPlayer()
    await act(async () => void (await video.play()))

    fireEvent.click(within(cardOf("Too long here")).getByRole("button", { name: /Go to/ }))

    expect(video.paused).toBe(true)
    expect(video.currentTime).toBe(8)
    expect(bar().activeMarkerId).toBe(PLAIN.id)
  })

  it("the Drawing button goes to the note's frame and shows the drawing", async () => {
    const video = await renderPlayer()

    fireEvent.click(within(cardOf("Circle this")).getByRole("button", { name: "Drawing" }))

    expect(video.currentTime).toBe(3)
    expect(overlay()).toHaveAttribute("data-shapes", "1")
  })

  it("Open feedback on the version on screen goes to the note and shows its drawing", async () => {
    const video = await renderPlayer({ byVersion: { "v-2": [WITH_DRAWING, PLAIN] } })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })

    fireEvent.click(await within(region).findByRole("button", { name: /Circle this/ }))

    expect(video.currentTime).toBe(3)
    expect(overlay()).toHaveAttribute("data-shapes", "1")
    expect(region).toBeVisible()
  })

  it("Open feedback on another version switches to it at the note's moment", async () => {
    await renderPlayer({ byVersion: { "v-1": [note("n-old", "v-1", { timecodeMs: 12_000, body: "Old note" })] } })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })

    fireEvent.click(await within(region).findByRole("button", { name: /Old note/ }))

    expect(await screen.findByText("Viewing Version 1 and its feedback")).toBeVisible()
    const video = document.querySelector("video")!
    act(() => fake.loadMetadata(video))
    expect(video.currentTime).toBe(12)
  })

  it("clicking a card's body opens the note, as a timecode does", async () => {
    const video = await renderPlayer()

    fireEvent.click(screen.getByText("Too long here"))

    expect(video.currentTime).toBe(8)
    expect(bar().activeMarkerId).toBe(PLAIN.id)
  })

  it("a timecode shows the note's drawing without a second click", async () => {
    await renderPlayer()

    fireEvent.click(within(cardOf("Circle this")).getByRole("button", { name: /Go to/ }))

    expect(overlay()).toHaveAttribute("data-shapes", "1")
  })

  it("opening a note with no drawing takes the previous note's drawing away", async () => {
    await renderPlayer()
    act(() => bar().onMarker(bar().markers.find((m) => m.id === WITH_DRAWING.id)!))

    fireEvent.click(within(cardOf("Too long here")).getByRole("button", { name: /Go to/ }))

    expect(overlay()).toBeNull()
  })

  it("seeking away from a note's frame takes its drawing off the picture", async () => {
    await renderPlayer()
    act(() => bar().onMarker(bar().markers.find((m) => m.id === WITH_DRAWING.id)!))

    seek(20)

    expect(overlay()).toBeNull()
  })

  it("starting a new note takes the previous note's drawing away", async () => {
    await renderPlayer()
    act(() => bar().onMarker(bar().markers.find((m) => m.id === WITH_DRAWING.id)!))
    seek(20)

    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    expect(overlay()).toBeNull()
  })

  it("a new note on the very frame of an open note still starts clean", async () => {
    await renderPlayer()
    act(() => bar().onMarker(bar().markers.find((m) => m.id === WITH_DRAWING.id)!))
    expect(overlay()).toHaveAttribute("data-shapes", "1")

    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    expect(overlay()).toBeNull()
  })

  it("coming back to a note's frame brings its drawing back, and playing takes it off", async () => {
    const video = await renderPlayer()
    act(() => bar().onMarker(bar().markers.find((m) => m.id === WITH_DRAWING.id)!))
    seek(20)
    seek(3)
    expect(overlay()).toHaveAttribute("data-shapes", "1")

    await act(async () => void (await video.play()))

    expect(overlay()).toBeNull()
  })

  it("a range note with a drawing opens on the drawing's own frame, inside the range", async () => {
    const drawn = note("n-inside", "v-2", {
      timecodeMs: 8_000,
      durationMs: 4_000,
      body: "Drawn at ten",
      annotation: { ...DRAWING, atMs: 10_000 },
    })
    const video = await renderPlayer({ team: [drawn] })

    fireEvent.click(within(cardOf("Drawn at ten")).getByRole("button", { name: /Go to/ }))

    expect(video.currentTime).toBe(10)
    expect(overlay()).toHaveAttribute("data-shapes", "1")
    expect(bar().activeMarkerId).toBe(drawn.id)
  })

  it("Open feedback on another version shows the note's drawing too", async () => {
    await renderPlayer({
      byVersion: { "v-1": [note("n-old", "v-1", { timecodeMs: 12_000, body: "Old note", annotation: DRAWING })] },
    })
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })

    fireEvent.click(await within(region).findByRole("button", { name: /Old note/ }))
    await screen.findByText("Viewing Version 1 and its feedback")
    act(() => fake.loadMetadata(document.querySelector("video")!))

    await waitFor(() => expect(overlay()).toHaveAttribute("data-shapes", "1"))
  })
})

describe("VideoReviewView player — writing a note", () => {
  it("Comment pauses, and the note goes out at the playhead", async () => {
    const video = await renderPlayer({ team: [] })
    await act(async () => void (await video.play()))
    seek(12)

    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    expect(video.paused).toBe(true)
    type("Trim this")
    await send()

    expect(sent()[0]).toBe("v-2")
    expect(sent()[1]).toMatchObject({ body: "Trim this", timecodeMs: 12_000 })
    expect(sent()[1].durationMs).toBeUndefined()
  })

  it("a range goes out as its start and its length", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    act(() => bar().onRangeChange!({ startMs: 2_000, endMs: 5_000 }, 5_000))
    type("This stretch")
    await send()

    expect(sent()[1]).toMatchObject({ body: "This stretch", timecodeMs: 2_000, durationMs: 3_000 })
  })

  it("a drawing goes out on the frame it was drawn on, even with the playhead elsewhere", async () => {
    await renderPlayer({ team: [] })
    seek(7)
    fireEvent.click(screen.getByRole("button", { name: "Draw" }))
    act(() => page.addShape!(RECT))
    fireEvent.click(within(document.body).getAllByRole("button", { name: "Done" })[0])
    seek(30)
    type("See the circle")
    await send()

    expect(sent()[1]).toMatchObject({ timecodeMs: 7_000, annotation: { kind: "shapes", v: 2, items: [RECT] } })
  })

  it("a drawing inside a range goes out with its own frame, and the note with the range's start", async () => {
    await renderPlayer({ team: [] })
    seek(10)
    fireEvent.click(screen.getByRole("button", { name: "Draw" }))
    act(() => page.addShape!(RECT))
    act(() => bar().onRangeChange!({ startMs: 8_000, endMs: 12_000 }, 10_000))
    type("Inside the range")
    await send()

    expect(sent()[1]).toMatchObject({
      timecodeMs: 8_000,
      durationMs: 4_000,
      annotation: { kind: "shapes", v: 2, items: [RECT], atMs: 10_000 },
    })
  })

  it("a reply points at its thread and carries no moment", async () => {
    await renderPlayer()
    fireEvent.click(within(cardOf("Circle this")).getByRole("button", { name: "Reply" }))
    type("On it")
    await send()

    expect(sent()[1]).toMatchObject({ body: "On it", parentId: WITH_DRAWING.id })
    expect(sent()[1].timecodeMs).toBeUndefined()
  })

  it("a failed post keeps the note and says why", async () => {
    vi.mocked(createReviewComment).mockRejectedValue(new ApiError(400, "nope", 1295))
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Keep me")
    await send()

    expect(await screen.findByText("That moment is outside the video.")).toBeVisible()
    expect(composerBox().value).toBe("Keep me")
  })

  it("Escape closes the composer: the note waits, range and all, for the next Comment", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    act(() => bar().onRangeChange!({ startMs: 2_000, endMs: 5_000 }, 5_000))
    type("Half a thought")

    fireEvent.keyDown(composerBox(), { key: "Escape" })
    expect(screen.queryByPlaceholderText(/Add a comment/)).toBeNull()
    expect(bar().range).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    expect(composerBox().value).toBe("Half a thought")
    expect(bar().range).toEqual({ startMs: 2_000, endMs: 5_000 })
  })

  it("switching version asks nothing: the note waits on its version and comes back with it", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Draft on V2")

    act(() => page.changeVersion!("v-1"))
    await screen.findByText("Viewing Version 1 and its feedback")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByPlaceholderText(/Add a comment/)).toBeNull()

    act(() => page.changeVersion!("v-2"))
    await waitFor(() => expect(composerBox().value).toBe("Draft on V2"))
  })

  it("a newer cut arriving mid-note doesn't move the page: the note stays on the cut it's about", async () => {
    await renderPlayer({ team: [], task: { ...TASK, assigneeId: "owner" } })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("About V2")

    const newHead = { ...ASSET, versionId: "v-3", versionNumber: 3, headVersionId: "v-3", headVersionNumber: 3 }
    vi.mocked(getReviewAssetForTask).mockResolvedValue(ok(newHead as TaskReviewAssetResponse))
    const picker = document.querySelector('input[type="file"][accept="video/*"]') as HTMLInputElement
    fireEvent.change(picker, { target: { files: [new File(["x"], "cut-3.mp4", { type: "video/mp4" })] } })
    await waitFor(() => expect(uploadFileForTaskReview).toHaveBeenCalled())

    expect(await screen.findByText("Viewing Version 2 and its feedback")).toBeVisible()
    expect(composerBox().value).toBe("About V2")
    await send()
    expect(sent()[0]).toBe("v-2")
  })

  it("Use moves the note to the playhead, and only when asked", async () => {
    await renderPlayer({ team: [] })
    seek(12)
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Trim this")
    seek(20)

    fireEvent.click(screen.getByRole("button", { name: "Use 0:20" }))
    await send()

    expect(sent()[1]).toMatchObject({ timecodeMs: 20_000 })
  })

  it("the note's moment goes back to the frame it points at", async () => {
    const video = await renderPlayer({ team: [] })
    seek(12)
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Trim this")
    seek(20)

    fireEvent.click(screen.getByRole("button", { name: "0:12" }))

    expect(video.currentTime).toBe(12)
  })

  it("a note that stopped the video plays on when sent; one written on a stopped video stays stopped", async () => {
    const video = await renderPlayer({ team: [] })
    await act(async () => void (await video.play()))
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("While watching")
    await send()
    await waitFor(() => expect(video.paused).toBe(false))

    act(() => video.pause())
    vi.mocked(createReviewComment).mockClear()
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("While stopped")
    await send()
    await waitFor(() => expect(screen.queryByPlaceholderText(/Add a comment/)).toBeNull())
    expect(video.paused).toBe(true)
  })

  it("Discard throws the note away with no question, and Undo brings it back", async () => {
    const added = vi.spyOn(toast, "add")
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Not this one")

    fireEvent.click(screen.getByRole("button", { name: "Discard" }))

    expect(screen.queryByPlaceholderText(/Add a comment/)).toBeNull()
    expect(screen.queryByRole("dialog")).toBeNull()
    const undo = added.mock.calls.at(-1)![0].actionProps!
    act(() => undo.onClick!({} as never))
    expect(composerBox().value).toBe("Not this one")
  })

  it("a reload finds the note where it was left", async () => {
    await renderPlayer({ team: [] })
    seek(12)
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Don't lose me")
    await waitFor(() => expect(localStorage.length).toBeGreaterThan(0))
    cleanup()

    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    expect(composerBox().value).toBe("Don't lose me")
    await send()
    expect(sent()[1]).toMatchObject({ timecodeMs: 12_000 })
  })

  it("the composer sits at the foot of the panel, not over the picture", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    expect(composerBox().closest("aside")).not.toBeNull()
  })

  it("the moment stays put once the note has words, wherever the playhead goes", async () => {
    await renderPlayer({ team: [] })
    seek(12)
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Trim this")
    seek(20)
    await send()

    expect(sent()[1]).toMatchObject({ timecodeMs: 12_000 })
  })

  it("a reply being written never turns into a new note", async () => {
    await renderPlayer()
    fireEvent.click(within(cardOf("Circle this")).getByRole("button", { name: "Reply" }))
    type("Half a reply")

    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    expect(composerBox().value).toBe("")
  })

  it("text left in a closed composer never moves to another version", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Meant for V2")
    fireEvent.keyDown(composerBox(), { key: "Escape" })

    act(() => page.changeVersion!("v-1"))
    await screen.findByText("Viewing Version 1 and its feedback")
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    expect(composerBox().value).toBe("")
  })

  it("a finished drawing stays on the frame while the note is written", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Draw" }))
    act(() => page.addShape!(RECT))

    fireEvent.click(within(document.body).getAllByRole("button", { name: "Done" })[0])

    expect(overlay()).toHaveAttribute("data-shapes", "1")
  })
})

describe("VideoReviewView player — a range note plays within its range", () => {
  const openRange = () => act(() => bar().onMarker(bar().markers.find((m) => m.id === PLAIN.id)!))

  it("opening it holds playback to the range and never starts it", async () => {
    const video = await renderPlayer()

    openRange()

    expect(bar().playWindow).toEqual({ versionId: "v-2", startMs: 8_000, endMs: 12_000, loop: false })
    expect(video.paused).toBe(true)
    expect(video.currentTime).toBe(8)
  })

  it("stops at the end of the range", async () => {
    const video = await renderPlayer()
    openRange()
    await act(async () => void video.play())

    act(() => fake.tick(video, 12.1))

    expect(video.paused).toBe(true)
    expect(video.currentTime).toBe(12)
  })

  it("Loop goes round, and × ends it from the bar", async () => {
    const video = await renderPlayer()
    openRange()
    act(() => bar().onToggleLoop!())
    await act(async () => void video.play())

    act(() => fake.tick(video, 12.1))
    expect(video.currentTime).toBe(8)
    expect(video.paused).toBe(false)

    act(() => bar().onCloseWindow!())
    act(() => fake.tick(video, 13))
    expect(video.paused).toBe(false)
    expect(bar().playWindow).toBeNull()
  })

  it("a seek outside it ends it, and one inside doesn't", async () => {
    await renderPlayer()
    openRange()

    seek(9)
    expect(bar().playWindow).not.toBeNull()

    seek(30)
    expect(bar().playWindow).toBeNull()
    expect(bar().activeMarkerId).toBe(PLAIN.id)
  })

  it("a note at one moment holds nothing", async () => {
    await renderPlayer()

    act(() => bar().onMarker(bar().markers.find((m) => m.id === WITH_DRAWING.id)!))

    expect(bar().playWindow).toBeNull()
  })

  it("a range note just sent doesn't take the playback over", async () => {
    await renderPlayer({ team: [] })
    vi.mocked(createReviewComment).mockImplementation(async (versionId) =>
      ok(note("n-new", versionId, { body: "Sent", timecodeMs: 2_000, durationMs: 3_000 }))
    )
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    act(() => bar().onRangeChange!({ startMs: 2_000, endMs: 5_000 }, 5_000))
    type("Sent")

    await send()

    await waitFor(() => expect(bar().activeMarkerId).toBe("n-new"))
    expect(bar().playWindow).toBeNull()
  })
})

describe("VideoReviewView player — dragging a range", () => {
  it("shows the frame in hand, and stops the video", async () => {
    const video = await renderPlayer({ team: [] })
    await act(async () => void video.play())

    act(() => bar().onRangeChange!({ startMs: 2_000, endMs: 5_000 }, 5_000))

    expect(video.currentTime).toBe(5)
    expect(video.paused).toBe(true)
    expect(bar().currentTime).toBe(5)
  })

  it("that stopped the video, so sending plays on", async () => {
    const video = await renderPlayer({ team: [] })
    await act(async () => void video.play())
    act(() => bar().onRangeChange!({ startMs: 2_000, endMs: 5_000 }, 5_000))
    type("This stretch")

    await send()

    await waitFor(() => expect(video.paused).toBe(false))
  })

  it("called off, a range that wasn't there leaves nothing behind", async () => {
    const video = await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    const point = bar().range!
    act(() => bar().onRangeChange!({ startMs: point.startMs, endMs: 5_000 }, 5_000))

    act(() => bar().onRangeChange!(point, 0))
    act(() => void video.dispatchEvent(new Event("seeked")))

    expect(bar().range).toEqual(point)
    type("Just here")
    await send()
    expect(sent()[1].timecodeMs).toBe(0)
    expect(sent()[1].durationMs).toBeUndefined()
  })
})

describe("VideoReviewView player — filters", () => {
  const OPEN = note("n-open", "v-2", { timecodeMs: 2_000, body: "Still to do" })
  const DONE = note("n-done", "v-2", {
    timecodeMs: 6_000,
    body: "Already fixed",
    resolvedAt: "2026-10-17T08:00:00Z",
  })
  const statusTab = (name: RegExp) =>
    within(screen.getByRole("group", { name: "Filter comments" })).getByRole("button", { name })
  const markerIds = () => bar().markers.map((m) => m.id)

  function search(text: string) {
    fireEvent.click(screen.getByRole("button", { name: "Search comments" }))
    fireEvent.change(screen.getByRole("textbox", { name: "Search comments" }), { target: { value: text } })
  }

  it("the timeline shows what the list shows", async () => {
    await renderPlayer({ team: [OPEN, DONE] })
    expect(markerIds()).toEqual(["n-open", "n-done"])

    fireEvent.click(statusTab(/^Open/))
    expect(markerIds()).toEqual(["n-open"])
    expect(screen.queryByText("Already fixed")).toBeNull()

    fireEvent.click(statusTab(/^Resolved/))
    expect(markerIds()).toEqual(["n-done"])
    expect(screen.queryByText("Still to do")).toBeNull()
  })

  it("a search narrows the timeline too, and the counts with it", async () => {
    await renderPlayer({ team: [OPEN, DONE] })

    search("fixed")

    expect(markerIds()).toEqual(["n-done"])
    expect(statusTab(/^Resolved/)).toHaveTextContent("1")
    expect(statusTab(/^Open/)).not.toHaveTextContent("1")
  })

  it("says how much is left, and what's on that isn't on show elsewhere", async () => {
    await renderPlayer({ team: [OPEN, DONE] })

    search("fixed")

    expect(screen.getByText("1 of 2")).toBeVisible()
    expect(screen.getByRole("button", { name: 'Remove filter: "fixed"' })).toBeVisible()
  })

  it("a chip takes just its own filter off", async () => {
    await renderPlayer({ team: [OPEN, DONE] })
    fireEvent.click(statusTab(/^Resolved/))
    search("fixed")

    fireEvent.click(screen.getByRole("button", { name: 'Remove filter: "fixed"' }))

    expect(screen.getByText("1 of 2")).toBeVisible()
    expect(statusTab(/^Resolved/)).toHaveAttribute("aria-pressed", "true")
  })

  it("Clear filters brings everything back", async () => {
    await renderPlayer({ team: [OPEN, DONE] })
    fireEvent.click(statusTab(/^Resolved/))
    search("zzz")

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))

    expect(markerIds()).toEqual(["n-open", "n-done"])
    expect(statusTab(/^All/)).toHaveAttribute("aria-pressed", "true")
    expect(screen.queryByRole("textbox", { name: "Search comments" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull()
  })

  it("nothing matching isn't the same as nothing written", async () => {
    await renderPlayer({ team: [OPEN, DONE] })

    search("zzz")

    expect(screen.getByText("No comments match your search.")).toBeVisible()
    expect(screen.queryByText("No comments yet")).toBeNull()
  })

  it("opening a note the filters are hiding brings it back, and leaves the other filters on", async () => {
    await renderPlayer({ byVersion: { "v-2": [OPEN, DONE] } })
    fireEvent.click(statusTab(/^Resolved/))
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })

    fireEvent.click(await within(region).findByRole("button", { name: /Still to do/ }))
    fireEvent.click(screen.getByRole("tab", { name: "Review" }))

    expect(statusTab(/^All/)).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("Still to do")).toBeVisible()
  })

  it("a filter that takes the open note away says so, with a way back", async () => {
    await renderPlayer({ team: [OPEN, DONE] })
    act(() => bar().onMarker(bar().markers.find((m) => m.id === "n-open")!))

    fireEvent.click(statusTab(/^Resolved/))
    expect(screen.getByText("The open note is filtered out.")).toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Show it" }))
    expect(screen.getByText("Still to do")).toBeVisible()
  })

  it("no filter on, no bar", async () => {
    await renderPlayer({ team: [OPEN, DONE] })

    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull()
  })
})

describe("VideoReviewView player — resolving", () => {
  const OPEN = note("n-open", "v-2", { timecodeMs: 2_000, body: "Still to do" })

  it("offers Undo, and Undo puts the note back as it was", async () => {
    const added = vi.spyOn(toast, "add")
    const resolved = { ...OPEN, resolvedAt: "2026-10-17T08:00:00Z" }
    vi.mocked(resolveReviewComment).mockResolvedValue(ok(resolved))
    vi.mocked(reopenReviewComment).mockResolvedValue(ok(OPEN))
    await renderPlayer({ team: [OPEN] })

    fireEvent.click(screen.getByRole("button", { name: "Mark as resolved" }))
    await waitFor(() => expect(added).toHaveBeenCalled())
    expect(screen.getByRole("button", { name: "Reopen" })).toBeVisible()

    await act(async () => void added.mock.calls.at(-1)![0].actionProps!.onClick!({} as never))

    expect(reopenReviewComment).toHaveBeenCalledWith("n-open")
    expect(await screen.findByRole("button", { name: "Mark as resolved" })).toBeVisible()
    expect(screen.getByText("Still to do")).toBeVisible()
  })

  it("reopening needs no Undo: nothing went anywhere", async () => {
    const added = vi.spyOn(toast, "add")
    const done = { ...OPEN, resolvedAt: "2026-10-17T08:00:00Z" }
    vi.mocked(reopenReviewComment).mockResolvedValue(ok(OPEN))
    await renderPlayer({ team: [done] })

    fireEvent.click(screen.getByRole("button", { name: "Reopen" }))

    await screen.findByRole("button", { name: "Mark as resolved" })
    expect(added).not.toHaveBeenCalled()
  })
})

describe("VideoReviewView player — notes on other versions", () => {
  it("stay a click away while this version has notes of its own", async () => {
    await renderPlayer({ team: [PLAIN] })

    expect(screen.getByText("1 comment on other versions")).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "View Version 1" }))

    await waitFor(() => expect(vi.mocked(getReviewComments).mock.calls.map(([id]) => id)).toContain("v-1"))
  })

  it("Compare is offered next to it", async () => {
    await renderPlayer({ team: [PLAIN] })

    expect(screen.getByRole("button", { name: "Compare" })).toBeVisible()
  })

  it("no notes anywhere else, no row", async () => {
    vi.mocked(getReviewAssetVersions).mockImplementation(async () =>
      ok({ versions: [V2, { ...V1, commentCount: 0 }] } as ReviewAssetVersionsResponse)
    )
    await renderPlayer({ team: [PLAIN] })

    expect(screen.queryByText(/on other versions/)).toBeNull()
  })
})

describe("VideoReviewView player — Compare", () => {
  // Compare keeps its own frame loop going: a stub that runs at once would never come back.
  beforeEach(() => vi.stubGlobal("requestAnimationFrame", () => 0))

  async function openCompare() {
    fireEvent.click(await screen.findByRole("button", { name: "Compare versions" }))
    await screen.findByRole("region", { name: "Compare versions" })
  }

  it("a note goes on the side picked, at the shared moment, and says which cut it's on", async () => {
    await renderPlayer({ team: [] })
    seek(12)
    await openCompare()

    fireEvent.click(screen.getByRole("button", { name: "Comment on Version 1" }))
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    expect(screen.getByText("Commenting on V1 · launch-v1.mp4")).toBeVisible()
    type("Better in the first cut")
    await send()
    expect(sent()[0]).toBe("v-1")
    expect(sent()[1]).toMatchObject({ body: "Better in the first cut", timecodeMs: 12_000 })
  })

  it("changing side takes the note along", async () => {
    await renderPlayer({ team: [] })
    await openCompare()
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Half a thought")

    fireEvent.click(screen.getByRole("button", { name: "Comment on Version 1" }))

    expect(screen.getByText("Commenting on V1 · launch-v1.mp4")).toBeVisible()
    expect(composerBox().value).toBe("Half a thought")
  })

  it("a moment past the end of the side can't be sent there, and says so", async () => {
    vi.mocked(getReviewAssetVersions).mockImplementation(async () =>
      ok({ versions: [V2, { ...V1, durationMs: 5_000 }] } as ReviewAssetVersionsResponse)
    )
    await renderPlayer({ team: [] })
    seek(12)
    await openCompare()
    fireEvent.click(screen.getByRole("button", { name: "Comment on Version 1" }))
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Too late for this one")

    expect(screen.getByText(/V1 ends before this moment/)).toBeVisible()
    fireEvent.keyDown(composerBox(), { key: "Enter" })
    expect(createReviewComment).not.toHaveBeenCalled()
  })

  it("Open leaves Compare for the note", async () => {
    await renderPlayer({ byVersion: { "v-2": [PLAIN] } })
    await openCompare()

    fireEvent.click(await screen.findByRole("button", { name: /Open this note/ }))

    await waitFor(() => expect(screen.queryByRole("region", { name: "Compare versions" })).toBeNull())
    await waitFor(() => expect(bar().activeMarkerId).toBe(PLAIN.id))
  })

  it("closing comes back to the version it was opened from, at the moment left", async () => {
    await renderPlayer({ team: [] })
    seek(12)
    await openCompare()

    fireEvent.click(screen.getByRole("button", { name: "Close compare" }))
    const video = await waitFor(() => {
      const element = document.querySelector("video")
      expect(element).not.toBeNull()
      return element as HTMLVideoElement
    })
    act(() => fake.loadMetadata(video))

    expect(video.currentTime).toBe(12)
    expect(screen.queryByRole("region", { name: "Compare versions" })).toBeNull()
  })

  it("a note left open waits in its draft, and comes back after", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Half a thought")

    await openCompare()
    expect(screen.queryByPlaceholderText(/Add a comment/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Close compare" }))
    await waitFor(() => expect(document.querySelector("video")).not.toBeNull())

    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    expect(composerBox().value).toBe("Half a thought")
  })

  it("Open feedback from Compare leaves it for the note's version, at the note's moment", async () => {
    await renderPlayer({ byVersion: { "v-1": [note("n-old", "v-1", { timecodeMs: 12_000, body: "Old note" })] } })
    await openCompare()
    fireEvent.click(await screen.findByRole("tab", { name: "Open feedback" }))
    const region = await screen.findByRole("region", { name: "Open feedback" })

    fireEvent.click(await within(region).findByRole("button", { name: /Old note/ }))

    expect(await screen.findByText("Viewing Version 1 and its feedback")).toBeVisible()
    const video = document.querySelector("video")!
    act(() => fake.loadMetadata(video))
    expect(video.currentTime).toBe(12)
  })
})

describe("VideoReviewView player — keyboard", () => {
  const press = (key: string, target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key }))

  it("Space and K play and pause, ← and → step, J goes back five seconds, 0 goes to the start", async () => {
    const video = await renderPlayer({ team: [] })

    press(" ")
    expect(video.paused).toBe(false)
    press("k")
    expect(video.paused).toBe(true)
    seek(10)
    press("j")
    expect(video.currentTime).toBe(5)
    press("ArrowRight")
    expect(video.currentTime).toBeCloseTo(5 + 1 / 30)
    press("0")
    expect(video.currentTime).toBe(0)
  })

  it("L plays, doubles on the next press, and stopping puts the speed back", async () => {
    const video = await renderPlayer({ team: [] })

    press("l")
    expect(video.paused).toBe(false)
    expect(bar().speed).toBe(1)

    press("l")
    expect(bar().speed).toBe(2)

    press("k")
    expect(video.paused).toBe(true)
    expect(bar().speed).toBe(1)
  })

  it("Shift with an arrow steps ten frames, and stops the video", async () => {
    const video = await renderPlayer({ team: [] })
    seek(10)
    press(" ")

    act(() => void fireEvent.keyDown(window, { key: "ArrowLeft", shiftKey: true }))

    expect(video.currentTime).toBeCloseTo(10 - 10 / 30)
    expect(video.paused).toBe(true)
  })

  it("I then O mark a range at the playhead and open the note on it", async () => {
    const video = await renderPlayer({ team: [] })
    seek(8)
    press("i")
    expect(screen.queryByPlaceholderText(/Add a comment/)).toBeNull()
    seek(12)
    press(" ")

    press("o")

    expect(bar().range).toEqual({ startMs: 8_000, endMs: 12_000 })
    expect(composerBox()).toBeVisible()
    expect(video.paused).toBe(true)
    type("This stretch")
    await send()
    expect(sent()[1]).toMatchObject({ timecodeMs: 8_000, durationMs: 4_000 })
  })

  it("Shift+I and Shift+O go to the ends of the range being marked", async () => {
    const video = await renderPlayer({ team: [] })
    seek(8)
    press("i")
    seek(12)
    press("o")
    press("Escape", composerBox())
    press("c")
    fireEvent.blur(composerBox())
    act(() => (document.activeElement as HTMLElement | null)?.blur())

    act(() => void fireEvent.keyDown(window, { key: "I", shiftKey: true }))
    expect(video.currentTime).toBe(8)

    act(() => void fireEvent.keyDown(window, { key: "O", shiftKey: true }))
    expect(video.currentTime).toBe(12)
  })

  it("Shift+I and Shift+O go to the ends of the range playing", async () => {
    const video = await renderPlayer()
    act(() => bar().onMarker(bar().markers.find((m) => m.id === PLAIN.id)!))
    seek(10)

    act(() => void fireEvent.keyDown(window, { key: "O", shiftKey: true }))

    expect(video.currentTime).toBe(12)
    expect(bar().playWindow).not.toBeNull()
  })

  it("P is the pen too", async () => {
    await renderPlayer({ team: [] })

    press("p")

    expect(overlay()).toHaveAttribute("data-editable", "true")
  })

  it("Shift+R answers the open note, and means nothing with none open", async () => {
    await renderPlayer()
    act(() => void fireEvent.keyDown(window, { key: "R", shiftKey: true }))
    expect(screen.queryByPlaceholderText(/Write a reply/)).toBeNull()

    act(() => bar().onMarker(bar().markers.find((m) => m.id === PLAIN.id)!))
    act(() => void fireEvent.keyDown(window, { key: "R", shiftKey: true }))

    expect(screen.getByPlaceholderText(/Write a reply/)).toBeVisible()
  })

  it("Ctrl+Z takes back a stroke while the pen is down, and Shift brings it back", async () => {
    await renderPlayer({ team: [] })
    press("d")
    act(() => page.addShape!(RECT))
    expect(overlay()).toHaveAttribute("data-shapes", "1")
    act(() => (document.activeElement as HTMLElement | null)?.blur())

    act(() => void fireEvent.keyDown(window, { key: "z", ctrlKey: true }))
    expect(overlay()).toHaveAttribute("data-shapes", "0")

    act(() => void fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true }))
    expect(overlay()).toHaveAttribute("data-shapes", "1")
  })

  it("Ctrl+Z stays the browser's when there's no pen down", async () => {
    await renderPlayer({ team: [] })

    expect(fireEvent.keyDown(window, { key: "z", ctrlKey: true })).toBe(true)
  })

  it("other browser combinations are left alone: Ctrl+L still goes to the address bar", async () => {
    const video = await renderPlayer({ team: [] })

    expect(fireEvent.keyDown(window, { key: "l", ctrlKey: true })).toBe(true)
    expect(video.paused).toBe(true)
  })

  it("? opens the list of keys", async () => {
    await renderPlayer({ team: [] })

    press("?")

    expect(bar().shortcutsOpen).toBe(true)
  })

  it("C opens the composer and D the pen", async () => {
    await renderPlayer({ team: [] })

    press("c")
    expect(composerBox()).toBeVisible()
    press("Escape", composerBox())
    press("d")
    expect(overlay()).toHaveAttribute("data-editable", "true")
  })

  it("Escape walks back one step at a time: the pen, the note, the range playing, the open note", async () => {
    const onBehind = vi.fn()
    window.addEventListener("keydown", onBehind)
    await renderPlayer()
    act(() => bar().onMarker(bar().markers.find((m) => m.id === PLAIN.id)!))
    fireEvent.click(screen.getByRole("button", { name: "Draw" }))
    act(() => page.addShape!(RECT))
    expect(overlay()).toHaveAttribute("data-editable", "true")

    press("Escape")
    expect(overlay()).toBeNull()
    expect(composerBox()).toBeVisible()

    press("Escape")
    expect(screen.queryByPlaceholderText(/Add a comment/)).toBeNull()
    expect(bar().playWindow).not.toBeNull()

    press("Escape")
    expect(bar().playWindow).toBeNull()
    expect(bar().activeMarkerId).toBe(PLAIN.id)

    press("Escape")
    expect(bar().activeMarkerId).toBeNull()
    expect(onBehind).not.toHaveBeenCalled()

    press("Escape")
    expect(onBehind).toHaveBeenCalledTimes(1)
    window.removeEventListener("keydown", onBehind)
  })

  it("Space on a focused button presses the button, not the player", async () => {
    const video = await renderPlayer({ team: [] })

    press(" ", screen.getByRole("button", { name: "Draw" }))

    expect(video.paused).toBe(true)
  })

  it("keys typed into a field stay in the field", async () => {
    const video = await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    press(" ", composerBox())

    expect(video.paused).toBe(true)
  })

  it("the player keys keep working while a note is open and the cursor is elsewhere", async () => {
    const video = await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))

    press(" ")

    expect(video.paused).toBe(false)
  })

  it("Enter while an input method is composing finishes the word and does not send", async () => {
    await renderPlayer({ team: [] })
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    type("Sửa đoạn nà")

    fireEvent.keyDown(composerBox(), { key: "Enter", isComposing: true })

    expect(createReviewComment).not.toHaveBeenCalled()
  })
})

describe("VideoReviewView player — PDF", () => {
  it("a note points at the page on screen, never at a timecode", async () => {
    await renderPage({ team: [], asset: { ...ASSET, mediaKind: "PDF" } as TaskReviewAssetResponse })
    fireEvent.click(await screen.findByRole("button", { name: "Comment" }))
    fireEvent.change(screen.getByPlaceholderText(/Add a comment on page 1/), { target: { value: "Fix this page" } })
    fireEvent.keyDown(screen.getByPlaceholderText(/Add a comment on page 1/), { key: "Enter" })
    await waitFor(() => expect(createReviewComment).toHaveBeenCalled())

    expect(sent()[1]).toMatchObject({ body: "Fix this page", pageNumber: 1 })
    expect(sent()[1].timecodeMs).toBeUndefined()
  })
})
