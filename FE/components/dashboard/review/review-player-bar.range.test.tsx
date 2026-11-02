import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import ReviewPlayerBar from "@/components/dashboard/review/review-player-bar"
import type { TimeRange } from "@/lib/review-range"

/** The track is 200 px wide and the video 20 s long: 1 px = 100 ms. */
function sizeTrack() {
  const track = screen.getByRole("slider", { name: "Seek" })
  track.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 200, height: 16, right: 200, bottom: 16, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
  return track
}

function Harness({
  initial,
  onSeek,
  onRange,
  onPreview,
  onScrub,
  frameDurationMs,
}: {
  initial: TimeRange | null
  onSeek: (seconds: number) => void
  onRange: (range: TimeRange) => void
  onPreview?: (ms: number) => void
  onScrub?: (seconds: number) => void
  frameDurationMs?: number
}) {
  const [range, setRange] = useState<TimeRange | null>(initial)
  return (
    <ReviewPlayerBar
      duration={20}
      currentTime={6.1}
      playing={false}
      muted={false}
      volume={1}
      speed={1}
      fullscreen={false}
      markers={[]}
      section={null}
      range={range}
      frameDurationMs={frameDurationMs}
      fps={{ numerator: 25, denominator: 1 }}
      onRangeChange={(next, previewMs) => {
        onRange(next)
        onPreview?.(previewMs)
        setRange(next)
      }}
      onSeek={onSeek}
      onScrub={onScrub}
      onTogglePlay={() => {}}
      onRestart={() => {}}
      onToggleMute={() => {}}
      onVolume={() => {}}
      onSpeed={() => {}}
      onToggleFullscreen={() => {}}
      onMarker={() => {}}
    />
  )
}

describe("ReviewPlayerBar range handles (video-review R6, V12)", () => {
  it("dragging a handle sets the range and points at the frame it's on, without seeking by itself", () => {
    const onSeek = vi.fn()
    const onRange = vi.fn()
    const onPreview = vi.fn()
    render(<Harness initial={{ startMs: 6_100, endMs: 6_100 }} onSeek={onSeek} onRange={onRange} onPreview={onPreview} />)
    sizeTrack()

    const end = screen.getByRole("slider", { name: "Range end" })
    fireEvent.pointerDown(end, { pointerId: 1, clientX: 61 })
    fireEvent.pointerMove(end, { pointerId: 1, clientX: 115 })
    fireEvent.pointerUp(end, { pointerId: 1 })

    expect(onRange).toHaveBeenLastCalledWith({ startMs: 6_100, endMs: 11_500 })
    expect(onPreview).toHaveBeenLastCalledWith(11_500)
    expect(onSeek).not.toHaveBeenCalled()
    expect(screen.getByRole("slider", { name: "Range end" })).toHaveAttribute("aria-valuetext", "0:11.5")
  })

  it("clamps a handle into the video", () => {
    const onRange = vi.fn()
    render(<Harness initial={{ startMs: 6_100, endMs: 11_500 }} onSeek={vi.fn()} onRange={onRange} />)
    sizeTrack()

    const end = screen.getByRole("slider", { name: "Range end" })
    fireEvent.pointerDown(end, { pointerId: 1, clientX: 115 })
    fireEvent.pointerMove(end, { pointerId: 1, clientX: 900 })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 6_100, endMs: 20_000 })

    const start = screen.getByRole("slider", { name: "Range start" })
    fireEvent.pointerDown(start, { pointerId: 2, clientX: 61 })
    fireEvent.pointerMove(start, { pointerId: 2, clientX: -50 })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 0, endMs: 20_000 })
  })

  it("a handle dragged across the other becomes that end, and keeps following the pointer", () => {
    const onRange = vi.fn()
    render(<Harness initial={{ startMs: 6_100, endMs: 11_500 }} onSeek={vi.fn()} onRange={onRange} />)
    sizeTrack()

    const start = screen.getByRole("slider", { name: "Range start" })
    fireEvent.pointerDown(start, { pointerId: 1, clientX: 61 })
    fireEvent.pointerMove(start, { pointerId: 1, clientX: 150 })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 11_500, endMs: 15_000 })
    // The same pointer keeps dragging what is now the end.
    fireEvent.pointerMove(start, { pointerId: 1, clientX: 170 })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 11_500, endMs: 17_000 })
    fireEvent.pointerUp(start, { pointerId: 1 })
  })

  it("arrow keys nudge a handle by one frame, Shift by one second — without seeking", () => {
    const onSeek = vi.fn()
    const onRange = vi.fn()
    render(<Harness initial={{ startMs: 6_100, endMs: 11_500 }} onSeek={onSeek} onRange={onRange} frameDurationMs={40} />)
    sizeTrack()

    const end = screen.getByRole("slider", { name: "Range end" })
    fireEvent.keyDown(end, { key: "ArrowRight" })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 6_100, endMs: 11_540 })
    fireEvent.keyDown(screen.getByRole("slider", { name: "Range end" }), { key: "ArrowLeft", shiftKey: true })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 6_100, endMs: 10_540 })
    expect(onSeek).not.toHaveBeenCalled()
  })

  it("shows the frame timecode in the handle's tooltip when the rate is known", () => {
    render(<Harness initial={{ startMs: 6_100, endMs: 11_500 }} onSeek={vi.fn()} onRange={vi.fn()} />)
    expect(screen.getByRole("slider", { name: "Range start" }).getAttribute("title")).toContain("00:00:06:02")
  })

  it("no range, no handles — and the track still seeks", () => {
    const onSeek = vi.fn()
    // jsdom has no pointer capture; the track asks for it when a scrub starts.
    Element.prototype.setPointerCapture ??= vi.fn()
    render(<Harness initial={null} onSeek={onSeek} onRange={vi.fn()} />)
    expect(screen.queryByRole("slider", { name: "Range start" })).toBeNull()
    const track = sizeTrack()
    fireEvent.pointerDown(track, { pointerId: 1, clientX: 50 })
    expect(onSeek).toHaveBeenCalledWith(5)
  })
})

describe("ReviewPlayerBar dragging the whole range", () => {
  const RANGE = { startMs: 6_100, endMs: 11_500 }
  const body = () => screen.getByRole("slider", { name: "Range" })

  beforeEach(() => {
    // jsdom has no pointer capture; the track asks for it when a scrub starts.
    Element.prototype.setPointerCapture ??= vi.fn()
  })

  function setup() {
    const onSeek = vi.fn()
    const onRange = vi.fn()
    const onPreview = vi.fn()
    render(<Harness initial={RANGE} onSeek={onSeek} onRange={onRange} onPreview={onPreview} />)
    sizeTrack()
    return { onSeek, onRange, onPreview }
  }

  it("moves both ends together and shows the frame it starts on", () => {
    const { onSeek, onRange, onPreview } = setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 100 })
    fireEvent.pointerUp(body(), { pointerId: 1, clientX: 100 })

    expect(onRange).toHaveBeenLastCalledWith({ startMs: 8_100, endMs: 13_500 })
    expect(onPreview).toHaveBeenLastCalledWith(8_100)
    expect(onSeek).not.toHaveBeenCalled()
  })

  it("stops at the end of the video without shrinking", () => {
    const { onRange } = setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 900 })

    expect(onRange).toHaveBeenLastCalledWith({ startMs: 14_600, endMs: 20_000 })
  })

  it("a click on it seeks, like the rest of the track, and leaves the range alone", () => {
    const { onSeek, onRange } = setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerUp(body(), { pointerId: 1, clientX: 80 })

    expect(onSeek).toHaveBeenCalledWith(8)
    expect(onRange).not.toHaveBeenCalled()
  })

  it("a hand that trembles less than the threshold is still a click", () => {
    const { onSeek, onRange } = setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 82 })
    fireEvent.pointerUp(body(), { pointerId: 1, clientX: 82 })

    expect(onRange).not.toHaveBeenCalled()
    expect(onSeek).toHaveBeenCalledWith(8.2)
  })

  it("another finger on the screen doesn't take the drag over", () => {
    const { onRange } = setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 2, clientX: 150 })

    expect(onRange).not.toHaveBeenCalled()
  })

  it("Escape puts the range and the playhead back, and nothing behind it hears", () => {
    const { onRange, onPreview } = setup()
    const behind = vi.fn()
    document.addEventListener("keydown", behind)

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 100 })
    fireEvent.keyDown(document.body, { key: "Escape" })
    document.removeEventListener("keydown", behind)

    expect(onRange).toHaveBeenLastCalledWith(RANGE)
    expect(onPreview).toHaveBeenLastCalledWith(6_100)
    expect(behind).not.toHaveBeenCalled()
  })

  it("after Escape the pointer is free: moving it does nothing", () => {
    const { onRange } = setup()
    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 100 })
    fireEvent.keyDown(document.body, { key: "Escape" })
    onRange.mockClear()

    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 150 })

    expect(onRange).not.toHaveBeenCalled()
  })

  it.each([
    ["the browser cancels the pointer", (el: HTMLElement) => fireEvent.pointerCancel(el, { pointerId: 1 })],
    ["the capture is lost", (el: HTMLElement) => fireEvent.lostPointerCapture(el, { pointerId: 1 })],
  ])("goes back when %s", (_name, lose) => {
    const { onRange } = setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 100 })
    lose(body())

    expect(onRange).toHaveBeenLastCalledWith(RANGE)
  })

  it("letting go normally is final: the capture ending after it takes nothing back", () => {
    const { onRange } = setup()
    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 100 })
    fireEvent.pointerUp(body(), { pointerId: 1, clientX: 100 })
    onRange.mockClear()

    fireEvent.lostPointerCapture(body(), { pointerId: 1 })

    expect(onRange).not.toHaveBeenCalled()
  })

  it("a handle cancelled mid-drag goes back too", () => {
    const { onRange } = setup()
    const end = screen.getByRole("slider", { name: "Range end" })

    fireEvent.pointerDown(end, { pointerId: 1, clientX: 115 })
    fireEvent.pointerMove(end, { pointerId: 1, clientX: 150 })
    fireEvent.keyDown(document.body, { key: "Escape" })

    expect(onRange).toHaveBeenLastCalledWith(RANGE)
  })

  it("shows its start, end and length while it's dragged, and not after", () => {
    setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(body(), { pointerId: 1, clientX: 90 })
    expect(screen.getByRole("status")).toHaveTextContent("0:07.1 – 0:12.5 (5.4 s)")

    fireEvent.pointerUp(body(), { pointerId: 1, clientX: 90 })
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("the keys of the page stay out of a drag", () => {
    setup()

    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })

    expect(document.querySelector("[data-range-gesture]")).not.toBeNull()
  })

  it("handles that leave mid-drag end it: a drag left on would hold the page's keys for good", () => {
    function Vanishing({ range }: { range: TimeRange | null }) {
      return (
        <ReviewPlayerBar
          duration={20}
          currentTime={6.1}
          playing={false}
          muted={false}
          volume={1}
          speed={1}
          fullscreen={false}
          markers={[]}
          section={null}
          range={range}
          onRangeChange={() => {}}
          onSeek={() => {}}
          onTogglePlay={() => {}}
          onRestart={() => {}}
          onToggleMute={() => {}}
          onVolume={() => {}}
          onSpeed={() => {}}
          onMarker={() => {}}
        />
      )
    }
    const { rerender } = render(<Vanishing range={RANGE} />)
    sizeTrack()
    fireEvent.pointerDown(body(), { pointerId: 1, clientX: 80 })
    expect(document.querySelector("[data-range-gesture]")).not.toBeNull()

    rerender(<Vanishing range={null} />)

    expect(document.querySelector("[data-range-gesture]")).toBeNull()
  })

  it("arrow keys move it one frame, Shift one second, and show where it lands", () => {
    const onRange = vi.fn()
    const onPreview = vi.fn()
    render(<Harness initial={RANGE} onSeek={vi.fn()} onRange={onRange} onPreview={onPreview} frameDurationMs={40} />)
    sizeTrack()

    fireEvent.keyDown(body(), { key: "ArrowRight" })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 6_140, endMs: 11_540 })
    fireEvent.keyDown(body(), { key: "ArrowLeft", shiftKey: true })
    expect(onRange).toHaveBeenLastCalledWith({ startMs: 5_140, endMs: 10_540 })
    expect(onPreview).toHaveBeenLastCalledWith(5_140)
  })

  it("a point has nothing between its handles to grab", () => {
    render(<Harness initial={{ startMs: 6_100, endMs: 6_100 }} onSeek={vi.fn()} onRange={vi.fn()} />)

    expect(screen.queryByRole("slider", { name: "Range" })).toBeNull()
  })
})

describe("ReviewPlayerBar dragging the playhead", () => {
  beforeEach(() => {
    Element.prototype.setPointerCapture ??= vi.fn()
  })

  it("scrubs on the way and seeks where it's let go", () => {
    const onSeek = vi.fn()
    const onScrub = vi.fn()
    render(<Harness initial={null} onSeek={onSeek} onRange={vi.fn()} onScrub={onScrub} />)
    const track = sizeTrack()

    fireEvent.pointerDown(track, { pointerId: 1, clientX: 50 })
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 80 })
    fireEvent.pointerMove(track, { pointerId: 1, clientX: 90 })
    fireEvent.pointerUp(track, { pointerId: 1, clientX: 90 })

    expect(onScrub.mock.calls).toEqual([[8], [9]])
    expect(onSeek.mock.calls).toEqual([[5], [9]])
  })

  it("a click seeks once", () => {
    const onSeek = vi.fn()
    render(<Harness initial={null} onSeek={onSeek} onRange={vi.fn()} onScrub={vi.fn()} />)
    const track = sizeTrack()

    fireEvent.pointerDown(track, { pointerId: 1, clientX: 50 })
    fireEvent.pointerUp(track, { pointerId: 1, clientX: 50 })

    expect(onSeek).toHaveBeenCalledOnce()
  })
})

describe("ReviewPlayerBar play window", () => {
  function setup(loop = false) {
    const onToggleLoop = vi.fn()
    const onCloseWindow = vi.fn()
    render(
      <ReviewPlayerBar
        duration={20}
        currentTime={8}
        playing={false}
        muted={false}
        volume={1}
        speed={1}
        fullscreen={false}
        markers={[]}
        section={null}
        playWindow={{ startMs: 8_000, endMs: 12_000, loop }}
        onToggleLoop={onToggleLoop}
        onCloseWindow={onCloseWindow}
        onSeek={() => {}}
        onTogglePlay={() => {}}
        onRestart={() => {}}
        onToggleMute={() => {}}
        onVolume={() => {}}
        onSpeed={() => {}}
        onToggleFullscreen={() => {}}
        onMarker={() => {}}
      />
    )
    return { onToggleLoop, onCloseWindow }
  }

  it("says what's playing", () => {
    setup()

    expect(screen.getByText("Playing 0:08–0:12")).toBeVisible()
  })

  it("Loop and × are one click each", () => {
    const { onToggleLoop, onCloseWindow } = setup()

    fireEvent.click(screen.getByRole("button", { name: "Loop" }))
    fireEvent.click(screen.getByRole("button", { name: "Stop playing only this range" }))

    expect(onToggleLoop).toHaveBeenCalledOnce()
    expect(onCloseWindow).toHaveBeenCalledOnce()
  })

  it("shows when it's looping", () => {
    setup(true)

    expect(screen.getByRole("button", { name: "Loop" })).toHaveAttribute("aria-pressed", "true")
  })

  it("no window, no chip", () => {
    render(
      <ReviewPlayerBar
        duration={20}
        currentTime={8}
        playing={false}
        muted={false}
        volume={1}
        speed={1}
        fullscreen={false}
        markers={[]}
        section={null}
        onSeek={() => {}}
        onTogglePlay={() => {}}
        onRestart={() => {}}
        onToggleMute={() => {}}
        onVolume={() => {}}
        onSpeed={() => {}}
        onToggleFullscreen={() => {}}
        onMarker={() => {}}
      />
    )

    expect(screen.queryByText(/^Playing/)).toBeNull()
  })
})
