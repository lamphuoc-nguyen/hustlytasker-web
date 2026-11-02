"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** A moment to go to once a version's stream is attached. */
interface PendingSeek {
  versionId: string
  seconds: number
}

/** A stretch that playback stays inside: it stops at the end, or goes round from the start. */
export interface PlayRange {
  startMs: number
  endMs: number
  loop: boolean
}

/**
 * A drag asks for far more seeks than a stream can show, so one runs at a time and the newest goes when it lands, or
 * after this long if it never does (a stalled segment).
 */
const SCRUB_PATIENCE_MS = 400
/** How near a window's end counts as at it: a seek lands on a frame, not on the millisecond. */
const WINDOW_END_TOLERANCE_MS = 50
const DOUBLE_SPEED = 2

/**
 * The review player's <video> as React sees it, on both review pages: the clock, whether it plays, sound, speed, full
 * screen, and how to move it. `sourceKey` is the version meant to be on screen; `streamKey` comes back null until there
 * is an element to attach it to, so the stream hook can't fire at nothing and leave a black player. Going to a moment on
 * a version that isn't attached yet waits for its metadata; the latest request wins.
 *
 * `playWindow` holds playback to a stretch. `seekTo` is the screen moving the playhead; `userSeek` and `scrubTo` are the
 * viewer moving it, and leaving the stretch that way ends the window (`onLeaveWindow`). The stream recovering by itself
 * goes through neither, so a re-minted ticket can't end one.
 */
export function useReviewTransport(
  sourceKey: string | null,
  { playWindow = null, onLeaveWindow }: { playWindow?: PlayRange | null; onLeaveWindow?: () => void } = {}
) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element
    setVideo(element)
  }, [])

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeedValue] = useState(1)
  const [volume, setVolumeLevel] = useState(1)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  const pendingSeekRef = useRef<PendingSeek | null>(null)
  const streamKey = video ? sourceKey : null
  const scrubRef = useRef<{ seeking: boolean; next: number | null; patience?: ReturnType<typeof setTimeout> }>({
    seeking: false,
    next: null,
  })
  // The speed L doubled from: it comes back when the video stops.
  const speedBeforeDoubleRef = useRef<number | null>(null)
  const streamKeyRef = useRef(streamKey)
  const windowRef = useRef(playWindow)
  const onLeaveWindowRef = useRef(onLeaveWindow)
  useEffect(() => {
    streamKeyRef.current = streamKey
    windowRef.current = playWindow
    onLeaveWindowRef.current = onLeaveWindow
  })

  const nextScrub = useCallback(function next() {
    const scrub = scrubRef.current
    clearTimeout(scrub.patience)
    scrub.seeking = false
    const element = videoRef.current
    if (scrub.next === null || !element) return
    element.currentTime = scrub.next
    scrub.next = null
    scrub.seeking = true
    scrub.patience = setTimeout(next, SCRUB_PATIENCE_MS)
  }, [])

  useEffect(() => {
    if (!video) return
    // A scrub still has somewhere to go: the clock of the seek before it would pull the playhead back.
    const onTimeUpdate = () => {
      if (scrubRef.current.next === null) setCurrentTime(video.currentTime)
    }
    const onLoadedMetadata = () => {
      setDuration(video.duration || 0)
      const pending = pendingSeekRef.current
      if (!pending || pending.versionId !== streamKeyRef.current) return
      pendingSeekRef.current = null
      const at = Math.min(pending.seconds, video.duration || pending.seconds)
      video.currentTime = at
      setCurrentTime(at)
    }
    const onPlay = () => setPlaying(true)
    const onPause = () => {
      setPlaying(false)
      if (speedBeforeDoubleRef.current !== null) setSpeedValue(speedBeforeDoubleRef.current)
      speedBeforeDoubleRef.current = null
    }
    video.addEventListener("timeupdate", onTimeUpdate)
    video.addEventListener("loadedmetadata", onLoadedMetadata)
    video.addEventListener("play", onPlay)
    video.addEventListener("pause", onPause)
    video.addEventListener("seeked", nextScrub)
    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate)
      video.removeEventListener("loadedmetadata", onLoadedMetadata)
      video.removeEventListener("play", onPlay)
      video.removeEventListener("pause", onPause)
      video.removeEventListener("seeked", nextScrub)
      setPlaying(false)
    }
  }, [video, nextScrub])

  // Frame by frame where the browser can say so: `timeupdate` comes about four times a second, which at 2x is half a
  // second past the end. It's still listened to for a tab in the background, which gets no frames.
  useEffect(() => {
    if (!video || !playWindow) return
    const { startMs, endMs, loop } = playWindow
    const backToStart = () => {
      video.currentTime = startMs / 1000
      setCurrentTime(startMs / 1000)
    }
    const check = () => {
      if (video.paused || video.seeking) return
      const end = Math.min(endMs / 1000, video.duration || Number.POSITIVE_INFINITY)
      if (video.currentTime < end) return
      if (loop) {
        backToStart()
        return
      }
      video.pause()
      video.currentTime = end
      setCurrentTime(end)
    }
    // A window reaching the very end of the media: the clock can stop a hair short of `endMs`, and the video stops itself.
    const onEnded = () => {
      if (!loop) return
      backToStart()
      void video.play()
    }
    const watchesFrames = typeof video.requestVideoFrameCallback === "function"
    let frame = 0
    const onFrame = () => {
      check()
      frame = video.requestVideoFrameCallback(onFrame)
    }
    if (watchesFrames) frame = video.requestVideoFrameCallback(onFrame)
    video.addEventListener("timeupdate", check)
    video.addEventListener("ended", onEnded)
    return () => {
      if (watchesFrames) video.cancelVideoFrameCallback(frame)
      video.removeEventListener("timeupdate", check)
      video.removeEventListener("ended", onEnded)
    }
  }, [video, playWindow])

  // Sound and speed survive a new stream or element (a newer cut, a re-minted ticket).
  useEffect(() => {
    const element = videoRef.current
    if (!element) return
    element.defaultPlaybackRate = speed
    element.playbackRate = speed
    element.volume = volume
    element.muted = muted
  }, [video, streamKey, speed, volume, muted])

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  const seekTo = useCallback((seconds: number) => {
    const element = videoRef.current
    if (!element) return
    const scrub = scrubRef.current
    clearTimeout(scrub.patience)
    scrub.seeking = false
    scrub.next = null
    element.currentTime = seconds
    setCurrentTime(seconds)
  }, [])

  const leaveWindowIfOutside = useCallback((seconds: number) => {
    const range = windowRef.current
    if (range && (seconds * 1000 < range.startMs || seconds * 1000 > range.endMs)) onLeaveWindowRef.current?.()
  }, [])

  const userSeek = useCallback(
    (seconds: number) => {
      leaveWindowIfOutside(seconds)
      seekTo(seconds)
    },
    [leaveWindowIfOutside, seekTo]
  )

  /** A moment asked for by a drag: the playhead answers at once, the picture as fast as the stream can. */
  const scrubTo = useCallback(
    (seconds: number) => {
      leaveWindowIfOutside(seconds)
      setCurrentTime(seconds)
      scrubRef.current.next = seconds
      if (!scrubRef.current.seeking) nextScrub()
    },
    [leaveWindowIfOutside, nextScrub]
  )

  const pause = useCallback(() => videoRef.current?.pause(), [])

  const togglePlay = useCallback(() => {
    const element = videoRef.current
    if (!element) return
    if (!element.paused) {
      element.pause()
      return
    }
    // Outside the window, or stopped at its end: playing means from its start. Its end can be past the media's own, by
    // the few ms a stored length is rounded up.
    const range = windowRef.current
    if (range) {
      const atMs = element.currentTime * 1000
      const endMs = Math.min(range.endMs, (element.duration || Number.POSITIVE_INFINITY) * 1000)
      if (atMs < range.startMs || atMs >= endMs - WINDOW_END_TOLERANCE_MS) seekTo(range.startMs / 1000)
    }
    void element.play()
  }, [seekTo])

  const skip = useCallback(
    (deltaSeconds: number) => {
      const element = videoRef.current
      if (!element) return
      userSeek(Math.min(Math.max(element.currentTime + deltaSeconds, 0), element.duration || element.currentTime))
    },
    [userSeek]
  )

  const setSpeed = useCallback((next: number) => {
    speedBeforeDoubleRef.current = null
    setSpeedValue(next)
  }, [])

  /** L on a video already playing: double speed, until it stops. */
  const doubleSpeed = useCallback(() => {
    const element = videoRef.current
    if (!element || element.playbackRate >= DOUBLE_SPEED) return
    speedBeforeDoubleRef.current = element.playbackRate
    setSpeedValue(DOUBLE_SPEED)
  }, [])

  const setVolume = useCallback((next: number) => {
    setVolumeLevel(next)
    if (next > 0) setMuted(false)
  }, [])

  const toggleMute = useCallback(() => setMuted((value) => !value), [])

  /** `container` goes full screen, player bar and drawing with it. iPhones can only do that with the <video> itself. */
  const toggleFullscreen = useCallback((container: HTMLElement | null) => {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else if (container?.requestFullscreen) {
      void container.requestFullscreen()
    } else {
      ;(videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.()
    }
  }, [])

  /** `seconds` on `versionId`, as soon as that version's stream is attached. */
  const seekWhenAttached = useCallback((versionId: string, seconds: number) => {
    pendingSeekRef.current = { versionId, seconds }
    setCurrentTime(seconds)
  }, [])

  /** For the stream hook: a moment asked for while the stream was down beats the one it stopped at. */
  const getResumeAt = useCallback(() => pendingSeekRef.current?.seconds ?? null, [])

  return {
    videoRef,
    attachVideo,
    streamKey,
    playing,
    currentTime,
    duration,
    speed,
    setSpeed,
    doubleSpeed,
    volume,
    setVolume,
    muted,
    toggleMute,
    fullscreen,
    toggleFullscreen,
    seekTo,
    userSeek,
    scrubTo,
    pause,
    togglePlay,
    skip,
    seekWhenAttached,
    getResumeAt,
  }
}
