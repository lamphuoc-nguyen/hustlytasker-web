import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ReviewCommentResponse, ShareContentResponse, ShareContentVersion, ShareGateStatus } from "@/lib/api"
import {
  ApiError,
  SHARE_UNAVAILABLE,
  createGuestComment,
  getGuestComments,
  getShareContent,
  getShareGate,
  storeGuestIdentity,
  submitGuestDecision,
} from "@/lib/api"
import { uploadGuestCommentAttachment } from "@/lib/review-comment-attachments"
import { installFakeVideo } from "@/lib/testing/fake-video"
import GuestReviewView from "@/components/review-share/guest-review-view"

/**
 * The client's review page through its gate and into the board. `it.fails` marks what the page gets wrong today: the
 * test states the behaviour we want and turns red once it is fixed, so the fix has to drop the `.fails`.
 */

vi.mock("@/lib/hooks/use-signed-hls", () => ({ useSignedHlsPlayback: () => null }))
vi.mock("@/components/shell/app-navbar", () => ({ ThemeToggleTabs: () => null }))
vi.mock("@/components/dashboard/review/drawing-overlay", () => ({
  default: ({ shapes }: { shapes: unknown[] }) => <div data-testid="overlay" data-shapes={shapes.length} />,
}))
vi.mock("@/lib/review-comment-attachments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/review-comment-attachments")>()),
  uploadGuestCommentAttachment: vi.fn(),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getShareGate: vi.fn(),
    getShareContent: vi.fn(),
    getGuestComments: vi.fn(),
    getGuestPlaybackTicket: vi.fn(() => new Promise(() => {})),
    createGuestComment: vi.fn(),
    submitGuestDecision: vi.fn(),
  }
})

const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })

const VERSION = {
  id: "v1",
  versionNumber: 1,
  fileName: "cut.mp4",
  mediaKind: "VIDEO",
  pipelineStatus: "READY",
  reviewState: "AWAITING_REVIEW",
  durationMs: 60_000,
  width: 1080,
  height: 1920,
  commentCount: 0,
  readyAt: null,
} as ShareContentVersion

const CONTENT = {
  allowComments: true,
  allowDownload: false,
  showAllVersions: false,
  assets: [
    {
      id: "a1",
      name: "cut.mp4",
      mediaKind: "VIDEO",
      currentVersionId: "v1",
      versions: [VERSION],
      taskTitle: "Launch cut",
    },
  ],
} as unknown as ShareContentResponse

function comment(id: string, overrides: Partial<ReviewCommentResponse> = {}): ReviewCommentResponse {
  return {
    id,
    versionId: "v1",
    parentId: null,
    body: `note ${id}`,
    timecodeMs: null,
    durationMs: null,
    pageNumber: null,
    annotation: null,
    internal: false,
    authorId: null,
    guestName: "Mai",
    resolvedAt: null,
    resolvedById: null,
    editedAt: null,
    createdAt: "2026-10-16T08:00:00Z",
    attachments: [],
    reactions: [],
    ...overrides,
  }
}

const DRAWING = {
  kind: "shapes",
  v: 2,
  items: [{ tool: "rect", color: "#ef4444", width: 0.006, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }],
}

let fake: ReturnType<typeof installFakeVideo>
let stage = { width: 900, height: 700 }

async function openBoard(comments: ReviewCommentResponse[] = []) {
  vi.mocked(getGuestComments).mockResolvedValue(ok(comments))
  render(<GuestReviewView slug="s" />)
  await screen.findByRole("heading", { name: "Launch cut" })
  const video = document.querySelector("video") as HTMLVideoElement
  await screen.findByRole("heading", { name: "Comments" })
  return video
}

const composer = () => screen.getByPlaceholderText(/Add a comment|Leave a comment|Write a reply/) as HTMLTextAreaElement

function type(text: string) {
  fireEvent.change(composer(), { target: { value: text } })
}

beforeEach(() => {
  fake = installFakeVideo()
  stage = { width: 900, height: 700 }
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private report: () => void) {}
      observe(element: HTMLElement) {
        Object.defineProperties(element, {
          clientWidth: { configurable: true, get: () => stage.width },
          clientHeight: { configurable: true, get: () => stage.height },
        })
        this.report()
      }
      disconnect() {}
    }
  )
  localStorage.clear()
  storeGuestIdentity("s", { token: "t", name: "Mai", email: "", invited: true })
  vi.mocked(getShareGate).mockResolvedValue(ok({ status: "OK" as ShareGateStatus }) as never)
  vi.mocked(getShareContent).mockResolvedValue(ok(CONTENT))
  vi.mocked(getShareContent).mockClear()
  vi.mocked(createGuestComment)
    .mockReset()
    .mockImplementation(async (_slug, payload) => ok(comment("new", { body: payload.body ?? null })))
  vi.mocked(submitGuestDecision).mockReset().mockResolvedValue(ok({}) as never)
  vi.mocked(uploadGuestCommentAttachment).mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("GuestReviewView — the gate decides what the page shows", () => {
  it.each<[ShareGateStatus, string]>([
    ["PASSWORD_REQUIRED", "This review is password protected"],
    ["EXPIRED", "This link has expired"],
    ["UNAVAILABLE", "This link isn't available"],
  ])("%s: no board, only the gate's message", async (status, heading) => {
    vi.mocked(getShareGate).mockResolvedValue(ok({ status }) as never)
    render(<GuestReviewView slug="s" />)

    expect(await screen.findByRole("heading", { name: heading })).toBeVisible()
    expect(getShareContent).not.toHaveBeenCalled()
    expect(document.querySelector("video")).toBeNull()
    // Only the board fills the window; a message card sits in an ordinary page.
    expect(screen.getByRole("main").parentElement).not.toHaveClass("lg:h-dvh")
  })

  it("a gate that can't be read offers a retry", async () => {
    vi.mocked(getShareGate).mockRejectedValue(new Error("down"))
    render(<GuestReviewView slug="s" />)

    expect(await screen.findByRole("heading", { name: "Couldn't open this link" })).toBeVisible()
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible()
  })

  it("a link that goes away mid-session hands back to the gate", async () => {
    await openBoard()
    vi.mocked(getShareGate).mockResolvedValue(ok({ status: "UNAVAILABLE" as ShareGateStatus }) as never)
    vi.mocked(createGuestComment).mockRejectedValue(new ApiError(410, "gone", SHARE_UNAVAILABLE))

    type("Too late")
    fireEvent.keyDown(composer(), { key: "Enter" })

    expect(await screen.findByRole("heading", { name: "This link isn't available" })).toBeVisible()
  })
})

describe("GuestReviewView — the video in the room it has", () => {
  const box = (video: HTMLVideoElement) => [parseFloat(video.style.width), parseFloat(video.style.height)]

  it("a portrait cut fits the stage's height, whatever its own pixels", async () => {
    const video = await openBoard()

    expect(box(video)).toEqual([393, 700])
    expect(screen.getByRole("main").parentElement).toHaveClass("lg:h-dvh")
  })

  it("a landscape cut fits the stage's width", async () => {
    stage = { width: 900, height: 700 }
    vi.mocked(getShareContent).mockResolvedValue(
      ok({
        ...CONTENT,
        assets: [{ ...CONTENT.assets[0], versions: [{ ...VERSION, width: 1920, height: 1080 }] }],
      })
    )
    const video = await openBoard()

    expect(box(video)).toEqual([900, 506])
  })

  it("the decoded picture wins over the stored size: a phone's rotation is only known there", async () => {
    vi.mocked(getShareContent).mockResolvedValue(
      ok({
        ...CONTENT,
        assets: [{ ...CONTENT.assets[0], versions: [{ ...VERSION, width: 1920, height: 1080 }] }],
      })
    )
    const video = await openBoard()
    Object.defineProperties(video, {
      videoWidth: { configurable: true, value: 1080 },
      videoHeight: { configurable: true, value: 1920 },
    })

    fireEvent.loadedMetadata(video)

    expect(box(video)).toEqual([393, 700])
  })
})

describe("GuestReviewView — the board", () => {
  it("a comment goes out at the playhead", async () => {
    const video = await openBoard()
    act(() => fake.tick(video, 12))

    type("Trim this")
    fireEvent.keyDown(composer(), { key: "Enter" })

    await waitFor(() => expect(createGuestComment).toHaveBeenCalled())
    expect(vi.mocked(createGuestComment).mock.calls[0][1]).toMatchObject({
      versionId: "v1",
      body: "Trim this",
      timecodeMs: 12_000,
    })
    expect(await screen.findByText("Trim this")).toBeVisible()
    expect(composer().value).toBe("")
  })

  it("a timecode goes to the comment's moment", async () => {
    const video = await openBoard([comment("c1", { timecodeMs: 8_000, body: "Look here" })])

    fireEvent.click(await screen.findByText("0:08"))

    expect(video.currentTime).toBe(8)
  })

  it("the Drawing button pauses on the comment's frame and shows the drawing", async () => {
    const video = await openBoard([comment("c1", { timecodeMs: 3_000, body: "Circled", annotation: DRAWING })])
    await act(async () => void (await video.play()))

    fireEvent.click(await screen.findByRole("button", { name: "Drawing" }))

    expect(video.paused).toBe(true)
    expect(video.currentTime).toBe(3)
    expect(screen.getByTestId("overlay")).toHaveAttribute("data-shapes", "1")
  })

  it("the page says who is commenting, and hides staff behind Team", async () => {
    await openBoard([comment("c1", { guestName: null, authorId: "staff-1", body: "From the team" })])

    expect(await screen.findByText("From the team")).toBeVisible()
    const panel = screen.getByRole("heading", { name: "Comments" }).closest("aside") as HTMLElement
    expect(within(panel).getByText(/Commenting as/)).toHaveTextContent("Commenting as Mai")
    expect(within(panel).getAllByText("Team").length).toBeGreaterThan(0)
    expect(panel).not.toHaveTextContent("staff-1")
  })

  it("focusing the comment box stops the video, so the moment can't drift while typing", async () => {
    const video = await openBoard()
    await act(async () => void (await video.play()))

    fireEvent.focus(composer())

    expect(video.paused).toBe(true)
  })

  it("Enter while an input method is composing finishes the word and does not send", async () => {
    await openBoard()
    type("Sửa đoạn nà")

    fireEvent.keyDown(composer(), { key: "Enter", isComposing: true })

    expect(createGuestComment).not.toHaveBeenCalled()
  })

  it.fails("a timecode shows the comment's drawing without a second click", async () => {
    await openBoard([comment("c1", { timecodeMs: 3_000, body: "Circled", annotation: DRAWING })])

    fireEvent.click(await screen.findByText("0:03"))

    expect(screen.getByTestId("overlay")).toHaveAttribute("data-shapes", "1")
  })

  it("a failed upload says what happened in words, never the browser's raw error", async () => {
    vi.mocked(uploadGuestCommentAttachment).mockRejectedValue(new TypeError("Failed to fetch"))
    await openBoard()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(["x"], "still.png", { type: "image/png" })] } })
    type("See the image")

    fireEvent.keyDown(composer(), { key: "Enter" })

    await waitFor(() => expect(uploadGuestCommentAttachment).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText("Failed to fetch")).toBeNull())
    expect(composer().value).toBe("See the image")
    expect(await screen.findByText(/Your comment is still here/)).toBeVisible()
  })

  it("sending again after a failed post doesn't upload the same image twice", async () => {
    vi.mocked(uploadGuestCommentAttachment).mockResolvedValue({ attachmentId: "att", fileName: "still.png", mimeType: "image/png" })
    vi.mocked(createGuestComment).mockRejectedValueOnce(new TypeError("Failed to fetch"))
    await openBoard()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(["x"], "still.png", { type: "image/png" })] } })
    type("See the image")

    fireEvent.keyDown(composer(), { key: "Enter" })
    await waitFor(() => expect(createGuestComment).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole("button", { name: "Send comment" })).toBeEnabled())
    fireEvent.keyDown(composer(), { key: "Enter" })
    await waitFor(() => expect(createGuestComment).toHaveBeenCalledTimes(2))

    expect(uploadGuestCommentAttachment).toHaveBeenCalledTimes(1)
  })

  it("a decision leaves the note being written where it is", async () => {
    await openBoard()
    type("Half a thought")

    fireEvent.click(screen.getByRole("button", { name: "Approve" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(getShareContent).toHaveBeenCalledTimes(2))

    expect(composer().value).toBe("Half a thought")
  })
})
