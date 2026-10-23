"use client"

import { Lock, User, Users, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Badge, badgeVariants } from "@/components/ui/badge"
import { formatClockMs } from "@/lib/format-timecode"
import { formatRangeLabel } from "@/lib/review-range"

/**
 * E5 · The cues a note carries — which version, who said it, which moment — at 12 px, as words.
 *
 * Colours (pinned by lib/task-status.contrast.test.ts):
 * - the version that is current and the timecode keep the review screens' `primary/15 + primary-ink`;
 * - source chips and older versions are neutral (border + icon + word): hue stays reserved for status.
 */
export const FEEDBACK_CUE_TONES = {
  accent: "border-transparent bg-primary/15 text-primary-ink",
  accentHover: "hover:bg-primary/25",
  neutral: "border-border bg-card text-foreground",
  neutralIcon: "text-muted-foreground",
} as const

/**
 * Every cue chip is the design system's outline Badge (12 px, pill, icon sizing). The one change: h-5.5 = 19.4 px
 * (--spacing is 0.22rem) instead of h-5, so the 16 px line fits inside the 1 px border.
 */
const CHIP_SIZE = "h-5.5"

export interface VersionChipProps {
  /** The version number: 2 renders "V2". */
  number: number
  /** This is the version the task shows now: "V2 · Current". */
  current?: boolean
  className?: string
}

/** "V2 · Current" — or "V2" for an older version. */
export function VersionChip({ number, current = false, className }: VersionChipProps) {
  return (
    <Badge
      variant="outline"
      data-slot="version-chip"
      data-current={current || undefined}
      className={cn(
        CHIP_SIZE,
        "font-semibold tabular-nums",
        current ? FEEDBACK_CUE_TONES.accent : FEEDBACK_CUE_TONES.neutral,
        className
      )}
    >
      {current ? `V${number} · Current` : `V${number}`}
    </Badge>
  )
}

export type FeedbackSource = "client" | "team" | "internal"

const SOURCES: Record<FeedbackSource, { word: string; Icon: LucideIcon }> = {
  client: { word: "Client", Icon: User },
  team: { word: "Team", Icon: Users },
  internal: { word: "Internal", Icon: Lock },
}

export interface SourceChipProps {
  /** Client: written by the client (review link or portal). Team: by staff. Internal: staff-only, hidden from the client. */
  source: FeedbackSource
  className?: string
}

/** Who a note is from, as an icon and a word: "Client", "Team" or "Internal". */
export function SourceChip({ source, className }: SourceChipProps) {
  const { word, Icon } = SOURCES[source]
  return (
    <Badge
      variant="outline"
      data-slot="source-chip"
      data-source={source}
      className={cn(CHIP_SIZE, FEEDBACK_CUE_TONES.neutral, className)}
    >
      <Icon aria-hidden="true" className={FEEDBACK_CUE_TONES.neutralIcon} />
      {word}
    </Badge>
  )
}

export interface TimecodeChipProps {
  /** Where the note starts, in ms (the API's `timecodeMs`). */
  startMs?: number | null
  /** Where a range note ends, in ms (`timecodeMs + durationMs`). Absent or not after the start: a point. */
  endMs?: number | null
  /** A document note's page, used when there is no timecode. */
  page?: number | null
  /** Makes the chip a button that jumps to the moment or the page. */
  onSelect?: () => void
  className?: string
}

/** The text of a timecode chip: "0:12", "0:06.1 – 0:11.5 (5.4 s)" or "Page 3". Null when there is nothing to show. */
export function timecodeChipText({ startMs, endMs, page }: Pick<TimecodeChipProps, "startMs" | "endMs" | "page">) {
  if (startMs != null && Number.isFinite(startMs)) {
    // The same formats the comment thread already uses (review-comment-bubble.tsx), so the two never disagree.
    return endMs != null && endMs > startMs ? formatRangeLabel({ startMs, endMs }) : formatClockMs(startMs)
  }
  if (page != null) return `Page ${page}`
  return null
}

/** Which moment (JetBrains Mono) or which page a note is about. A button when `onSelect` is given. */
export function TimecodeChip({ startMs, endMs, page, onSelect, className }: TimecodeChipProps) {
  const text = timecodeChipText({ startMs, endMs, page })
  if (text == null) return null
  const isTime = startMs != null && Number.isFinite(startMs)
  const classes = cn(
    badgeVariants({ variant: "outline" }),
    CHIP_SIZE,
    "font-semibold",
    FEEDBACK_CUE_TONES.accent,
    isTime && "font-mono tabular-nums",
    className
  )
  if (onSelect) {
    return (
      <button
        type="button"
        data-slot="timecode-chip"
        onClick={onSelect}
        aria-label={isTime ? `Go to ${text}` : `Go to ${text.toLowerCase()}`}
        className={cn(
          classes,
          FEEDBACK_CUE_TONES.accentHover,
          "cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          // A 26 px hit area around the 19 px chip (WCAG 2.5.8's 24 px), as HelpTip does.
          "relative after:absolute after:-inset-1 after:content-['']"
        )}
      >
        {text}
      </button>
    )
  }
  return (
    <span data-slot="timecode-chip" className={classes}>
      {text}
    </span>
  )
}
