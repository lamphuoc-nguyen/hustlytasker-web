"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** A moment to go to once a version's stream is attached. */
interface PendingSeek {
  versionId: string
  seconds: number
}

/**
 * The review player's <video> as React sees it: the clock, whether it plays, and how to move it. `sourceKey` is the
 * version meant to be on screen; `streamKey` comes back null until there is an element to attach it to, so the stream
 * hook can't fire at nothing and leave a black player. Going to a moment on a version that isn't attached yet waits for
 * its metadata; the latest request wins.
 */
export function useReviewTransport(sourceKey: string | null) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element
    setVideo(element)
  }, [])

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  const pendingSeekRef = useRef<PendingSeek | null>(null)
  const streamKey = video ? sourceKey : null
  const streamKeyRef = useRef(streamKey)
  useEffect(() => {
    streamKeyRef.current = streamKey
  })

  useEffect(() => {
    if (!video) return
    const onTimeUpdate = () => setCurrentTime(video.currentTime)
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
    const onPause = () => setPlaying(false)
    video.addEventListener("timeupdate", onTimeUpdate)
    video.addEventListener("loadedmetadata", onLoadedMetadata)
    video.addEventListener("play", onPlay)
    video.addEventListener("pause", onPause)
    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate)
      video.removeEventListener("loadedmetadata", onLoadedMetadata)
      video.removeEventListener("play", onPlay)
      video.removeEventListener("pause", onPause)
      setPlaying(false)
    }
  }, [video])

  const seekTo = useCallback((seconds: number) => {
    const element = videoRef.current
    if (!element) return
    element.currentTime = seconds
    setCurrentTime(seconds)
  }, [])

  const pause = useCallback(() => videoRef.current?.pause(), [])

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
    seekTo,
    pause,
    seekWhenAttached,
    getResumeAt,
  }
}
