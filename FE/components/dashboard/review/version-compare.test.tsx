import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ReviewAssetVersionItem } from "@/lib/api"
import VersionCompare from "@/components/dashboard/review/version-compare"

// Exercise the real Compare component and controls without calling a media provider.
// jsdom supplies no video decoder or layout engine; browser playback remains a separate QA gate.
vi.mock("@/lib/api", () => ({ ApiError: class extends Error {}, getReviewPlaybackTicket: vi.fn() }))
vi.mock("@/lib/hooks/use-signed-hls", () => ({ useSignedHlsPlayback: () => null }))

let stage = { width: 1102, height: 708 }
let resize: () => void
let frameId = 0
const frames = new Map<number, FrameRequestCallback>()

function frame(now = 200) {
  act(() => {
    const pending = [...frames.values()]
    frames.clear()
    pending.forEach((callback) => callback(now))
  })
}

function version(id: string, versionNumber: number, portrait = false): ReviewAssetVersionItem {
  return {
    id, versionNumber, fileName: `${id}.mp4`, mimeType: "video/mp4", sizeBytes: 100,
    pipelineStatus: "READY", reviewState: "DRAFT", durationMs: 12500,
    width: portrait ? 360 : 640, height: portrait ? 640 : 360,
    uploaderId: "test", commentCount: 0, createdAt: "2026-10-15T00:00:00Z",
    readyAt: "2026-10-15T00:00:00Z", current: versionNumber === 2,
    playbackId: null, thumbnailToken: null,
  }
}

function mount(versions = [version("left", 1), version("right", 2)]) {
  const onClose = vi.fn()
  const seekRef = { current: null as ((seconds: number) => void) | null }
  const props = { versions, leftId: "left", rightId: "right", onLeftChange: vi.fn(), onRightChange: vi.fn(), initialTimeSec: 2.5, onClose, seekRef }
  const result = render(<VersionCompare {...props} />)
  return { ...result, props, onClose, seekRef }
}

function videos(container: HTMLElement) {
  return [...container.querySelectorAll("video")]
}

beforeEach(() => {
  stage = { width: 1102, height: 708 }
  frames.clear()
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback)
    return frameId
  })
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id))
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resize = callback }
    observe(element: HTMLElement) {
      Object.defineProperties(element, {
        clientWidth: { configurable: true, get: () => stage.width },
        clientHeight: { configurable: true, get: () => stage.height },
      })
      resize()
    }
    disconnect() {}
  })
  vi.spyOn(HTMLMediaElement.prototype, "duration", "get").mockReturnValue(12.5)
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4)
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, "paused", { configurable: true, value: false })
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, "paused", { configurable: true, value: true })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const matrix = [
  { width: 1440, height: 900 }, { width: 1920, height: 1080 },
].flatMap((viewport) => [0, 300, 640].flatMap((panel) => [
  [false, false], [true, true], [true, false], [false, true],
].map(([leftPortrait, rightPortrait]) => ({ ...viewport, panel, leftPortrait, rightPortrait }))))

describe("Compare desktop layout and state", () => {
  it.each(matrix)("$width×$height, panel $panel, portrait $leftPortrait/$rightPortrait: fits and preserves players", ({ width, height, panel, leftPortrait, rightPortrait }) => {
    // Available stage supplied by ResizeObserver, not a claim of actual browser viewport coverage.
    stage = { width: width - panel - (panel ? 6 : 0) - 32, height: height - 192 }
    const { container, seekRef } = mount([version("left", 1, leftPortrait), version("right", 2, rightPortrait)])
    const originalPlayers = videos(container)
    act(() => seekRef.current?.(6.101))
    fireEvent.change(screen.getByRole("combobox", { name: "Playback speed" }), { target: { value: "1.5" } })
    const panes = [...container.querySelectorAll<HTMLElement>("[data-compare-pane]")]
    const boxes = panes.map((pane) => ({ width: parseFloat(pane.style.width), height: parseFloat(pane.style.height) }))
    const arrangement = container.querySelector("[data-arrangement]")?.getAttribute("data-arrangement")
    const bounds = arrangement === "side-by-side"
      ? { width: boxes[0].width + boxes[1].width + 8, height: Math.max(boxes[0].height, boxes[1].height) }
      : { width: Math.max(boxes[0].width, boxes[1].width), height: boxes[0].height + boxes[1].height + 8 }
    expect(bounds.width).toBeLessThanOrEqual(stage.width)
    expect(bounds.height).toBeLessThanOrEqual(stage.height)
    boxes.forEach((box, i) => {
      const aspect = [leftPortrait, rightPortrait][i] ? 360 / 640 : 640 / 360
      expect(Math.abs(box.width - box.height * aspect)).toBeLessThan(2)
      expect(box.height).toBeGreaterThan(0)
    })

    fireEvent.click(screen.getByRole("button", { name: "Overlay" }))
    const overlay = container.querySelector<HTMLElement>('[data-arrangement="overlay"]')!
    expect(parseFloat(overlay.style.width)).toBeLessThanOrEqual(stage.width)
    expect(parseFloat(overlay.style.height)).toBeLessThanOrEqual(stage.height)
    fireEvent.change(screen.getByRole("slider", { name: "Wipe between the two versions" }), { target: { value: "73" } })
    expect(panes[1].style.clipPath).toBe("inset(0 0 0 73%)")
    fireEvent.click(screen.getByRole("button", { name: "Split" }))
    videos(container).forEach((player, i) => {
      expect(player).toBe(originalPlayers[i])
      expect(player.currentTime).toBeCloseTo(6.101, 3)
      expect(player.playbackRate).toBe(1.5)
      expect(player.muted).toBe(i === 0)
    })
  })

  it("resizing or hiding the panel keeps the playhead, versions, speed and audio side", () => {
    const { container, seekRef } = mount([version("left", 1, true), version("right", 2)])
    const original = videos(container)
    act(() => seekRef.current?.(8.25))
    fireEvent.click(screen.getByRole("button", { name: "Hear Version 1" }))
    fireEvent.change(screen.getByRole("combobox", { name: "Playback speed" }), { target: { value: "2" } })
    for (const width of [762, 1408, 1242, 1888]) {
      act(() => { stage = { width, height: 888 }; resize() })
      videos(container).forEach((player, i) => {
        expect(player).toBe(original[i])
        expect(player.currentTime).toBe(8.25)
        expect(player.playbackRate).toBe(2)
        expect(player.muted).toBe(i !== 0)
      })
      expect(screen.getByRole("combobox", { name: "Left version" })).toHaveTextContent("Version 1")
      expect(screen.getByRole("combobox", { name: "Right version" })).toHaveTextContent("Version 2")
    }
  })

  it("seeks both from the shared timeline and returns that time when closing", () => {
    const { container, onClose } = mount()
    frame()
    fireEvent.change(screen.getByRole("slider", { name: "Seek both" }), { target: { value: "7.25" } })
    expect(videos(container).map((video) => video.currentTime)).toEqual([7.25, 7.25])
    fireEvent.click(screen.getByRole("button", { name: "Close compare" }))
    expect(onClose).toHaveBeenCalledExactlyOnceWith(7.25)
    expect(videos(container).every((video) => video.paused)).toBe(true)
  })

  it("places a newly selected version at the shared time after its metadata loads", () => {
    const { container, props, rerender, seekRef } = mount()
    act(() => seekRef.current?.(6.101))
    fireEvent.change(screen.getByRole("combobox", { name: "Playback speed" }), { target: { value: "1.5" } })
    const alternate = version("alternate", 3, true)
    rerender(<VersionCompare {...props} leftId={alternate.id} versions={[...props.versions, alternate]} />)
    const [left, right] = videos(container)
    // A source load resets a media element's clock; loadedmetadata must restore the shared moment.
    left.currentTime = 0
    fireEvent.loadedMetadata(left)
    expect(left.currentTime).toBeCloseTo(6.101, 3)
    expect(right.currentTime).toBeCloseTo(6.101, 3)
    expect(left.defaultPlaybackRate).toBe(1.5)
    expect(left.muted).toBe(true)
    expect(screen.getByRole("combobox", { name: "Left version" })).toHaveTextContent("Version 3")
    expect(screen.getByRole("combobox", { name: "Right version" })).toHaveTextContent("Version 2")
  })

  it("keeps the shared moment while both paused sources reset their clocks during reload", () => {
    const { container, seekRef, onClose } = mount()
    act(() => seekRef.current?.(6.25))
    const players = videos(container)
    // HLS can expose metadata with currentTime=0 between detaching an old source and
    // finishing the new load. A paused player's reset is not a user seek.
    players.forEach((player) => {
      player.currentTime = 0
      Object.defineProperty(player, "readyState", { configurable: true, value: 1 })
    })
    frame()
    players.forEach((player) => fireEvent.loadedMetadata(player))
    expect(players.map((player) => player.currentTime)).toEqual([6.25, 6.25])
    fireEvent.click(screen.getByRole("button", { name: "Close compare" }))
    expect(onClose).toHaveBeenCalledExactlyOnceWith(6.25)
  })

  it("clamps comment seeks to each cut's duration and does not restart the shorter cut at EOF", () => {
    const { container, seekRef } = mount()
    const [left, right] = videos(container)
    Object.defineProperty(left, "duration", { configurable: true, value: 5 })
    act(() => seekRef.current?.(10))
    expect(left.currentTime).toBe(5)
    expect(right.currentTime).toBe(10)
    fireEvent.click(screen.getByRole("button", { name: "Play both" }))
    expect(left.paused).toBe(true)
    expect(right.paused).toBe(false)
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
  })

  it("corrects playing drift, keeps one audio source, and pauses both", () => {
    const { container } = mount()
    const [left, right] = videos(container)
    fireEvent.click(screen.getByRole("button", { name: "Play both" }))
    left.currentTime = 4
    right.currentTime = 4.3
    frame()
    expect(left.currentTime).toBe(4.3)
    expect(left.muted).toBe(true)
    expect(right.muted).toBe(false)
    fireEvent.click(screen.getByRole("button", { name: "Hear Version 1" }))
    expect(left.muted).toBe(false)
    expect(right.muted).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "Pause both" }))
    expect(left.paused && right.paused).toBe(true)
  })

  it("waits for a processing version, then enables transport without losing the chosen moment", () => {
    const pending = { ...version("right", 2), pipelineStatus: "PROCESSING" as const }
    const { container, props, rerender } = mount([version("left", 1), pending])
    expect(screen.getByText("Processing video…")).toBeVisible()
    // The reassurance waits behind the waiting side's (?) — not printed on the pane.
    const leave = "You can leave this page. We will update the status."
    expect(screen.getByRole("button", { name: "About Version 2" })).toHaveAccessibleDescription(leave)
    // On the black pane the (?) takes the inverse tone rather than the muted one that would vanish there.
    expect(screen.getByRole("button", { name: "About Version 2" })).toHaveAttribute("data-tone", "inverse")
    expect(screen.getByText(leave)).not.toBeVisible()
    // Why the transport is off is a state line: it stays printed.
    expect(screen.getByText("Playback compares once both versions are ready")).toBeVisible()
    expect(screen.getByRole("button", { name: "Play both" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Overlay" })).toBeDisabled()
    rerender(<VersionCompare {...props} versions={[version("left", 1), version("right", 2)]} />)
    expect(screen.getByRole("button", { name: "Play both" })).toBeEnabled()
    expect(videos(container).map((video) => video.currentTime)).toEqual([2.5, 2.5])
  })
})
