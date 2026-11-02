import { useRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"

import { installFakeVideo } from "@/lib/testing/fake-video"
import { useSignedHlsPlayback, type SignedPlaybackTicket } from "@/lib/hooks/use-signed-hls"

// What the hook needs from hls.js: an instance per attach, its source, and the error event.
const hlsMock = vi.hoisted(() => {
  const instances: {
    destroyed: boolean
    source: string | null
    onError: ((event: string, data: { fatal: boolean; type: string }) => void) | null
  }[] = []
  class FakeHls {
    static isSupported = () => true
    static Events = { ERROR: "hlsError" }
    static ErrorTypes = { NETWORK_ERROR: "networkError", MEDIA_ERROR: "mediaError" }
    state = { destroyed: false, source: null as string | null, onError: null as never }
    constructor() {
      instances.push(this.state)
    }
    on(_event: string, handler: never) {
      this.state.onError = handler
    }
    loadSource(source: string) {
      this.state.source = source
    }
    attachMedia() {}
    destroy() {
      this.state.destroyed = true
    }
  }
  return { instances, FakeHls }
})
vi.mock("hls.js", () => ({ default: hlsMock.FakeHls }))

function Player({
  sourceKey,
  loadTicket,
  getResumeAt,
}: {
  sourceKey: string | null
  loadTicket: () => Promise<SignedPlaybackTicket>
  getResumeAt?: () => number | null
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const error = useSignedHlsPlayback(ref, sourceKey, loadTicket, getResumeAt)
  return (
    <>
      <video ref={ref} data-testid="video" />
      {error && <p>{error}</p>}
    </>
  )
}

const ticket = (token = "tok") => async () => ({ playbackId: "play", token })
const fatalNetwork = { fatal: true, type: "networkError" }
const latest = () => hlsMock.instances.at(-1)!

beforeEach(() => {
  installFakeVideo()
  hlsMock.instances.length = 0
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("useSignedHlsPlayback", () => {
  it("attaches the signed stream of the current source", async () => {
    render(<Player sourceKey="v1" loadTicket={ticket()} />)

    await waitFor(() => expect(latest()?.source).toContain("stream.mux.com/play.m3u8?token=tok"))
  })

  it("attaches nothing until there is a source", async () => {
    const load = vi.fn(ticket())
    render(<Player sourceKey={null} loadTicket={load} />)

    await act(async () => {})
    expect(load).not.toHaveBeenCalled()
  })

  it("an expired ticket mints a new one and resumes where playback was", async () => {
    const load = vi.fn(ticket())
    render(<Player sourceKey="v1" loadTicket={load} />)
    await waitFor(() => expect(latest()?.source).toBeTruthy())
    const video = screen.getByTestId("video") as HTMLVideoElement
    video.currentTime = 42
    const first = latest()

    act(() => first.onError!("hlsError", fatalNetwork))

    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(first.destroyed).toBe(true)
    expect(load).toHaveBeenCalledTimes(2)
    video.currentTime = 0
    act(() => void video.dispatchEvent(new Event("loadedmetadata")))
    expect(video.currentTime).toBe(42)
  })

  it("gives up after two recoveries in a row, and says so", async () => {
    render(<Player sourceKey="v1" loadTicket={ticket()} />)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))

    act(() => latest().onError!("hlsError", fatalNetwork))
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    act(() => latest().onError!("hlsError", fatalNetwork))
    await waitFor(() => expect(hlsMock.instances).toHaveLength(3))
    act(() => latest().onError!("hlsError", fatalNetwork))

    expect(await screen.findByText("Playback stopped. Reload the page to try again.")).toBeVisible()
  })

  it("playing again resets the count, so a long session can recover more than twice", async () => {
    render(<Player sourceKey="v1" loadTicket={ticket()} />)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const video = screen.getByTestId("video")

    for (let round = 2; round <= 4; round++) {
      act(() => latest().onError!("hlsError", fatalNetwork))
      await waitFor(() => expect(hlsMock.instances).toHaveLength(round))
      act(() => void video.dispatchEvent(new Event("playing")))
    }

    expect(screen.queryByText(/Playback stopped/)).toBeNull()
  })

  it("a moment asked for while the stream was down beats the one playback stopped at", async () => {
    render(<Player sourceKey="v1" loadTicket={ticket()} getResumeAt={() => 12} />)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const video = screen.getByTestId("video") as HTMLVideoElement
    video.currentTime = 42

    act(() => latest().onError!("hlsError", fatalNetwork))
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    act(() => void video.dispatchEvent(new Event("loadedmetadata")))

    expect(video.currentTime).toBe(12)
  })

  it("a ticket that can't be read says why", async () => {
    render(<Player sourceKey="v1" loadTicket={() => Promise.reject(new Error("This link isn't available anymore."))} />)

    expect(await screen.findByText("This link isn't available anymore.")).toBeVisible()
  })

  it("a new source tears the old stream down", async () => {
    const { rerender } = render(<Player sourceKey="v1" loadTicket={ticket()} />)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))

    rerender(<Player sourceKey="v2" loadTicket={ticket("other")} />)

    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))
    expect(hlsMock.instances[0].destroyed).toBe(true)
  })

  it("a recovery that never finished doesn't throw the next version to the old moment", async () => {
    const { rerender } = render(<Player sourceKey="v1" loadTicket={ticket()} />)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(1))
    const video = screen.getByTestId("video") as HTMLVideoElement
    video.currentTime = 42
    act(() => latest().onError!("hlsError", fatalNetwork))
    await waitFor(() => expect(hlsMock.instances).toHaveLength(2))

    rerender(<Player sourceKey="v2" loadTicket={ticket("other")} />)
    await waitFor(() => expect(hlsMock.instances).toHaveLength(3))
    video.currentTime = 0
    act(() => void video.dispatchEvent(new Event("loadedmetadata")))

    expect(video.currentTime).toBe(0)
  })
})
