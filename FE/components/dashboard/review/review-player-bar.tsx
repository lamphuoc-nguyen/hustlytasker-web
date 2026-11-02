"use client"

/**
 * The strip under the review player, Timeliner-style: the timeline with each note's author pinned under the moment it
 * is about, then one row of controls — transport and time on the left, the review tools in the middle, speed,
 * shortcuts and full screen on the right. Leaf component: the player owns the <video>, this only reports intents.
 */
import { useEffect, useRef, useState } from "react"
import { Check, Gauge, Keyboard, Maximize, Minimize, Pause, Play, Repeat, Settings, SkipBack, Volume2, VolumeX, X, ZoomIn } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatClock } from "@/lib/format-timecode"
import {
  FALLBACK_FRAME_MS,
  dragHandle,
  dragRange,
  formatRangeLabel,
  formatSmpte,
  formatTenths,
  isPointRange,
  nudgeHandle,
  type RangeHandle,
  type TimeRange,
} from "@/lib/review-range"
import type { QualityLevels } from "@/lib/hooks/use-signed-hls"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export interface TimelineMarker {
  id: string
  atMs: number
  durationMs: number | null
  /** Hover text — who wrote it and what it says. */
  title: string
  authorName: string
  avatarUrl: string | null
  resolved: boolean
  /** Written on the client's review link. */
  client: boolean
}

export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const
/** How far the timeline can be stretched, for placing a note on the exact frame of a long cut. */
const TIMELINE_ZOOMS = [1, 2, 4, 8] as const

/** How far a press on the range must travel to drag it. Anything less is a click on the timeline, and seeks. */
const RANGE_DRAG_THRESHOLD_PX = 3
/** Zoomed in, a drag held this near an edge of the timeline scrolls it. */
const EDGE_SCROLL_ZONE_PX = 24
const EDGE_SCROLL_STEP_PX = 12
const EDGE_SCROLL_TICK_MS = 40

export interface ReviewShortcut {
  keys: string
  action: string
  /** Only for someone who can leave notes. */
  writing?: boolean
}

/** What each key does on the review screen — the same list the shortcuts popover shows. */
export const REVIEW_SHORTCUTS: ReviewShortcut[] = [
  { keys: "Space / K", action: "Play or pause" },
  { keys: "L", action: "Play, press again for 2x" },
  { keys: "J", action: "Back 5 seconds" },
  { keys: "← / →", action: "Back / forward 1 frame" },
  { keys: "Shift ← / →", action: "Back / forward 10 frames" },
  { keys: "C", action: "Comment at the playhead", writing: true },
  { keys: "Shift R", action: "Reply to the open note", writing: true },
  { keys: "D / P", action: "Draw on the frame", writing: true },
  { keys: "Ctrl Z", action: "Undo a stroke (Shift: redo)", writing: true },
  { keys: "S", action: "Mark a section", writing: true },
  { keys: "I / O", action: "Set a range's start / end", writing: true },
  { keys: "Shift I / O", action: "Go to a range's start / end" },
  { keys: "← / → on a handle", action: "Move a range end 1 frame (Shift: 1 second)", writing: true },
  { keys: "← / → on a range", action: "Move the whole range (Shift: 1 second)", writing: true },
  { keys: "M", action: "Mute" },
  { keys: "F", action: "Full screen" },
  { keys: "0", action: "Back to the start" },
  { keys: "Esc", action: "Step back" },
  { keys: "?", action: "Show these shortcuts" },
]

/** A range being dragged. In a ref, because pointer events arrive faster than renders. */
interface RangeGesture {
  target: Element
  pointerId: number
  /** The handle in hand (it changes when the two cross). Null: the whole range. */
  handle: RangeHandle | null
  /** What calling it off goes back to. */
  origin: TimeRange
  originPlayheadMs: number
  range: TimeRange
  startX: number
  startFraction: number
  lastX: number
  moved: boolean
}

const ICON_BUTTON =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"

export default function ReviewPlayerBar({
  duration,
  currentTime,
  playing,
  muted,
  volume,
  speed,
  fullscreen,
  markers,
  section,
  activeMarkerId,
  range,
  playWindow,
  frameDurationMs = FALLBACK_FRAME_MS,
  fps,
  onRangeChange,
  onToggleLoop,
  onCloseWindow,
  tools,
  extra,
  shortcuts = REVIEW_SHORTCUTS,
  shortcutsOpen,
  onShortcutsOpenChange,
  quality,
  onSeek,
  onScrub,
  onTogglePlay,
  onRestart,
  onToggleMute,
  onVolume,
  onSpeed,
  onToggleFullscreen,
  onMarker,
  playLabel = "Play",
  pauseLabel = "Pause",
  seekLabel = "Seek",
}: {
  duration: number
  currentTime: number
  playing: boolean
  muted: boolean
  volume: number
  speed: number
  fullscreen: boolean
  markers: TimelineMarker[]
  /** A range being marked for the next note: its end follows the playhead until it's set. */
  section: { startMs: number; endMs: number | null } | null
  activeMarkerId?: string | null
  /**
   * Video-review R6 (V12): the next note's range as two draggable handles, with the stretch between them draggable as a
   * whole. Equal handles are a point. Absent = no handles (no note being written).
   */
  range?: TimeRange | null
  /** The stretch playback is held to, while a range note is open. */
  playWindow?: { startMs: number; endMs: number; loop: boolean } | null
  /** One frame of this version in ms (← / → on a handle); 1/30 s when the rate is unknown. */
  frameDurationMs?: number
  /** The version's frame rate, for the HH:MM:SS:FF tooltip — only when known. */
  fps?: { numerator: number; denominator: number } | null
  /**
   * The range changed, by a drag or a key. `previewMs` is the frame that change is about, for the page to show: this bar
   * never seeks for a range, it only says where to look.
   */
  onRangeChange?: (range: TimeRange, previewMs: number) => void
  onToggleLoop?: () => void
  onCloseWindow?: () => void
  /** Section · Comment · Draw — in the middle of the row. */
  tools?: React.ReactNode
  /** Anything else the player offers (Compare), before speed. */
  extra?: React.ReactNode
  /** The keys this screen answers to. */
  shortcuts?: ReviewShortcut[]
  /** The shortcuts list, for a screen that opens it from a key. */
  shortcutsOpen?: boolean
  onShortcutsOpenChange?: (open: boolean) => void
  /** The stream's renditions, read when the picker opens (none when the browser plays HLS itself). */
  quality?: { read: () => QualityLevels | null; select: (index: number) => void }
  onSeek: (seconds: number) => void
  /** The playhead being dragged along the track; `onSeek` gets where it's let go. Without this, every step is an `onSeek`. */
  onScrub?: (seconds: number) => void
  onTogglePlay: () => void
  onRestart: () => void
  onToggleMute: () => void
  onVolume: (volume: number) => void
  onSpeed: (speed: number) => void
  /** Without it, no full screen button. */
  onToggleFullscreen?: () => void
  onMarker: (marker: TimelineMarker) => void
  /** What the transport does here, for a player driving more than one video. */
  playLabel?: string
  pauseLabel?: string
  seekLabel?: string
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrubbing, setScrubbing] = useState(false)
  const scrubMovedRef = useRef(false)
  const gestureRef = useRef<RangeGesture | null>(null)
  // What of a range drag shows on screen: the handle in hand, and where the label sits.
  const [dragging, setDragging] = useState<{ handle: RangeHandle | null; labelX: number } | null>(null)
  const rangeDragging = dragging !== null
  const [zoom, setZoom] = useState<(typeof TIMELINE_ZOOMS)[number]>(1)

  // Zoomed in, the timeline follows the playhead: when it runs off the visible part, recentre on it. Not during a range
  // drag: the preview moves the playhead, and the track would slide out from under the pointer.
  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller || zoom === 1 || duration <= 0 || rangeDragging) return
    const x = (currentTime / duration) * scroller.scrollWidth
    if (x < scroller.scrollLeft + 16 || x > scroller.scrollLeft + scroller.clientWidth - 16) {
      scroller.scrollLeft = x - scroller.clientWidth / 2
    }
  }, [currentTime, duration, zoom, rangeDragging])
  const [levels, setLevels] = useState<QualityLevels | null>(null)
  const pickedHeight = levels && levels.selected >= 0 ? levels.levels.find((l) => l.index === levels.selected)?.height : null
  const qualityLabel = pickedHeight ? `${pickedHeight}p` : "Auto"
  const pct = (seconds: number) => (duration > 0 ? Math.min(Math.max((seconds / duration) * 100, 0), 100) : 0)

  function fractionAt(clientX: number): number | null {
    const track = trackRef.current
    if (!track || duration <= 0) return null
    const rect = track.getBoundingClientRect()
    if (rect.width <= 0) return null
    return Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1)
  }

  function seekFromPointer(clientX: number) {
    const fraction = fractionAt(clientX)
    if (fraction !== null) onSeek(fraction * duration)
  }

  const durationMs = Math.round(duration * 1000)
  const showHandles = !!range && !!onRangeChange && duration > 0
  // The handles can go mid-drag (the note was sent, the version changed), and then no pointer event ever says it ended.
  if (dragging && !showHandles) setDragging(null)
  useEffect(() => {
    if (!showHandles) gestureRef.current = null
  }, [showHandles])

  function labelXAt(clientX: number) {
    return clientX - (rootRef.current?.getBoundingClientRect().left ?? 0)
  }

  function moveRange(gesture: RangeGesture, clientX: number) {
    const fraction = fractionAt(clientX)
    if (fraction === null) return
    if (gesture.handle) {
      const next = dragHandle(gesture.range, gesture.handle, fraction * durationMs, durationMs)
      gesture.handle = next.handle
      gesture.range = next.range
      gesture.moved = true
      onRangeChange?.(next.range, next.handle === "start" ? next.range.startMs : next.range.endMs)
    } else {
      if (!gesture.moved && Math.abs(clientX - gesture.startX) < RANGE_DRAG_THRESHOLD_PX) return
      gesture.moved = true
      gesture.range = dragRange(gesture.origin, (fraction - gesture.startFraction) * durationMs, durationMs)
      onRangeChange?.(gesture.range, gesture.range.startMs)
    }
    setDragging({ handle: gesture.handle, labelX: labelXAt(clientX) })
  }

  /** Back to where the drag started, range and playhead both: Escape, or the browser taking the pointer away. */
  function cancelRangeDrag() {
    const gesture = gestureRef.current
    if (!gesture) return
    gestureRef.current = null
    setDragging(null)
    if (gesture.moved) onRangeChange?.(gesture.origin, gesture.originPlayheadMs)
    if (gesture.target.hasPointerCapture?.(gesture.pointerId)) gesture.target.releasePointerCapture(gesture.pointerId)
  }

  const rangeDrag = useRef({ moveRange, cancelRangeDrag })
  useEffect(() => {
    rangeDrag.current = { moveRange, cancelRangeDrag }
  })

  // Escape during a drag is the drag's: nothing behind it hears, so neither the note nor the task view closes.
  useEffect(() => {
    if (!rangeDragging) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      rangeDrag.current.cancelRangeDrag()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [rangeDragging])

  // Zoomed in, the far end of a range can be off screen: a drag held at the edge scrolls towards it.
  useEffect(() => {
    if (!rangeDragging || zoom === 1) return
    const timer = setInterval(() => {
      const gesture = gestureRef.current
      const scroller = scrollRef.current
      if (!gesture || !scroller) return
      const box = scroller.getBoundingClientRect()
      const step =
        gesture.lastX < box.left + EDGE_SCROLL_ZONE_PX
          ? -EDGE_SCROLL_STEP_PX
          : gesture.lastX > box.right - EDGE_SCROLL_ZONE_PX
            ? EDGE_SCROLL_STEP_PX
            : 0
      if (step === 0) return
      scroller.scrollLeft += step
      rangeDrag.current.moveRange(gesture, gesture.lastX)
    }, EDGE_SCROLL_TICK_MS)
    return () => clearInterval(timer)
  }, [rangeDragging, zoom])

  /** A range's own gesture: the track underneath never sees it, so grabbing a handle never moves the playhead by itself. */
  function rangeGestureProps(handle: RangeHandle | null) {
    return {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        e.stopPropagation()
        if (!range) return
        e.currentTarget.setPointerCapture?.(e.pointerId)
        gestureRef.current = {
          target: e.currentTarget,
          pointerId: e.pointerId,
          handle,
          origin: range,
          originPlayheadMs: Math.round(currentTime * 1000),
          range,
          startX: e.clientX,
          startFraction: fractionAt(e.clientX) ?? 0,
          lastX: e.clientX,
          moved: false,
        }
        setDragging({ handle, labelX: labelXAt(e.clientX) })
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const gesture = gestureRef.current
        if (!gesture || gesture.pointerId !== e.pointerId) return
        e.stopPropagation()
        gesture.lastX = e.clientX
        moveRange(gesture, e.clientX)
      },
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
        const gesture = gestureRef.current
        if (!gesture || gesture.pointerId !== e.pointerId) return
        e.stopPropagation()
        gestureRef.current = null
        setDragging(null)
        if (gesture.handle === null && !gesture.moved) seekFromPointer(e.clientX)
      },
      onPointerCancel: cancelRangeDrag,
      onLostPointerCapture: cancelRangeDrag,
    }
  }

  function rangeHandle(handle: RangeHandle) {
    if (!range) return null
    const atMs = handle === "start" ? range.startMs : range.endMs
    const smpte = formatSmpte(atMs, fps?.numerator, fps?.denominator)
    const label = handle === "start" ? "Range start" : "Range end"
    return (
      <span
        key={handle}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={durationMs}
        aria-valuenow={atMs}
        aria-valuetext={formatTenths(atMs)}
        title={`${label} ${formatTenths(atMs)}${smpte ? ` · ${smpte}` : ""}`}
        data-range-handle={handle}
        {...rangeGestureProps(handle)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
          e.preventDefault()
          e.stopPropagation()
          const step = e.shiftKey ? 1000 : frameDurationMs
          const next = nudgeHandle(range, handle, e.key === "ArrowLeft" ? -step : step, durationMs)
          onRangeChange?.(next.range, next.handle === "start" ? next.range.startMs : next.range.endMs)
          // Crossing over hands the keyboard to the other handle, which now sits where this one was going.
          if (next.handle !== handle) {
            const target = e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-range-handle="${next.handle}"]`)
            requestAnimationFrame(() => target?.focus())
          }
        }}
        className={cn(
          "absolute top-1/2 z-10 flex h-5 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-sm border-2 border-background bg-sky-500 shadow outline-none before:absolute before:-inset-2 before:content-[''] focus-visible:ring-2 focus-visible:ring-ring",
          dragging?.handle === handle && "scale-110"
        )}
        style={{ left: `${pct(atMs / 1000)}%` }}
      >
        <span aria-hidden className="h-2.5 w-px bg-white/90" />
      </span>
    )
  }

  /** The stretch between the handles: drag it to move the whole range, click it to seek like the rest of the track. */
  function rangeBody() {
    if (!range || isPointRange(range)) return null
    return (
      <span
        role="slider"
        tabIndex={0}
        aria-label="Range"
        aria-valuemin={0}
        aria-valuemax={durationMs}
        aria-valuenow={range.startMs}
        aria-valuetext={formatRangeLabel(range)}
        title={`${formatRangeLabel(range)} · drag to move it`}
        {...rangeGestureProps(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
          e.preventDefault()
          e.stopPropagation()
          const step = e.shiftKey ? 1000 : frameDurationMs
          const next = dragRange(range, e.key === "ArrowLeft" ? -step : step, durationMs)
          onRangeChange?.(next, next.startMs)
        }}
        className="absolute inset-y-0 cursor-grab touch-pan-y rounded-sm outline-none hover:bg-sky-400/15 focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        style={{
          left: `${pct(range.startMs / 1000)}%`,
          width: `${pct((range.endMs - range.startMs) / 1000)}%`,
        }}
      />
    )
  }

  return (
    <div
      ref={rootRef}
      data-range-gesture={rangeDragging ? "" : undefined}
      className="relative flex shrink-0 flex-col gap-1 px-4 pt-3 pb-2"
    >
      {dragging && range && (
        <span
          role="status"
          className="pointer-events-none absolute bottom-full z-20 mb-1 -translate-x-1/2 rounded-md bg-popover px-2 py-1 font-mono text-xs whitespace-nowrap text-popover-foreground tabular-nums shadow-md ring-1 ring-foreground/10"
          // Kept whole at the ends of the bar, where a label centred on the pointer would run off it.
          style={{ left: `clamp(96px, ${dragging.labelX}px, calc(100% - 96px))` }}
        >
          {formatRangeLabel(range)}
        </span>
      )}
      <div
        ref={scrollRef}
        className={cn("-mx-1 px-1", zoom > 1 && "overflow-x-auto overflow-y-hidden pb-1 [scrollbar-width:thin]")}
      >
      <div style={{ width: `${zoom * 100}%` }}>
      {/* Timeline — a tall hit area around a thin track, so it's easy to grab. */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={seekLabel}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        aria-valuetext={`${formatClock(currentTime)} of ${formatClock(duration)}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setScrubbing(true)
          scrubMovedRef.current = false
          seekFromPointer(e.clientX)
        }}
        onPointerMove={(e) => {
          if (!scrubbing) return
          const fraction = fractionAt(e.clientX)
          if (fraction === null) return
          scrubMovedRef.current = true
          ;(onScrub ?? onSeek)(fraction * duration)
        }}
        onPointerUp={(e) => {
          setScrubbing(false)
          if (scrubbing && scrubMovedRef.current) seekFromPointer(e.clientX)
        }}
        onPointerCancel={() => setScrubbing(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") onSeek(Math.max(currentTime - 5, 0))
          else if (e.key === "ArrowRight") onSeek(Math.min(currentTime + 5, duration))
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
        className="group/track relative flex h-4 cursor-pointer touch-pan-y items-center outline-none"
      >
        <div className="relative h-1 w-full rounded-full bg-foreground/15 transition-[height] group-hover/track:h-1.5">
          {markers.map((marker) =>
            marker.durationMs ? (
              <span
                key={`range-${marker.id}`}
                aria-hidden
                className={cn(
                  "absolute inset-y-0 rounded-full",
                  marker.client ? "bg-amber-400/50" : "bg-primary/35",
                  // R6: the note just opened shows its whole range.
                  activeMarkerId === marker.id && (marker.client ? "bg-amber-400/90" : "bg-primary/80")
                )}
                style={{ left: `${pct(marker.atMs / 1000)}%`, width: `${pct(marker.durationMs / 1000)}%` }}
              />
            ) : null
          )}
          {showHandles ? (
            <span
              aria-hidden
              className="absolute inset-y-0 rounded-full bg-sky-400/70"
              style={{
                left: `${pct(range!.startMs / 1000)}%`,
                width: `${Math.max(pct((range!.endMs - range!.startMs) / 1000), 0.5)}%`,
              }}
            />
          ) : (
            section &&
            duration > 0 && (
              <span
                aria-hidden
                className="absolute inset-y-0 rounded-full bg-sky-400/70"
                style={{
                  left: `${pct(section.startMs / 1000)}%`,
                  width: `${Math.max(pct(((section.endMs ?? currentTime * 1000) - section.startMs) / 1000), 0.5)}%`,
                }}
              />
            )
          )}
          <span aria-hidden className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${pct(currentTime)}%` }} />
        </div>
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary shadow"
          style={{ left: `${pct(currentTime)}%` }}
        />
        {showHandles && (
          <>
            {rangeBody()}
            {rangeHandle("start")}
            {rangeHandle("end")}
          </>
        )}
      </div>

      {/* Who said something, and when — under the moment it's about. */}
      <div className={cn("relative", markers.length > 0 ? "h-8" : "h-1")}>
        {duration > 0 &&
          markers.map((marker) => (
            <button
              key={marker.id}
              type="button"
              title={marker.title}
              aria-label={`Go to ${formatClock(marker.atMs / 1000)} — ${marker.title}`}
              onClick={() => onMarker(marker)}
              className={cn(
                "absolute top-0 flex -translate-x-1/2 flex-col items-center transition-opacity",
                marker.resolved && activeMarkerId !== marker.id && "opacity-45 hover:opacity-100"
              )}
              // Kept whole at the ends: a note at 0:00 sits against the edge, not half off it.
              style={{ left: `clamp(12px, ${pct(marker.atMs / 1000)}%, calc(100% - 12px))` }}
            >
              <span aria-hidden className={cn("h-1.5 w-px", marker.client ? "bg-amber-500" : "bg-primary")} />
              <span
                className={cn(
                  "flex size-6 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-semibold text-foreground ring-2 transition-transform hover:scale-110",
                  marker.client ? "ring-amber-500" : "ring-primary",
                  activeMarkerId === marker.id && "scale-110 ring-offset-1 ring-offset-background"
                )}
              >
                {marker.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a member's avatar URL from the API
                  <img src={marker.avatarUrl} alt="" className="size-full object-cover" />
                ) : (
                  getInitials(marker.authorName)
                )}
              </span>
            </button>
          ))}
      </div>

      </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* Transport */}
        <div className="flex min-w-max flex-1 items-center gap-0.5">
          <button type="button" className={ICON_BUTTON} aria-label="Back to the start" title="Back to the start (0)" onClick={onRestart}>
            <SkipBack className="size-4" />
          </button>
          <button
            type="button"
            className={cn(ICON_BUTTON, "text-foreground")}
            aria-label={playing ? pauseLabel : playLabel}
            title={playing ? "Pause (Space)" : "Play (Space)"}
            onClick={onTogglePlay}
          >
            {playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="size-4" fill="currentColor" />}
          </button>
          <div className="group/volume flex items-center">
            <button type="button" className={ICON_BUTTON} aria-label={muted ? "Unmute" : "Mute"} title="Mute (M)" onClick={onToggleMute}>
              {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => onVolume(Number(e.target.value))}
              aria-label="Volume"
              className="h-1 w-0 cursor-pointer appearance-none rounded-full bg-foreground/15 accent-primary opacity-0 transition-all group-focus-within/volume:w-16 group-focus-within/volume:opacity-100 group-hover/volume:w-16 group-hover/volume:opacity-100 [&::-webkit-slider-thumb]:size-2.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary"
            />
          </div>
          <span className="ml-1.5 shrink-0 font-mono text-xs text-foreground tabular-nums">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>
        </div>

        {playWindow && (
          <div
            aria-live="polite"
            className="flex h-7 shrink-0 items-center gap-0.5 rounded-full bg-sky-500/15 pr-0.5 pl-2.5 text-xs font-medium text-foreground"
          >
            <span className="font-mono tabular-nums">
              Playing {formatClock(playWindow.startMs / 1000)}–{formatClock(playWindow.endMs / 1000)}
            </span>
            <button
              type="button"
              aria-pressed={playWindow.loop}
              title="Loop this range"
              onClick={onToggleLoop}
              className={cn(
                "ml-1 inline-flex h-6 items-center gap-1 rounded-full px-2 transition-colors",
                playWindow.loop ? "bg-primary/15 text-primary-ink" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Repeat className="size-3.5" />
              Loop
            </button>
            <button
              type="button"
              aria-label="Stop playing only this range"
              title="Stop playing only this range (Esc)"
              onClick={onCloseWindow}
              className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* Review tools */}
        {tools && <div className="flex max-w-full flex-wrap items-center gap-0.5">{tools}</div>}

        {/* Viewing */}
        <div className="flex min-w-max flex-1 items-center justify-end gap-0.5">
          {extra}
          <Popover open={shortcutsOpen} onOpenChange={onShortcutsOpenChange}>
            <PopoverTrigger render={<button type="button" className={ICON_BUTTON} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" />}>
              <Keyboard className="size-4" />
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="max-h-[70dvh] w-80 gap-1.5 overflow-y-auto">
              <p className="text-xs font-semibold text-muted-foreground">Keyboard shortcuts</p>
              <ul className="flex flex-col gap-1">
                {shortcuts.map((shortcut) => (
                  <li key={shortcut.keys} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-muted-foreground">{shortcut.action}</span>
                    <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                      {shortcut.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  className={cn(ICON_BUTTON, zoom > 1 && "text-primary-ink")}
                  aria-label={`Zoom timeline (${zoom}x)`}
                  title="Zoom timeline"
                />
              }
            >
              <ZoomIn className="size-4" />
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="w-40 gap-0.5 p-1">
              <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">Zoom timeline</p>
              {TIMELINE_ZOOMS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={zoom === option}
                  onClick={() => setZoom(option)}
                  className={cn(
                    "flex items-center justify-between rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-muted",
                    zoom === option && "bg-muted font-medium"
                  )}
                >
                  {option === 1 ? "Fit" : `${option}x`}
                  {zoom === option && <Check className="size-3.5 text-primary-ink" />}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          {quality && (
            <Popover onOpenChange={(open) => open && setLevels(quality.read())}>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    className={cn(ICON_BUTTON, "w-auto gap-1 px-2 text-xs font-semibold text-foreground")}
                    aria-label={`Quality: ${qualityLabel}`}
                    title="Quality"
                  />
                }
              >
                <Settings className="size-4" />
                <span className="max-md:hidden">{qualityLabel}</span>
              </PopoverTrigger>
              <PopoverContent side="top" align="end" className="w-44 gap-0.5 p-1">
                <p className="px-2 py-1 text-xs font-semibold text-muted-foreground">Quality</p>
                {!levels ? (
                  <p className="px-2 py-1.5 text-xs text-muted-foreground">Chosen automatically by this browser.</p>
                ) : (
                  [{ index: -1, height: 0 }, ...levels.levels].map((level) => {
                    const selected = level.index === levels.selected
                    return (
                      <button
                        key={level.index}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          quality.select(level.index)
                          setLevels({ ...levels, selected: level.index })
                        }}
                        className={cn(
                          "flex items-center justify-between rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-muted",
                          selected && "bg-muted font-medium"
                        )}
                      >
                        {level.index === -1
                          ? `Auto${levels.playingHeight && levels.selected === -1 ? ` · ${levels.playingHeight}p` : ""}`
                          : `${level.height}p`}
                        {selected && <Check className="size-3.5 text-primary-ink" />}
                      </button>
                    )
                  })
                )}
              </PopoverContent>
            </Popover>
          )}
          <Popover>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  className={cn(ICON_BUTTON, "w-auto px-2 text-xs font-semibold text-foreground")}
                  aria-label={`Playback speed ${speed}x`}
                  title="Playback speed"
                />
              }
            >
              {speed}x
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="w-40 gap-0.5 p-1">
              <p className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-muted-foreground">
                <Gauge className="size-3.5" />
                Playback speed
              </p>
              {PLAYBACK_SPEEDS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={speed === option}
                  onClick={() => onSpeed(option)}
                  className={cn(
                    "rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-muted",
                    speed === option && "bg-muted font-medium"
                  )}
                >
                  {option === 1 ? "Normal" : `${option}x`}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          {onToggleFullscreen && (
            <button
              type="button"
              className={ICON_BUTTON}
              aria-label={fullscreen ? "Exit full screen" : "Full screen"}
              title="Full screen (F)"
              onClick={onToggleFullscreen}
            >
              {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** A review tool in the player row: an icon and a word, highlighted while it's on. */
export function PlayerTool({
  icon: Icon,
  label,
  active = false,
  disabled = false,
  title,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  active?: boolean
  disabled?: boolean
  title?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      title={title}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        active ? "bg-primary/15 text-primary-ink" : "text-foreground hover:bg-muted"
      )}
    >
      <Icon className="size-4" />
      <span className="max-lg:hidden">{label}</span>
    </button>
  )
}
