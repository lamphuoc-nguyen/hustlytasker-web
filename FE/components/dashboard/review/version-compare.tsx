"use client"

import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import { Pause, Play, Upload, Volume2, VolumeX, X } from "lucide-react"

import { ApiError, getReviewComments, getReviewPlaybackTicket } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewCommentResponse } from "@/lib/api"
import { useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"
import { cn } from "@/lib/utils"
import { formatPrecise, formatTimecode } from "@/lib/format-timecode"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import VersionSelect, { versionLabel } from "@/components/dashboard/review/version-select"

type Side = "left" | "right"
type Mode = "split" | "overlay"
type CommentScope = "left" | "right" | "both"

/** How far the follower may drift before it is pulled back (seconds). Measured sync, not a frame-exact promise. */
const MAX_DRIFT_S = 0.1
const SPEEDS = [0.5, 1, 1.5, 2]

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

/**
 * VX-E09 — two rendered versions side by side (or one over the other with a wipe), on one timeline: play, pause, seek
 * and speed drive both; the left player is pulled back whenever it drifts more than {@link MAX_DRIFT_S} from the right.
 * That is close, not frame-exact — the page says so. Sound comes from one side at a time. Below, the comments of
 * either version or both, each labelled with its version; filtering them changes nothing about approval.
 */
export default function VersionCompare({
  versions,
  initialLeftId,
  initialRightId,
  authorName,
  onClose,
}: {
  /**
   * The output's versions that can be compared: READY ones, and (VX-E13) one still uploading or processing — shown as a
   * placeholder until it's ready. The parent refetches the list when processing finishes, so the side switches by itself.
   */
  versions: ReviewAssetVersionItem[]
  initialLeftId: string
  initialRightId: string
  authorName: (comment: ReviewCommentResponse) => string
  onClose: () => void
}) {
  const [leftId, setLeftId] = useState(initialLeftId)
  const [rightId, setRightId] = useState(initialRightId)
  const [mode, setMode] = useState<Mode>("split")
  const [audio, setAudio] = useState<Side | null>("right")
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [time, setTime] = useState<{ left: number; right: number }>({ left: 0, right: 0 })
  const [durations, setDurations] = useState<{ left: number; right: number }>({ left: 0, right: 0 })
  const [wipe, setWipe] = useState(50)
  const [scope, setScope] = useState<CommentScope>("both")
  const [comments, setComments] = useState<{ key: string; list: ReviewCommentResponse[] } | null>(null)
  const [commentsError, setCommentsError] = useState<string | null>(null)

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
  const leftError = usePlayer(leftRef, leftReady ? leftId : null)
  const rightError = usePlayer(rightRef, rightReady ? rightId : null)
  // Overlay needs two pictures; while one is processing the layout stays split (the choice is kept for later).
  const shownMode: Mode = bothReady ? mode : "split"
  const role = (v: ReviewAssetVersionItem | undefined, other: ReviewAssetVersionItem | undefined) =>
    !v ? "" : v.id === newest?.id ? "Latest" : other && v.versionNumber < other.versionNumber ? "Previous" : "Version"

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

  // The right player leads. While playing, the left one is pulled back when it drifts; the clocks refresh either way.
  useEffect(() => {
    let frame = 0
    let shownAt = 0
    const tick = (now: number) => {
      const lead = rightRef.current
      const follow = leftRef.current
      if (lead && follow) {
        if (!lead.paused && follow.duration > lead.currentTime && Math.abs(follow.currentTime - lead.currentTime) > MAX_DRIFT_S) {
          follow.currentTime = lead.currentTime
        }
        if (lead.paused && !follow.paused) follow.pause()
        // The clocks on screen refresh ten times a second — enough to read, without re-rendering every frame.
        if (now - shownAt > 100) {
          shownAt = now
          setTime({ left: follow.currentTime, right: lead.currentTime })
          setDurations({ left: follow.duration || 0, right: lead.duration || 0 })
          setPlaying(!lead.paused)
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  function togglePlay() {
    const lead = rightRef.current
    const follow = leftRef.current
    if (!lead || !follow || !bothReady) return
    if (lead.paused) {
      follow.currentTime = lead.currentTime
      void lead.play()
      void follow.play()
    } else {
      lead.pause()
      follow.pause()
    }
  }

  function seek(seconds: number) {
    if (!bothReady) return
    if (rightRef.current) rightRef.current.currentTime = seconds
    if (leftRef.current) leftRef.current.currentTime = Math.min(seconds, leftRef.current.duration || seconds)
  }

  // Comments of both versions, fetched together, labelled by version.
  const commentsKey = `${leftId}|${rightId}|${leftReady}|${rightReady}`
  useEffect(() => {
    let cancelled = false
    // A version still processing has no comments to read yet.
    const read = (id: string, ready: boolean) =>
      ready ? getReviewComments(id).then((r) => r.data) : Promise.resolve([] as ReviewCommentResponse[])
    Promise.all([read(leftId, leftReady), read(rightId, rightReady)])
      .then(([a, b]) => {
        if (!cancelled) setComments({ key: commentsKey, list: [...a, ...b] })
      })
      .catch((err) => {
        if (!cancelled) setCommentsError(err instanceof ApiError ? err.message : "Couldn't load the comments.")
      })
    return () => {
      cancelled = true
    }
  }, [leftId, rightId, commentsKey, leftReady, rightReady])

  const allComments = comments?.key === commentsKey ? comments.list : []
  const shownComments = allComments
    .filter((c) => !c.parentId)
    .filter((c) => (scope === "both" ? true : c.versionId === (scope === "left" ? leftId : rightId)))
    .sort((a, b) => (a.timecodeMs ?? Number.MAX_SAFE_INTEGER) - (b.timecodeMs ?? Number.MAX_SAFE_INTEGER))

  const duration = durations.right || durations.left
  const leadTime = time.right

  function sideInfo(side: Side) {
    const v = side === "left" ? left : right
    return (
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">
          {v ? `${versionLabel(v)} · ` : ""}
          {formatPrecise(side === "left" ? time.left : time.right)} / {formatPrecise(side === "left" ? durations.left : durations.right)}
        </span>
        <Button
          variant={audio === side ? "secondary" : "outline"}
          size="xs"
          className="gap-1"
          aria-pressed={audio === side}
          onClick={() => setAudio(audio === side ? null : side)}
        >
          {audio === side ? <Volume2 className="size-3" /> : <VolumeX className="size-3" />}
          {audio === side ? "Audio on" : "Audio off"}
        </Button>
      </div>
    )
  }

  // The same two <video> elements serve both layouts (the streaming hook stays attached); only their boxes change.
  function pane(side: Side) {
    const v = side === "left" ? left : right
    const other = side === "left" ? right : left
    const error = side === "left" ? leftError : rightError
    const ready = side === "left" ? leftReady : rightReady
    return (
      <div
        className={
          shownMode === "split"
            ? "relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl bg-black"
            : "absolute inset-0 flex items-center justify-center"
        }
        style={shownMode === "overlay" && side === "right" ? { clipPath: `inset(0 0 0 ${wipe}%)` } : undefined}
      >
        {!ready ? (
          // VX-E13: a placeholder that says what is happening — not an empty player that looks broken.
          <div className="flex flex-col items-center gap-2 px-4 text-center text-white/85">
            <Upload className="size-7" strokeWidth={1.5} />
            <p className="text-sm font-medium">
              {v?.pipelineStatus === "PROCESSING" ? "Processing video…" : "Uploading…"}
            </p>
            <p className="text-xs text-white/60">You can leave this page. We will update the status.</p>
          </div>
        ) : error ? (
          <p className="px-4 text-center text-sm text-white/80">{error}</p>
        ) : (
          <video ref={side === "left" ? leftRef : rightRef} className="max-h-full max-w-full" playsInline onClick={togglePlay} />
        )}
        <span
          className={cn(
            "absolute top-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white",
            shownMode === "overlay" && side === "right" ? "right-2" : "left-2"
          )}
        >
          {role(v, other)} · {v ? versionLabel(v) : ""}
        </span>
      </div>
    )
  }

  const leftChoices = versions.filter((v) => v.id !== rightId)
  const rightChoices = versions.filter((v) => v.id !== leftId)

  return (
    <section aria-label="Compare versions" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{role(left, right)}</span>
          <VersionSelect versions={leftChoices} value={leftId} onChange={setLeftId} className="h-8 w-36 text-sm" ariaLabel="Left version" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{role(right, left)}</span>
          <VersionSelect versions={rightChoices} value={rightId} onChange={setRightId} className="h-8 w-36 text-sm" ariaLabel="Right version" />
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
          <Button size="sm" variant="ghost" className="gap-1" onClick={onClose}>
            <X className="size-3.5" />
            Close compare
          </Button>
        </div>
      </div>

      <div
        className={
          shownMode === "split" ? "grid gap-3 md:grid-cols-2" : "relative aspect-video overflow-hidden rounded-2xl bg-black"
        }
      >
        {pane("left")}
        {pane("right")}
        {shownMode === "overlay" && (
          <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/80" style={{ left: `${wipe}%` }} />
        )}
      </div>
      {shownMode === "overlay" && (
        // Overlay: the right version over the left, cut at the wipe line — drag it to reveal one or the other.
        <input
          type="range"
          min={0}
          max={100}
          value={wipe}
          onChange={(e) => setWipe(Number(e.target.value))}
          aria-label="Wipe between the two versions"
          className="w-full accent-primary"
        />
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {sideInfo("left")}
        {sideInfo("right")}
      </div>

      {/* One transport for both. */}
      <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2">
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
          value={leadTime}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={!bothReady}
          aria-label="Seek both"
          className="h-1 flex-1 accent-primary"
        />
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {bothReady ? `${formatPrecise(leadTime)} / ${formatPrecise(duration)}` : "Playback compares once both versions are ready"}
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

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">Compare comments</h2>
          <div className="flex gap-1" role="group" aria-label="Whose comments">
            {(
              [
                ["left", left ? versionLabel(left) : "Left"],
                ["right", right ? versionLabel(right) : "Right"],
                ["both", "Both"],
              ] as const
            ).map(([key, label]) => (
              <Button key={key} size="sm" variant={scope === key ? "secondary" : "outline"} aria-pressed={scope === key} onClick={() => setScope(key)}>
                {label}
              </Button>
            ))}
          </div>
        </div>
        {commentsError && <FormAlert variant="error">{commentsError}</FormAlert>}
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-xl border border-border bg-card p-2">
          {shownComments.length === 0 ? (
            <li className="p-2 text-xs text-muted-foreground">No team comments on {scope === "both" ? "these versions" : "this version"}.</li>
          ) : (
            shownComments.map((c) => {
              const v = byId.get(c.versionId)
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={c.timecodeMs === null}
                    onClick={() => c.timecodeMs !== null && seek(c.timecodeMs / 1000)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60",
                      c.resolvedAt && "opacity-70"
                    )}
                  >
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                      {v ? `V${v.versionNumber}` : "V?"}
                    </span>
                    {c.timecodeMs !== null && (
                      <span className="shrink-0 font-mono text-xs text-primary-ink tabular-nums">{formatTimecode(c.timecodeMs)}</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="text-xs text-muted-foreground">{authorName(c)} · </span>
                      {c.body ?? "Drawing / image"}
                    </span>
                    {c.resolvedAt && <span className="shrink-0 text-[11px] text-muted-foreground">Resolved</span>}
                  </button>
                </li>
              )
            })
          )}
        </ul>
        <p className="text-xs text-muted-foreground">
          Playback stays in sync within about a tenth of a second — close, not frame-exact. Choosing which comments to see
          doesn&apos;t change any approval.
        </p>
      </div>
    </section>
  )
}
