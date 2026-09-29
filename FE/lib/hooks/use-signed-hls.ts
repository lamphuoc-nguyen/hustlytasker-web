"use client"

import { useEffect, useRef, useState, type RefObject } from "react"

export interface SignedPlaybackTicket {
  playbackId: string
  token: string
}

/** Fresh tickets minted in a row before giving up — reset as soon as playback resumes. */
const MAX_RECOVERIES = 2

/**
 * Attaches a Mux signed-playback HLS stream to a `<video>`.
 *
 * Playback tickets expire (backend default: 120 minutes), and a review page is often left open far longer
 * than that. So a fatal network error — which is what an expired token looks like mid-session — mints a new
 * ticket and resumes at the same position instead of leaving a dead player.
 *
 * hls.js plays the stream wherever it can (anywhere with Media Source Extensions); the browser's own HLS player is
 * only the fallback, for iPhones without MSE, where it reports the same failures as an `error` event on the element.
 * The order matters (B1): desktop Chrome now answers "maybe" to `canPlayType("application/vnd.apple.mpegurl")`,
 * but its built-in player rejects Mux's streams ("no supported source"), so asking the browser first sent every
 * Chrome viewer down a path that could only end in "Playback stopped".
 *
 * `sourceKey` identifies the stream (use the version id); pass `null` while there's nothing to play. The
 * `<video>` must be mounted whenever `sourceKey` is non-null. Returns a user-facing error, or `null`.
 */
export function useSignedHlsPlayback(
  videoRef: RefObject<HTMLVideoElement | null>,
  sourceKey: string | null,
  loadTicket: () => Promise<SignedPlaybackTicket>,
): string | null {
  const loadTicketRef = useRef(loadTicket)
  useEffect(() => {
    loadTicketRef.current = loadTicket
  })

  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !sourceKey) return
    const key = sourceKey
    let cancelled = false
    let hls: import("hls.js").default | null = null
    let recoveries = 0
    // hls.js's own recipe for a fatal media error (a decode or buffer hiccup): rebuild the media pipeline once in
    // place before calling the stream dead. Reset, like `recoveries`, once playback runs again.
    let mediaRecovered = false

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
        video.addEventListener("loadedmetadata", () => (video.currentTime = resumeAt), { once: true })
      }

      const { default: Hls } = await import("hls.js")
      if (cancelled) return
      if (!Hls.isSupported()) {
        if (video.canPlayType("application/vnd.apple.mpegurl")) video.src = src
        else fail("This browser can't play back this video.")
        return
      }
      const instance = new Hls()
      hls = instance
      instance.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || hls !== instance) return
        // What actually failed, for whoever opens the console — the viewer only ever sees the one line below.
        console.warn("[video] fatal playback error", data.type, data.details, data.response?.code ?? "")
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && recoveries < MAX_RECOVERIES) {
          recover()
          return
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered) {
          mediaRecovered = true
          instance.recoverMediaError()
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
      void attach(at)
    }

    // Only the native fallback reports stream failures here; with hls.js attached, its ERROR event owns them.
    const onNativeError = () => {
      if (hls || cancelled) return
      console.warn("[video] native playback error", video.error?.code, video.error?.message ?? "")
      if (recoveries < MAX_RECOVERIES) recover()
      else fail("Playback stopped. Reload the page to try again.")
    }
    const onPlaying = () => {
      recoveries = 0
      mediaRecovered = false
    }

    video.addEventListener("error", onNativeError)
    video.addEventListener("playing", onPlaying)
    void attach(0)

    return () => {
      cancelled = true
      hls?.destroy()
      video.removeEventListener("error", onNativeError)
      video.removeEventListener("playing", onPlaying)
    }
  }, [videoRef, sourceKey])

  return failure && failure.key === sourceKey ? failure.message : null
}
