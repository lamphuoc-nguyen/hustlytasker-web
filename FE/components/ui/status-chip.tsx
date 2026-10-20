import { cn } from "@/lib/utils"
import { isKnownTaskStatus, TASK_STATUS_LABELS } from "@/lib/constants/task"
import { COLUMN_ACCENTS, COLUMN_BADGE_STYLES, taskColumnOf, type TaskColumn } from "@/lib/task-status"

/**
 * Legacy spellings the API can still return (read, never written — lib/task-transition-rules.ts). They take the label
 * and the stage of the spelling the app writes today.
 */
const LEGACY_SPELLINGS: Record<string, string> = {
  "Đã nhận task": "Nhận task",
  "Đã hủy": "Đã huỷ",
}

const CANCELLED = "Đã huỷ"

/** Unknown statuses and Cancelled have no stage: the raw (or exact) text on the muted fill, no dot. */
export const STATUS_CHIP_MUTED = "border-border bg-muted text-muted-foreground"

export interface StatusChipStyle {
  /** The exact status label (`TASK_STATUS_LABELS`), or the raw string for a status this UI doesn't know. */
  label: string
  /** The list/board stage the status rolls up into — its hue. Null for Cancelled and unknown statuses. */
  column: TaskColumn | null
  /** Border + tint + text classes: the stage's `COLUMN_BADGE_STYLES`, or {@link STATUS_CHIP_MUTED}. */
  tone: string
  /** The stage's dot colour (`COLUMN_ACCENTS`), or null when the status has no stage. */
  dot: string | null
  cancelled: boolean
  known: boolean
}

/**
 * One status, one look: the same stage hue as the list group, the board column and the task's stage menu, with the
 * exact status as text (never the hue alone). Exported so a trigger that can't be a StatusChip (an editable select)
 * can wear the same classes and text.
 */
export function statusChipStyle(status: string): StatusChipStyle {
  const current = LEGACY_SPELLINGS[status] ?? status
  const known = isKnownTaskStatus(current)
  const label = known ? TASK_STATUS_LABELS[current] : status
  const cancelled = current === CANCELLED
  const column = cancelled ? null : taskColumnOf(current)
  return {
    label,
    column,
    tone: column ? COLUMN_BADGE_STYLES[column] : STATUS_CHIP_MUTED,
    dot: column ? COLUMN_ACCENTS[column].dot : null,
    cancelled,
    known,
  }
}

/** The chip's visible text: "<exact status> · <turn>", or the status alone. */
export function statusChipText(status: string, turn?: string | null): string {
  const { label } = statusChipStyle(status)
  return turn ? `${label} · ${turn}` : label
}

// --spacing is 0.22rem: h-6 = 21 px around a 16 px line, h-7 = 24.6 px around a 20 px one (the stage pill's height).
const SIZES = {
  sm: { chip: "h-6 gap-1.5 px-2 text-xs", dot: "size-1.5" },
  md: { chip: "h-7 gap-1.5 px-2.5 text-sm", dot: "size-2" },
} as const

export interface StatusChipProps {
  /** `Task.status` as the API sends it (free text; legacy spellings included). */
  status: string
  /**
   * Who acts next, as words — "with you", "with Linh", "with the client", "in review" (lib/task-turn.ts `turnLabel`).
   * Shown after the status. Omit it (or pass null) while it isn't known: the chip then shows the status alone.
   */
  turn?: string | null
  /** `sm` (12 px) for rows and cards, `md` (14 px) for a task header. Both stay at or above the 12 px floor. */
  size?: "sm" | "md"
  className?: string
}

/**
 * E2 · The task's status as a bordered pill: stage dot, exact status, and who acts next ("Client requested changes ·
 * with you"). Presentation only — it decides nothing about who may act; the turn arrives as text.
 *
 * Overdue keeps its stage hue (blue, In Progress); a red `TaskOverdueBadge` next to it stays the overdue cue.
 */
export function StatusChip({ status, turn, size = "sm", className }: StatusChipProps) {
  const style = statusChipStyle(status)
  const sizes = SIZES[size]
  return (
    <span
      data-slot="status-chip"
      data-stage={style.column ?? "none"}
      className={cn(
        // No shrink-0: in a tight row the text ellipsizes instead of overflowing; pass `shrink-0` to keep it whole.
        "inline-flex max-w-full min-w-0 items-center rounded-full border font-medium whitespace-nowrap",
        sizes.chip,
        style.tone,
        className
      )}
    >
      {style.dot && <span aria-hidden="true" className={cn("shrink-0 rounded-full", sizes.dot, style.dot)} />}
      <span className="min-w-0 truncate">
        <span className={cn(style.cancelled && "line-through")}>{style.label}</span>
        {turn ? ` · ${turn}` : null}
      </span>
    </span>
  )
}

export default StatusChip
