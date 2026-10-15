import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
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
  frameDurationMs,
}: {
  initial: TimeRange | null
  onSeek: (seconds: number) => void
  onRange: (range: TimeRange) => void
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
      onRangeChange={(next) => {
        onRange(next)
        setRange(next)
      }}
      onSeek={onSeek}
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
  it("dragging a handle sets the range and never seeks", () => {
    const onSeek = vi.fn()
    const onRange = vi.fn()
    render(<Harness initial={{ startMs: 6_100, endMs: 6_100 }} onSeek={onSeek} onRange={onRange} />)
    sizeTrack()

    const end = screen.getByRole("slider", { name: "Range end" })
    fireEvent.pointerDown(end, { pointerId: 1, clientX: 61 })
    fireEvent.pointerMove(end, { pointerId: 1, clientX: 115 })
    fireEvent.pointerUp(end, { pointerId: 1 })

    expect(onRange).toHaveBeenLastCalledWith({ startMs: 6_100, endMs: 11_500 })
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
