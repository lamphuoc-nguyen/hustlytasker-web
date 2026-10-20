"use client"

import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import { Pause, Play, Upload, Volume2, VolumeX, X } from "lucide-react"

import { ApiError, getReviewPlaybackTicket } from "@/lib/api"
import type { ReviewAssetVersionItem } from "@/lib/api"
import { useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"
import { cn } from "@/lib/utils"
import { formatPrecise } from "@/lib/format-timecode"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import VersionSelect, { versionLabel } from "@/components/dashboard/review/version-select"
import { aspectOf, fitCompare, fitOne, type Box } from "@/components/dashboard/review/compare-layout"

type Side = "left" | "right"
type Mode = "split" | "overlay"

/** How far the follower may drift before it is pulled back (seconds). Measured sync, not a frame-exact promise. */
const MAX_DRIFT_S = 0.1
const SPEEDS = [0.5, 1, 1.5, 2]
/** Space between the two panes, in px. */
const PANE_GAP = 8

function usePlayer(ref: RefObject<HTMLVideoElement | null>, versionId: string | null) {
  const loadTicket = useCallback(async () => {
    if (!versionId) throw new Error("Pick a version.")
    try {
      return (await getReviewPlaybackTicket(versionId)).data
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : "Failed to load the video.")
    }
  }, [versionId])
  return useSignedHlsPlayback(ref, versionId, loadTicket)
}

/** The stage's size, re-measured whenever it changes (the side panel collapsing or being dragged, the window). */
function useBoxSize(ref: RefObject<HTMLElement | null>): Box {
  const [size, setSize] = useState<Box>({ width: 0, height: 0 })
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    // A ResizeObserver reports the starting size on its own right after observe().
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/**
 * VX-E09 — two rendered versions side by side (or one over the other with a wipe), on one timeline: play, pause, seek
 * and speed drive both; the follower is pulled back whenever it drifts more than {@link MAX_DRIFT_S} from the longer
 * cut. That is close, not frame-exact — the page says so. Sound comes from one side at a time.
 *
 * Video-review R6 (V13, spec §5.3): each pane is sized for its own video (`compare-layout.ts`) inside the measured
 * stage, so portrait, landscape and mixed pairs all use the room they have; resizing or collapsing the side panel only
 * re-fits — the versions, the playhead and the sound stay. The comments live in the review panel (one list, with a
 * Left / Right / Both switch), never in a second list here. Closing hands back the shared playhead.
 */
export default function VersionCompare({
  versions,
  leftId,
  rightId,
  onLeftChange,
  onRightChange,
  initialTimeSec = 0,
  seekRef,
  panelToggle,
  onClose,
}: {
  /**
   * The output's versions that can be compared: READY ones, and (VX-E13) one still uploading or processing — shown as a
   * placeholder until it's ready. The parent refetches the list when processing finishes, so the side switches by itself.
   */
  versions: ReviewAssetVersionItem[]
  leftId: string
  rightId: string
  onLeftChange: (versionId: string) => void
  onRightChange: (versionId: string) => void
  /** Where both start — the review player's playhead when Compare opened. */
  initialTimeSec?: number
  /** Filled with this compare's seek, so a comment clicked in the review panel moves the shared playhead. */
  seekRef?: RefObject<((seconds: number) => void) | null>
  /** The review panel's hide/show button, kept in reach while comparing. */
  panelToggle?: React.ReactNode
  /** Closing hands back the shared playhead, so the review player can resume there. */
  onClose: (timeSeconds: number) => void
}) {
  const [mode, setMode] = useState<Mode>("split")
  const [audio, setAudio] = useState<Side | null>("right")
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [time, setTime] = useState(initialTimeSec)
  const [durations, setDurations] = useState<{ left: number; right: number }>({ left: 0, right: 0 })
  const [wipe, setWipe] = useState(50)

  const newest = [...versions].sort((a, b) => b.versionNumber - a.versionNumber)[0]
  const byId = new Map(versions.map((v) => [v.id, v]))
  const left = byId.get(leftId)
  const right = byId.get(rightId)
  // VX-E13: a version still processing has nothing to play yet — its side waits, and so does the shared transport.
  const leftReady = left?.pipelineStatus === "READY"
  const rightReady = right?.pipelineStatus === "READY"
  const bothReady = leftReady && rightReady

  const leftRef = useRef<HTMLVideoElement>(null)
  const rightRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const timeRef = useRef(initialTimeSec)
  const leftError = usePlayer(leftRef, leftReady ? leftId : null)
  const rightError = usePlayer(rightRef, rightReady ? rightId : null)
  // Overlay needs two pictures; while one is processing the layout stays split (the choice is kept for later).
  const shownMode: Mode = bothReady ? mode : "split"
  const role = (v: ReviewAssetVersionItem | undefined, other: ReviewAssetVersionItem | undefined) =>
    !v ? "" : v.id === newest?.id ? "Latest" : other && v.versionNumber < other.versionNumber ? "Previous" : "Version"

  // The fit: each pane its own aspect ratio, in the stage as it is right now.
  const stage = useBoxSize(stageRef)
  const leftAspect = aspectOf(left?.width, left?.height)
  const rightAspect = aspectOf(right?.width, right?.height)
  const fit = fitCompare(stage.width, stage.height, leftAspect, rightAspect, PANE_GAP)
  const overlayBox = fitOne(stage.width, stage.height, leftAspect)

  /** The longer cut leads (its clock is the shared playhead); the shorter one stops at its own end — no loop. */
  const players = useCallback(() => {
    const l = leftRef.current
    const r = rightRef.current
    if (!l || !r) return null
    const rightLeads = (r.duration || 0) >= (l.duration || 0)
    return { lead: rightLeads ? r : l, follow: rightLeads ? l : r }
  }, [])

  // Sound from one side at a time; both follow the chosen speed.
  useEffect(() => {
    if (leftRef.current) leftRef.current.muted = audio !== "left"
    if (rightRef.current) rightRef.current.muted = audio !== "right"
  }, [audio, leftId, rightId, leftReady, rightReady, shownMode])
  useEffect(() => {
    // defaultPlaybackRate too: loading a new source resets playbackRate to it.
    for (const video of [leftRef.current, rightRef.current]) {
      if (!video) continue
      video.defaultPlaybackRate = speed
      video.playbackRate = speed
    }
  }, [speed, leftId, rightId, shownMode, leftReady, rightReady])

  // Each side starts where the shared playhead is (the review player's moment on entry, or the last seek) — clamped
  // to its own length. Re-runs when a side gets a new source.
  useEffect(() => {
    const cleanups: (() => void)[] = []
    for (const video of [leftRef.current, rightRef.current]) {
      if (!video) continue
      const place = () => {
        const at = Math.min(timeRef.current, video.duration || timeRef.current)
        if (Math.abs(video.currentTime - at) > MAX_DRIFT_S) video.currentTime = at
      }
      if (video.readyState >= 1) place()
      video.addEventListener("loadedmetadata", place)
      cleanups.push(() => video.removeEventListener("loadedmetadata", place))
    }
    return () => cleanups.forEach((cleanup) => cleanup())
  }, [leftId, rightId, leftReady, rightReady])

  // The lead plays; the follower is pulled back when it drifts; the clocks refresh either way.
  useEffect(() => {
    let frame = 0
    let shownAt = 0
    const tick = (now: number) => {
      const pair = players()
      if (pair) {
        const { lead, follow } = pair
        if (!lead.paused && follow.duration > lead.currentTime && Math.abs(follow.currentTime - lead.currentTime) > MAX_DRIFT_S) {
          follow.currentTime = lead.currentTime
        }
        if (lead.paused && !follow.paused) follow.pause()
        // HLS resets a paused element's clock while replacing its source. That is
        // not a seek: keep the shared moment for the next loadedmetadata handler.
        // User seeks update timeRef directly; only playback (including EOF) leads it.
        if (!lead.paused || lead.ended) timeRef.current = lead.currentTime
        // The clocks on screen refresh ten times a second — enough to read, without re-rendering every frame.
        if (now - shownAt > 100) {
          shownAt = now
          setTime(timeRef.current)
          setDurations({ left: leftRef.current?.duration || 0, right: rightRef.current?.duration || 0 })
          setPlaying(!lead.paused)
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [players])

  function togglePlay() {
    const pair = players()
    if (!pair || !bothReady) return
    const { lead, follow } = pair
    if (lead.paused) {
      if (lead.ended) lead.currentTime = 0
      if (follow.duration > lead.currentTime) {
        follow.currentTime = lead.currentTime
        void follow.play()
      }
      void lead.play()
    } else {
      lead.pause()
      follow.pause()
    }
  }

  const seek = useCallback(
    (seconds: number) => {
      timeRef.current = Math.max(seconds, 0)
      setTime(timeRef.current)
      for (const video of [leftRef.current, rightRef.current]) {
        if (video) video.currentTime = Math.min(timeRef.current, video.duration || timeRef.current)
      }
    },
    []
  )
  useEffect(() => {
    if (!seekRef) return
    seekRef.current = seek
    return () => {
      seekRef.current = null
    }
  }, [seek, seekRef])

  function close() {
    for (const video of [leftRef.current, rightRef.current]) video?.pause()
    onClose(timeRef.current)
  }

  const duration = Math.max(durations.left, durations.right)

  // The same two <video> elements serve both layouts (the streaming hook stays attached); only their boxes change.
  function pane(side: Side) {
    const v = side === "left" ? left : right
    const other = side === "left" ? right : left
    const error = side === "left" ? leftError : rightError
    const ready = side === "left" ? leftReady : rightReady
    const size = fit.panes[side === "left" ? 0 : 1]
    const audible = audio === side
    return (
      <div
        data-compare-pane={side}
        className={cn(
          "flex items-center justify-center overflow-hidden bg-black",
          shownMode === "split" ? "relative shrink-0 rounded-xl" : "absolute inset-0",
          audible && shownMode === "split" && "ring-2 ring-primary/70"
        )}
        style={
          shownMode === "split"
            ? { width: size.width, height: size.height }
            : side === "right"
              ? { clipPath: `inset(0 0 0 ${wipe}%)` }
              : undefined
        }
      >
        {!ready ? (
          // VX-E13: a placeholder that says what is happening — not an empty player that looks broken.
          <div className="flex flex-col items-center gap-2 px-4 text-center text-white/85">
            <Upload className="size-7" strokeWidth={1.5} />
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium">{v?.pipelineStatus === "PROCESSING" ? "Processing video…" : "Uploading…"}</p>
              {/* On the black pane the muted (?) would vanish — the inverse tone is the white family of the text around it. */}
              <HelpTip
                topic={v ? versionLabel(v) : "this version"}
                content="You can leave this page. We will update the status."
                tone="inverse"
              />
            </div>
          </div>
        ) : error ? (
          <p className="px-4 text-center text-sm text-white/80">{error}</p>
        ) : (
          <video ref={side === "left" ? leftRef : rightRef} className="size-full object-contain" playsInline onClick={togglePlay} />
        )}
        {/* "v2 · cut.mp4" — the version names never swap places; the speaker says which side you hear. */}
        <span
          className={cn(
            "absolute top-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[11px] text-white",
            shownMode === "overlay" && side === "right" ? "right-2" : "left-2"
          )}
        >
          <span className="shrink-0 font-semibold">{role(v, other)}</span>
          <span className="truncate">{v ? `v${v.versionNumber} · ${v.fileName}` : ""}</span>
          <button
            type="button"
            aria-label={audible ? `Mute ${v ? versionLabel(v) : side}` : `Hear ${v ? versionLabel(v) : side}`}
            aria-pressed={audible}
            title={audible ? "You hear this side — click to mute" : "Hear this side instead"}
            onClick={() => setAudio(audible ? null : side)}
            className="ml-0.5 shrink-0 rounded p-0.5 hover:bg-white/15"
          >
            {audible ? <Volume2 className="size-3.5 text-primary" /> : <VolumeX className="size-3.5 text-white/70" />}
          </button>
        </span>
      </div>
    )
  }

  const leftChoices = versions.filter((v) => v.id !== rightId)
  const rightChoices = versions.filter((v) => v.id !== leftId)
  const container: React.CSSProperties =
    shownMode === "split"
      ? { display: "flex", flexDirection: fit.arrangement === "side-by-side" ? "row" : "column", gap: PANE_GAP }
      : { position: "relative", width: overlayBox.width, height: overlayBox.height }

  return (
    <section aria-label="Compare versions" className="flex size-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{role(left, right)}</span>
          <VersionSelect versions={leftChoices} value={leftId} onChange={onLeftChange} className="h-8 w-36 text-sm" ariaLabel="Left version" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{role(right, left)}</span>
          <VersionSelect versions={rightChoices} value={rightId} onChange={onRightChange} className="h-8 w-36 text-sm" ariaLabel="Right version" />
        </div>
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Layout">
          {(
            [
              ["split", "Split"],
              ["overlay", "Overlay"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={mode === key ? "secondary" : "outline"}
              aria-pressed={mode === key}
              disabled={key === "overlay" && !bothReady}
              title={key === "overlay" && !bothReady ? "Overlay needs both versions ready" : undefined}
              onClick={() => setMode(key)}
            >
              {label}
            </Button>
          ))}
          {panelToggle}
          <Button size="sm" variant="ghost" className="gap-1" onClick={close}>
            <X className="size-3.5" />
            Close compare
          </Button>
        </div>
      </div>

      {/* The stage: measured, and both panes fitted into it (compare-layout.ts). */}
      <div ref={stageRef} data-testid="compare-stage" className="relative min-h-0 flex-1 overflow-hidden">
        <div className="absolute inset-0 flex items-center justify-center">
          <div style={container} data-arrangement={shownMode === "split" ? fit.arrangement : "overlay"}>
            {pane("left")}
            {pane("right")}
            {shownMode === "overlay" && (
              <div aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white/80" style={{ left: `${wipe}%` }} />
            )}
          </div>
        </div>
      </div>
      {shownMode === "overlay" && (
        // Overlay: the right version over the left, cut at the wipe line — moving it never moves the playhead.
        <input
          type="range"
          min={0}
          max={100}
          value={wipe}
          onChange={(e) => setWipe(Number(e.target.value))}
          aria-label="Wipe between the two versions"
          className="w-full shrink-0 accent-primary"
        />
      )}

      {/* One transport for both. */}
      <div className="flex h-14 shrink-0 items-center gap-3 rounded-xl border border-border bg-card px-3">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={playing ? "Pause both" : "Play both"}
          disabled={!bothReady}
          onClick={togglePlay}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </Button>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.01}
          value={Math.min(time, duration || time)}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={!bothReady}
          aria-label="Seek both"
          className="h-1 flex-1 accent-primary"
        />
        <span
          className="font-mono text-xs tabular-nums text-muted-foreground"
          title="Approximate sync — the two players stay within about a tenth of a second, not frame-exact."
        >
          {bothReady ? `${formatPrecise(time)} / ${formatPrecise(duration)}` : "Playback compares once both versions are ready"}
        </span>
        <select
          aria-label="Playback speed"
          disabled={!bothReady}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </div>
    </section>
  )
}
