"use client"

import { useEffect, useRef, useState, type RefObject } from "react"

export interface SignedPlaybackTicket {
  playbackId: string
  token: string
}

/** Fresh tickets minted in a row before giving up — reset as soon as playback resumes. */
const MAX_RECOVERIES = 2

/** The hls.js player attached to each <video>, so a quality picker can list and pick renditions. */
const players = new WeakMap<HTMLVideoElement, import("hls.js").default>()

export interface QualityLevels {
  /** Renditions by height, highest first, with the index hls.js knows them by. */
  levels: { index: number; height: number }[]
  /** -1 = automatic (adaptive). */
  selected: number
  /** The rendition playing now (what "Auto" landed on), when known. */
  playingHeight: number | null
}

/** The renditions of the stream on `video`, or null when it plays natively (Safari) or hasn't loaded yet. */
export function qualityLevels(video: HTMLVideoElement | null): QualityLevels | null {
  const hls = video ? players.get(video) : undefined
  if (!hls || hls.levels.length === 0) return null
  const levels = hls.levels
    .map((level, index) => ({ index, height: level.height }))
    .filter((level) => level.height > 0)
    .sort((a, b) => b.height - a.height)
  const playing = hls.currentLevel >= 0 ? hls.levels[hls.currentLevel]?.height ?? null : null
  return { levels, selected: hls.autoLevelEnabled ? -1 : hls.currentLevel, playingHeight: playing }
}

/** Plays `video` at one rendition (`-1` = back to automatic). */
export function setQualityLevel(video: HTMLVideoElement | null, index: number) {
  const hls = video ? players.get(video) : undefined
  if (hls) hls.currentLevel = index
}

/**
 * Attaches a Mux signed-playback HLS stream to a `<video>`.
 *
 * Playback tickets expire (backend default: 120 minutes), and a review page is often left open far longer
 * than that. So a fatal network error — which is what an expired token looks like mid-session — mints a new
 * ticket and resumes at the same position instead of leaving a dead player. Safari plays HLS natively and
 * reports the same failure as an `error` event on the element, handled the same way.
 *
 * `sourceKey` identifies the stream (use the version id); pass `null` while there's nothing to play. The
 * `<video>` must be mounted whenever `sourceKey` is non-null. Returns a user-facing error, or `null`.
 *
 * `getResumeAt` is asked when a recovered stream is back: someone may have opened a note while it was down, and that
 * moment beats the one playback was at. Absent, or answering null, the stream resumes where it stopped.
 */
export function useSignedHlsPlayback(
  videoRef: RefObject<HTMLVideoElement | null>,
  sourceKey: string | null,
  loadTicket: () => Promise<SignedPlaybackTicket>,
  getResumeAt?: () => number | null,
): string | null {
  const loadTicketRef = useRef(loadTicket)
  const getResumeAtRef = useRef(getResumeAt)
  useEffect(() => {
    loadTicketRef.current = loadTicket
    getResumeAtRef.current = getResumeAt
  })

  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !sourceKey) return
    const key = sourceKey
    let cancelled = false
    let hls: import("hls.js").default | null = null
    let recoveries = 0
    // The pending resume of a recovery: it must die with this source, or it lands on the next version's clock.
    let resume: (() => void) | null = null

    const fail = (message: string) => {
      if (!cancelled) setFailure({ key, message })
    }

    async function attach(resumeAt: number) {
      let ticket: SignedPlaybackTicket
      try {
        ticket = await loadTicketRef.current()
      } catch (err) {
        fail(err instanceof Error && err.message ? err.message : "Couldn't load the video.")
        return
      }
      if (cancelled || !video) return

      const src = `https://stream.mux.com/${encodeURIComponent(ticket.playbackId)}.m3u8?token=${encodeURIComponent(ticket.token)}`
      if (resumeAt > 0) {
        resume = () => {
          resume = null
          video.currentTime = getResumeAtRef.current?.() ?? resumeAt
        }
        video.addEventListener("loadedmetadata", resume, { once: true })
      }

      // hls.js whenever the browser has Media Source Extensions; native HLS only where it doesn't (iOS Safari).
      // Recent Chrome also answers "maybe" to the HLS mime type, and its native player didn't play Mux's signed
      // streams — asking canPlayType first sent every up-to-date Chrome down that path to "Playback stopped".
      const { default: Hls } = await import("hls.js")
      if (cancelled) return
      if (!Hls.isSupported()) {
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = src
          return
        }
        fail("This browser can't play back this video.")
        return
      }
      const instance = new Hls()
      hls = instance
      players.set(video, instance)
      instance.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || hls !== instance) return
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && recoveries < MAX_RECOVERIES) {
          recover()
          return
        }
        fail("Playback stopped. Reload the page to try again.")
      })
      instance.loadSource(src)
      instance.attachMedia(video)
    }

    function recover() {
      recoveries++
      const at = video?.currentTime ?? 0
      hls?.destroy()
      hls = null
      if (video) players.delete(video)
      void attach(at)
    }

    // Only the native (Safari) path reports stream failures here; with hls.js attached, its ERROR event owns them.
    const onNativeError = () => {
      if (hls || cancelled) return
      if (recoveries < MAX_RECOVERIES) recover()
      else fail("Playback stopped. Reload the page to try again.")
    }
    const onPlaying = () => {
      recoveries = 0
    }

    video.addEventListener("error", onNativeError)
    video.addEventListener("playing", onPlaying)
    void attach(0)

    return () => {
      cancelled = true
      hls?.destroy()
      players.delete(video)
      if (resume) video.removeEventListener("loadedmetadata", resume)
      video.removeEventListener("error", onNativeError)
      video.removeEventListener("playing", onPlaying)
    }
  }, [videoRef, sourceKey])

  return failure && failure.key === sourceKey ? failure.message : null
}
