import { vi } from "vitest"

interface FakeState {
  paused: boolean
  currentTime: number
}

/**
 * jsdom has no media engine: `play()` and `pause()` only log "not implemented", and nothing moves the clock. This gives
 * every <video> a clock a test can drive, and the events a real element fires. `vi.restoreAllMocks()` takes it off.
 */
export function installFakeVideo({ durationSec = 60 }: { durationSec?: number } = {}) {
  const states = new WeakMap<HTMLMediaElement, FakeState>()
  const stateOf = (video: HTMLMediaElement) => {
    let state = states.get(video)
    if (!state) {
      state = { paused: true, currentTime: 0 }
      states.set(video, state)
    }
    return state
  }
  const proto = HTMLMediaElement.prototype

  vi.spyOn(proto, "paused", "get").mockImplementation(function (this: HTMLMediaElement) {
    return stateOf(this).paused
  })
  vi.spyOn(proto, "currentTime", "get").mockImplementation(function (this: HTMLMediaElement) {
    return stateOf(this).currentTime
  })
  vi.spyOn(proto, "currentTime", "set").mockImplementation(function (this: HTMLMediaElement, seconds: number) {
    stateOf(this).currentTime = seconds
  })
  vi.spyOn(proto, "duration", "get").mockReturnValue(durationSec)
  vi.spyOn(proto, "play").mockImplementation(function (this: HTMLMediaElement) {
    const state = stateOf(this)
    if (state.paused) {
      state.paused = false
      this.dispatchEvent(new Event("play"))
    }
    return Promise.resolve()
  })
  vi.spyOn(proto, "pause").mockImplementation(function (this: HTMLMediaElement) {
    const state = stateOf(this)
    if (!state.paused) {
      state.paused = true
      this.dispatchEvent(new Event("pause"))
    }
  })

  return {
    /** The stream attached: the element knows its length. */
    loadMetadata(video: HTMLMediaElement) {
      video.dispatchEvent(new Event("loadedmetadata"))
    },
    /** Playback reached `seconds`. */
    tick(video: HTMLMediaElement, seconds: number) {
      stateOf(video).currentTime = seconds
      video.dispatchEvent(new Event("timeupdate"))
    },
  }
}
