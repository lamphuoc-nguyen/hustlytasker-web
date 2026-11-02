import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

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

vi.mock("@/lib/hooks/use-signed-hls", () => ({
  useSignedHlsPlayback: () => null,
  qualityLevels: () => null,
  setQualityLevel: vi.fn(),
}))
vi.mock("@/components/shell/app-navbar", () => ({ ThemeToggleTabs: () => null }))
vi.mock("@/components/dashboard/review/drawing-overlay", () => ({
  default: ({ shapes, editable }: { shapes: unknown[]; editable?: boolean }) => (
    <div data-testid="overlay" data-shapes={shapes.length} data-editable={String(!!editable)} />
  ),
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
      constructor(private report: (entries: unknown[]) => void) {}
      observe(element: HTMLElement) {
        Object.defineProperties(element, {
          clientWidth: { configurable: true, get: () => stage.width },
          clientHeight: { configurable: true, get: () => stage.height },
        })
        this.report([])
      }
      unobserve() {}
      disconnect() {}
    }
  )
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0)
    return 0
  })
  Element.prototype.scrollIntoView = vi.fn()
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

describe("GuestReviewView — the agency's accent", () => {
  it("reaches text and icons too, not only fills", async () => {
    vi.mocked(getShareContent).mockResolvedValue(
      ok({ ...CONTENT, brand: { agencyName: "Blue", logoUrl: null, accent: "#2563eb", showAgencyBranding: true, hideProductMark: false } })
    )
    await openBoard()

    const frame = screen.getByRole("main").parentElement as HTMLElement
    expect(frame.style.getPropertyValue("--primary")).toBe("#2563eb")
    expect(frame.style.getPropertyValue("--primary-ink")).toContain("#2563eb")
  })

  it("no accent: the product's own colours", async () => {
    await openBoard()

    expect((screen.getByRole("main").parentElement as HTMLElement).style.getPropertyValue("--primary-ink")).toBe("")
  })
})

describe("GuestReviewView — the keyboard", () => {
  const press = (key: string, target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key }))

  it("the player's keys work here too", async () => {
    const video = await openBoard()

    press(" ")
    expect(video.paused).toBe(false)
    press("k")
    expect(video.paused).toBe(true)
    act(() => fake.tick(video, 10))
    press("j")
    expect(video.currentTime).toBe(5)
    press("ArrowRight")
    expect(video.currentTime).toBeCloseTo(5 + 1 / 30)
  })

  it("L plays, then doubles, and stopping puts the speed back", async () => {
    const video = await openBoard()

    press("l")
    expect(video.paused).toBe(false)

    press("l")
    expect(screen.getByRole("button", { name: "Playback speed 2x" })).toBeVisible()

    press("k")
    expect(screen.getByRole("button", { name: "Playback speed 1x" })).toBeVisible()
  })

  it("I and O mark a range, and the note opens on it", async () => {
    const video = await openBoard()
    act(() => fake.loadMetadata(video))
    act(() => fake.tick(video, 8))
    press("i")
    act(() => fake.tick(video, 12))

    press("o")

    expect(screen.getByRole("slider", { name: "Range start" })).toHaveAttribute("aria-valuenow", "8000")
    expect(screen.getByRole("slider", { name: "Range end" })).toHaveAttribute("aria-valuenow", "12000")
  })

  it("? opens the list of keys", async () => {
    await openBoard()

    press("?")

    expect(await screen.findByText("Play or pause")).toBeVisible()
  })

  it("Shift+R answers the open comment", async () => {
    await openBoard([comment("c-1", { timecodeMs: 3_000, body: "Is this right?" })])
    fireEvent.click(screen.getByText("Is this right?"))

    act(() => void fireEvent.keyDown(window, { key: "R", shiftKey: true }))

    expect(composer().placeholder).toMatch(/Write a reply/)
  })

  it("a range comment plays within its range, stops at its end, and Escape lets go", async () => {
    const video = await openBoard([comment("c-1", { timecodeMs: 8_000, durationMs: 4_000, body: "This stretch" })])
    fireEvent.click(screen.getByText("This stretch"))
    expect(screen.getByText("Playing 0:08–0:12")).toBeVisible()
    expect(video.paused).toBe(true)

    await act(async () => void video.play())
    act(() => fake.tick(video, 12.1))
    expect(video.paused).toBe(true)
    expect(video.currentTime).toBe(12)

    press("Escape")
    expect(screen.queryByText("Playing 0:08–0:12")).toBeNull()
  })

  it("a comment's range stays open to someone who can only watch", async () => {
    vi.mocked(getShareContent).mockResolvedValue(ok({ ...CONTENT, allowComments: false }))
    await openBoard([comment("c-1", { timecodeMs: 8_000, durationMs: 4_000, body: "This stretch" })])

    fireEvent.click(screen.getByText("This stretch"))

    expect(screen.getByRole("button", { name: "Loop" })).toBeVisible()
    expect(screen.queryByRole("slider", { name: "Range" })).toBeNull()
  })

  it("steps by this version's own frame once the server says what it is", async () => {
    vi.mocked(getShareContent).mockResolvedValue(
      ok({
        ...CONTENT,
        assets: [{ ...CONTENT.assets[0], versions: [{ ...VERSION, fpsNumerator: 25, fpsDenominator: 1 }] }],
      })
    )
    const video = await openBoard()

    press("ArrowRight")

    expect(video.currentTime).toBeCloseTo(0.04)
  })

  it("C puts the cursor in the comment box", async () => {
    await openBoard()

    press("c")

    expect(document.activeElement).toBe(composer())
  })

  it("D picks up the pen", async () => {
    await openBoard()

    press("d")

    expect(screen.getByTestId("overlay")).toHaveAttribute("data-editable", "true")
  })

  it("keys typed into the comment box stay in the box", async () => {
    const video = await openBoard()

    press(" ", composer())

    expect(video.paused).toBe(true)
  })

  it("Escape walks back: the pen, the note, the open comment", async () => {
    await openBoard([comment("c1", { timecodeMs: 8_000, body: "Look here" })])
    fireEvent.click(await screen.findByText("Look here"))
    const thread = (await screen.findByText("Look here")).closest("[data-thread-id]") as HTMLElement
    press("d")
    expect(screen.getByTestId("overlay")).toBeVisible()

    press("Escape")
    expect(screen.queryByTestId("overlay")).toBeNull()

    press("Escape")
    expect(thread).toHaveClass("ring-1")

    press("Escape")
    expect(thread).not.toHaveClass("ring-1")
  })

  it("comments off: nothing that would write answers, and the list of keys says so", async () => {
    vi.mocked(getShareContent).mockResolvedValue(ok({ ...CONTENT, allowComments: false }))
    await openBoard()

    press("d")
    expect(screen.queryByTestId("overlay")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Keyboard shortcuts" }))
    const list = await screen.findByText("Play or pause")
    expect(list.closest("ul")).not.toHaveTextContent("Comment at the playhead")
  })
})

describe("GuestReviewView — after a decision", () => {
  it("nothing on the page asks for an email or a code any more", async () => {
    await openBoard()

    expect(screen.queryByText(/Enter the code/)).toBeNull()
    expect(screen.queryByText(/Email updates/)).toBeNull()
  })
})

describe("GuestReviewView — downloads", () => {
  const withDownloads = (version: Partial<ShareContentVersion>) =>
    ok({
      ...CONTENT,
      allowDownload: true,
      downloadRule: "AFTER_APPROVAL" as const,
      assets: [{ ...CONTENT.assets[0], versions: [{ ...VERSION, ...version }] }],
    })

  it("goes by the server: a cut approved in the portal downloads here though this page never saw the decision", async () => {
    vi.mocked(getShareContent).mockResolvedValue(withDownloads({ canDownload: true }))

    await openBoard()

    expect(screen.getByRole("button", { name: "Download" })).toBeVisible()
  })

  it("not allowed yet, it says what would allow it", async () => {
    vi.mocked(getShareContent).mockResolvedValue(withDownloads({ canDownload: false }))

    await openBoard()

    expect(screen.queryByRole("button", { name: "Download" })).toBeNull()
    expect(screen.getByText("Downloadable once you approve this version.")).toBeVisible()
  })
})

describe("GuestReviewView — filtering", () => {
  const OPEN = comment("c-open", { timecodeMs: 2_000, body: "Still to do" })
  const DONE = comment("c-done", { timecodeMs: 6_000, body: "Already fixed", resolvedAt: "2026-10-17T08:00:00Z" })
  const tab = (name: RegExp) => within(screen.getByRole("group", { name: "Show comments" })).getByRole("button", { name })
  const markers = () => screen.queryAllByRole("button", { name: /^Go to \d:\d\d — / })

  it("the timeline shows what the list shows", async () => {
    const video = await openBoard([OPEN, DONE])
    act(() => fake.loadMetadata(video))
    expect(markers()).toHaveLength(2)

    fireEvent.click(tab(/^Open/))

    expect(markers()).toHaveLength(1)
    expect(screen.queryByText("Already fixed")).toBeNull()
    expect(screen.getByText("1 of 2")).toBeVisible()
  })

  it("Clear filters brings everything back", async () => {
    await openBoard([OPEN, DONE])
    fireEvent.click(tab(/^Open/))

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))

    expect(screen.getByText("Already fixed")).toBeVisible()
  })

  it("a filter that takes the open comment away says so", async () => {
    await openBoard([OPEN, DONE])
    fireEvent.click(screen.getByText("Still to do"))

    fireEvent.click(tab(/^Resolved/))
    expect(screen.getByText("The open note is filtered out.")).toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Show it" }))
    expect(screen.getByText("Still to do")).toBeVisible()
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

  it("a timecode stops the video, and shows the comment's drawing without a second click", async () => {
    const video = await openBoard([comment("c1", { timecodeMs: 3_000, body: "Circled", annotation: DRAWING })])
    await act(async () => void (await video.play()))

    fireEvent.click(await screen.findByText("0:03"))

    expect(video.paused).toBe(true)
    expect(screen.getByTestId("overlay")).toHaveAttribute("data-shapes", "1")
  })

  it("clicking a comment's text opens it, as a timecode does", async () => {
    const video = await openBoard([comment("c1", { timecodeMs: 8_000, body: "Look here" })])

    fireEvent.click(await screen.findByText("Look here"))

    expect(video.currentTime).toBe(8)
    expect((await screen.findByText("Look here")).closest("[data-thread-id]")).toHaveClass("ring-1")
  })

  it("a comment's buttons keep their own jobs", async () => {
    const video = await openBoard([comment("c1", { timecodeMs: 8_000, body: "Look here" })])

    fireEvent.click(await screen.findByRole("button", { name: "Reply" }))

    expect(video.currentTime).toBe(0)
    expect(screen.getByRole("group", { name: "Reply to Mai" })).toBeVisible()
  })

  it("the timeline shows each comment, and a marker opens it", async () => {
    const video = await openBoard([comment("c1", { timecodeMs: 3_000, body: "Circled", annotation: DRAWING })])
    fireEvent.loadedMetadata(video)

    fireEvent.click(await screen.findByRole("button", { name: /Go to 0:03 — Mai: Circled/ }))

    expect(video.currentTime).toBe(3)
    expect(screen.getByTestId("overlay")).toHaveAttribute("data-shapes", "1")
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it("a marker never names staff: the team is the Team", async () => {
    const video = await openBoard([
      comment("c1", { guestName: null, authorId: "staff-1", timecodeMs: 3_000, body: "From the team" }),
    ])
    fireEvent.loadedMetadata(video)

    const marker = await screen.findByRole("button", { name: /Go to 0:03/ })
    expect(marker.getAttribute("aria-label")).toContain("Team: From the team")
    expect(marker.textContent).not.toContain("staff")
  })

  it("the drawing goes when the playhead leaves its frame, and when the video plays", async () => {
    const video = await openBoard([comment("c1", { timecodeMs: 3_000, body: "Circled", annotation: DRAWING })])
    fireEvent.click(await screen.findByText("0:03"))
    expect(screen.getByTestId("overlay")).toBeVisible()

    act(() => fake.tick(video, 9))
    expect(screen.queryByTestId("overlay")).toBeNull()

    act(() => fake.tick(video, 3))
    expect(screen.getByTestId("overlay")).toBeVisible()

    await act(async () => void (await video.play()))
    expect(screen.queryByTestId("overlay")).toBeNull()
  })

  it("starting a comment on an open comment's frame starts clean", async () => {
    await openBoard([comment("c1", { timecodeMs: 3_000, body: "Circled", annotation: DRAWING })])
    fireEvent.click(await screen.findByText("0:03"))

    fireEvent.focus(composer())

    expect(screen.queryByTestId("overlay")).toBeNull()
  })

  it("a comment that stopped the video plays on when sent; one written on a stopped video stays stopped", async () => {
    const video = await openBoard()
    await act(async () => void (await video.play()))
    fireEvent.focus(composer())
    type("While watching")
    fireEvent.keyDown(composer(), { key: "Enter" })
    await waitFor(() => expect(video.paused).toBe(false))

    act(() => video.pause())
    fireEvent.focus(composer())
    type("While stopped")
    fireEvent.keyDown(composer(), { key: "Enter" })
    await waitFor(() => expect(createGuestComment).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(composer().value).toBe(""))
    expect(video.paused).toBe(true)
  })

  it("opening the page starts nothing: the box is there, the video isn't stopped and no note has the screen", async () => {
    const video = await openBoard()
    await act(async () => void (await video.play()))

    expect(document.activeElement).not.toBe(composer())
    expect(video.paused).toBe(false)
    expect(screen.queryByRole("slider", { name: "Range start" })).toBeNull()
  })

  it("the moment stays put once the note has words, and Use moves it", async () => {
    const video = await openBoard()
    act(() => fake.tick(video, 12))
    fireEvent.focus(composer())
    type("Trim this")
    act(() => fake.tick(video, 20))

    fireEvent.click(screen.getByRole("button", { name: "Use 0:20" }))
    fireEvent.keyDown(composer(), { key: "Enter" })

    await waitFor(() => expect(createGuestComment).toHaveBeenCalled())
    expect(vi.mocked(createGuestComment).mock.calls[0][1]).toMatchObject({ timecodeMs: 20_000 })
  })

  it("a note survives a reload, and comes back to the same moment", async () => {
    const video = await openBoard()
    act(() => fake.tick(video, 12))
    type("Don't lose me")
    await waitFor(() => expect(localStorage.getItem("velox-review-note-draft:guest:s")).not.toBeNull())
    cleanup()

    const again = await openBoard()
    act(() => fake.tick(again, 30))

    expect(composer().value).toBe("Don't lose me")
    fireEvent.keyDown(composer(), { key: "Enter" })
    await waitFor(() => expect(createGuestComment).toHaveBeenCalled())
    expect(vi.mocked(createGuestComment).mock.calls[0][1]).toMatchObject({ timecodeMs: 12_000 })
  })

  it("a link lost mid-note keeps the note for when it opens again", async () => {
    await openBoard()
    vi.mocked(getShareGate).mockResolvedValue(ok({ status: "UNAVAILABLE" as ShareGateStatus }) as never)
    vi.mocked(createGuestComment).mockRejectedValue(new ApiError(410, "gone", SHARE_UNAVAILABLE))
    type("Still mine")
    fireEvent.keyDown(composer(), { key: "Enter" })
    await screen.findByRole("heading", { name: "This link isn't available" })
    cleanup()

    vi.mocked(getShareGate).mockResolvedValue(ok({ status: "OK" as ShareGateStatus }) as never)
    await openBoard()

    expect(composer().value).toBe("Still mine")
  })

  it("Not you? leaves nothing for the next person", async () => {
    await openBoard()
    type("Private thought")
    await waitFor(() => expect(localStorage.getItem("velox-review-note-draft:guest:s")).not.toBeNull())

    fireEvent.click(screen.getByRole("button", { name: "Not you?" }))

    await waitFor(() => expect(composer().value).toBe(""))
    await waitFor(() => expect(localStorage.getItem("velox-review-note-draft:guest:s")).toBeNull())
  })

  it("switching version leaves the note on its version, and asks nothing", async () => {
    vi.mocked(getShareContent).mockResolvedValue(
      ok({
        ...CONTENT,
        showAllVersions: true,
        assets: [{ ...CONTENT.assets[0], versions: [VERSION, { ...VERSION, id: "v2", versionNumber: 2 }] }],
      })
    )
    await openBoard()
    type("About V1")

    fireEvent.change(screen.getByRole("combobox", { name: "Version" }), { target: { value: "v1" } })
    fireEvent.change(screen.getByRole("combobox", { name: "Version" }), { target: { value: "v2" } })
    await waitFor(() => expect(composer().value).toBe(""))
    expect(screen.queryByRole("dialog")).toBeNull()

    fireEvent.change(screen.getByRole("combobox", { name: "Version" }), { target: { value: "v1" } })
    await waitFor(() => expect(composer().value).toBe("About V1"))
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
