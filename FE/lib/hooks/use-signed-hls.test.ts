import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { renderHook, waitFor } from "@testing-library/react"

import { useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"

/** A stand-in for hls.js: records what the hook does with it, and lets a test fire its ERROR event. */
const hlsState = vi.hoisted(() => ({
  supported: true,
  instances: [] as Array<{
    loadSource: ReturnType<typeof import("vitest").vi.fn>
    attachMedia: ReturnType<typeof import("vitest").vi.fn>
    recoverMediaError: ReturnType<typeof import("vitest").vi.fn>
    destroy: ReturnType<typeof import("vitest").vi.fn>
    emitError: (data: object) => void
  }>,
}))

vi.mock("hls.js", () => {
  class FakeHls {
    static isSupported = () => hlsState.supported
    static Events = { ERROR: "hlsError" }
    static ErrorTypes = { NETWORK_ERROR: "networkError", MEDIA_ERROR: "mediaError" }
    private handler: ((event: string, data: object) => void) | null = null
    loadSource = vi.fn()
    attachMedia = vi.fn()
    recoverMediaError = vi.fn()
    destroy = vi.fn()
    constructor() {
      hlsState.instances.push(this as never)
    }
    on(_event: string, handler: (event: string, data: object) => void) {
      this.handler = handler
    }
    emitError(data: object) {
      this.handler?.("hlsError", data)
    }
  }
  return { default: FakeHls }
})

const ticket = { playbackId: "pb-1", token: "tok" }

function setup(canPlayNative: "" | "maybe") {
  const video = document.createElement("video")
  vi.spyOn(video, "canPlayType").mockReturnValue(canPlayNative)
  const loadTicket = vi.fn(async () => ticket)
  const hook = renderHook(() => useSignedHlsPlayback({ current: video }, "version-1", loadTicket))
  return { video, loadTicket, hook }
}

beforeEach(() => {
  hlsState.supported = true
  hlsState.instances.length = 0
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("useSignedHlsPlayback", () => {
  /**
   * B1: Chrome answers "maybe" for HLS but its built-in player rejects Mux's streams, and the hook used to trust
   * the answer — every Chrome viewer got "Playback stopped. Reload the page to try again."
   */
  it("plays through hls.js wherever it's supported, even when the browser claims native HLS", async () => {
    const { video } = setup("maybe")
    await waitFor(() => expect(hlsState.instances).toHaveLength(1))
    expect(hlsState.instances[0].loadSource).toHaveBeenCalledWith("https://stream.mux.com/pb-1.m3u8?token=tok")
    expect(hlsState.instances[0].attachMedia).toHaveBeenCalledWith(video)
    expect(video.getAttribute("src")).toBeNull()
  })

  it("falls back to the browser's own player only where hls.js can't run", async () => {
    hlsState.supported = false
    const { video } = setup("maybe")
    await waitFor(() => expect(video.getAttribute("src")).toBe("https://stream.mux.com/pb-1.m3u8?token=tok"))
    expect(hlsState.instances).toHaveLength(0)
  })

  it("says so when neither can play it", async () => {
    hlsState.supported = false
    const { hook } = setup("")
    await waitFor(() => expect(hook.result.current).toBe("This browser can't play back this video."))
  })

  it("rebuilds the media pipeline once on a fatal media error before giving up", async () => {
    const { hook } = setup("")
    await waitFor(() => expect(hlsState.instances).toHaveLength(1))
    const hls = hlsState.instances[0]

    hls.emitError({ fatal: true, type: "mediaError", details: "bufferAppendError" })
    expect(hls.recoverMediaError).toHaveBeenCalledTimes(1)
    expect(hook.result.current).toBeNull()

    hls.emitError({ fatal: true, type: "mediaError", details: "bufferAppendError" })
    await waitFor(() => expect(hook.result.current).toBe("Playback stopped. Reload the page to try again."))
  })

  it("mints a fresh ticket on a fatal network error, as an expired token looks", async () => {
    const { loadTicket } = setup("")
    await waitFor(() => expect(hlsState.instances).toHaveLength(1))
    hlsState.instances[0].emitError({ fatal: true, type: "networkError", details: "manifestLoadError" })
    await waitFor(() => expect(loadTicket).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(hlsState.instances).toHaveLength(2))
  })
})
