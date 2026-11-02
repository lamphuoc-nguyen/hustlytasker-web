import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useReviewTransport, type PlayRange } from "@/lib/hooks/use-review-transport"
import { installFakeVideo } from "@/lib/testing/fake-video"

const WINDOW: PlayRange = { startMs: 8_000, endMs: 12_000, loop: false }

function setup(playWindow: PlayRange | null = null) {
  const onLeaveWindow = vi.fn()
  const fake = installFakeVideo({ durationSec: 60 })
  const video = document.createElement("video")
  const hook = renderHook((range: PlayRange | null) => useReviewTransport("v1", { playWindow: range, onLeaveWindow }), {
    initialProps: playWindow,
  })
  act(() => hook.result.current.attachVideo(video))
  act(() => fake.loadMetadata(video))
  const transport = () => hook.result.current
  /** Sets the clock without a seek being counted, as playback does. */
  const playFrom = async (seconds: number) => {
    act(() => fake.tick(video, seconds))
    await act(() => video.play())
    fake.seeks.length = 0
  }
  return { ...fake, video, hook, transport, onLeaveWindow, playFrom }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("seeks from a drag", () => {
  it("run one at a time, and the newest goes when the last one lands", () => {
    const { video, seeks, transport } = setup()

    act(() => {
      transport().scrubTo(1)
      transport().scrubTo(2)
      transport().scrubTo(3)
    })
    expect(seeks).toEqual([1])

    act(() => {
      video.dispatchEvent(new Event("seeked"))
    })
    expect(seeks).toEqual([1, 3])
  })

  it("the playhead answers at once, whatever the picture is doing", () => {
    const { transport } = setup()

    act(() => {
      transport().scrubTo(1)
      transport().scrubTo(3)
    })

    expect(transport().currentTime).toBe(3)
  })

  it("the clock of a seek on its way doesn't pull the playhead back", () => {
    const { video, tick, transport } = setup()
    act(() => {
      transport().scrubTo(1)
      transport().scrubTo(3)
    })

    act(() => tick(video, 1))

    expect(transport().currentTime).toBe(3)
  })

  it("a seek that never lands doesn't hold the rest up", () => {
    vi.useFakeTimers()
    const { seeks, transport } = setup()
    act(() => {
      transport().scrubTo(1)
      transport().scrubTo(3)
    })

    act(() => {
      vi.advanceTimersByTime(400)
    })

    expect(seeks).toEqual([1, 3])
  })

  it("a plain seek replaces whatever a drag still had waiting", () => {
    const { video, seeks, transport } = setup()
    act(() => {
      transport().scrubTo(1)
      transport().scrubTo(3)
      transport().seekTo(5)
    })

    act(() => {
      video.dispatchEvent(new Event("seeked"))
    })

    expect(seeks).toEqual([1, 5])
    expect(transport().currentTime).toBe(5)
  })
})

describe("a play window", () => {
  it("stops at its end, on its end", async () => {
    const { video, tick, playFrom, transport } = setup(WINDOW)
    await playFrom(11.9)

    act(() => tick(video, 12.2))

    expect(video.paused).toBe(true)
    expect(video.currentTime).toBe(12)
    expect(transport().currentTime).toBe(12)
  })

  it("goes by the frames shown where the browser reports them: timeupdate is far too coarse at 2x", async () => {
    let onFrame: VideoFrameRequestCallback = () => {}
    const { video, playFrom, hook } = setup()
    video.requestVideoFrameCallback = vi.fn((callback) => {
      onFrame = callback
      return 1
    })
    video.cancelVideoFrameCallback = vi.fn()
    hook.rerender(WINDOW)
    await playFrom(11.9)

    act(() => {
      video.currentTime = 12.03
      onFrame(0, {} as VideoFrameCallbackMetadata)
    })

    expect(video.paused).toBe(true)
  })

  it("loops from its start, and keeps playing", async () => {
    const { video, tick, seeks, playFrom } = setup({ ...WINDOW, loop: true })
    await playFrom(11.9)

    act(() => tick(video, 12.1))

    expect(seeks).toEqual([8])
    expect(video.paused).toBe(false)
  })

  it("waits for a seek to land before judging the clock again", async () => {
    const { video, tick, seeks, setSeeking, playFrom } = setup({ ...WINDOW, loop: true })
    await playFrom(11.9)

    act(() => tick(video, 12.1))
    setSeeking(video, true)
    act(() => tick(video, 12.1))

    expect(seeks).toEqual([8])
  })

  it("that runs to the very end of the media: the end of the video counts as its end", async () => {
    const { video, tick, playFrom, transport } = setup({ startMs: 50_000, endMs: 60_004, loop: false })
    await playFrom(59.9)

    act(() => tick(video, 60))

    expect(video.paused).toBe(true)
    expect(transport().currentTime).toBe(60)
  })

  it("loops past the video's own end", async () => {
    const { video, seeks, playFrom } = setup({ startMs: 50_000, endMs: 60_000, loop: true })
    await playFrom(59.9)

    await act(async () => {
      await video.pause()
      video.dispatchEvent(new Event("ended"))
    })

    expect(seeks).toEqual([50])
    expect(video.paused).toBe(false)
  })

  it("plays from its start when stopped at its end", async () => {
    const { video, tick, seeks, transport } = setup(WINDOW)
    act(() => tick(video, 12))

    await act(async () => transport().togglePlay())

    expect(seeks).toEqual([8])
    expect(video.paused).toBe(false)
  })

  it("plays from its start when stopped at the end of the media, even with its own end a few ms past that", async () => {
    const { video, tick, seeks, transport } = setup({ startMs: 50_000, endMs: 60_100, loop: false })
    act(() => tick(video, 60))

    await act(async () => transport().togglePlay())

    expect(seeks).toEqual([50])
  })

  it("plays from its start when the playhead is outside it", async () => {
    const { video, tick, seeks, transport } = setup(WINDOW)
    act(() => tick(video, 30))

    await act(async () => transport().togglePlay())

    expect(seeks).toEqual([8])
  })

  it("plays on from where it is inside it", async () => {
    const { video, tick, seeks, transport } = setup(WINDOW)
    act(() => tick(video, 10))

    await act(async () => transport().togglePlay())

    expect(seeks).toEqual([])
    expect(video.paused).toBe(false)
  })

  it.each([
    ["a seek", (t: ReturnType<typeof useReviewTransport>) => t.userSeek(30)],
    ["a drag", (t: ReturnType<typeof useReviewTransport>) => t.scrubTo(30)],
    ["a skip", (t: ReturnType<typeof useReviewTransport>) => t.skip(-20)],
  ])("ends when the viewer goes outside it with %s", (_name, move) => {
    const { video, tick, transport, onLeaveWindow } = setup(WINDOW)
    act(() => tick(video, 10))

    act(() => move(transport()))

    expect(onLeaveWindow).toHaveBeenCalledOnce()
  })

  it("stays when the viewer moves about inside it", () => {
    const { transport, onLeaveWindow } = setup(WINDOW)

    act(() => {
      transport().userSeek(9)
      transport().scrubTo(11)
    })

    expect(onLeaveWindow).not.toHaveBeenCalled()
  })

  it("stays when the screen moves the playhead, or the stream recovers by itself", () => {
    const { video, tick, transport, onLeaveWindow } = setup(WINDOW)

    act(() => transport().seekTo(30))
    act(() => tick(video, 0))

    expect(onLeaveWindow).not.toHaveBeenCalled()
  })

  it("does nothing once gone", async () => {
    const { video, tick, hook, playFrom } = setup(WINDOW)
    hook.rerender(null)
    await playFrom(11.9)

    act(() => tick(video, 13))

    expect(video.paused).toBe(false)
  })
})

describe("double speed", () => {
  it("lasts until the video stops, then the speed that was set comes back", async () => {
    const { video, playFrom, transport } = setup()
    act(() => transport().setSpeed(1.25))
    await playFrom(1)

    act(() => transport().doubleSpeed())
    expect(transport().speed).toBe(2)

    act(() => video.pause())
    expect(transport().speed).toBe(1.25)
  })

  it("a speed picked in between is the one that stays", async () => {
    const { video, playFrom, transport } = setup()
    await playFrom(1)

    act(() => transport().doubleSpeed())
    act(() => transport().setSpeed(1.5))
    act(() => video.pause())

    expect(transport().speed).toBe(1.5)
  })
})
