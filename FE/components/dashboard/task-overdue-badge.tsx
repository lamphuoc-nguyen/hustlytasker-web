"use client"

import { AlarmClock } from "lucide-react"

import { REVIEW_PIPELINE_STATUSES } from "@/lib/constants/task"
import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/** The status the deadline check (C3) moves a late production task into. */
const OVERDUE_STATUS = "Quá hạn"

/**
 * Spec v2 §4 "review group": Revision and the six review statuses (A2–A7). Past their deadline these keep their status and
 * only carry the overdue flag (D2) — the status, pay and board column stay as they are.
 */
export function isReviewGroupStatus(status: string | null | undefined): boolean {
  if (!status) return false
  return status === "Revision" || (REVIEW_PIPELINE_STATUSES as readonly string[]).includes(status)
}

/** What the flag means for this status — the tooltip and the screen-reader text. */
export function overdueBadgeHint(status: string | null | undefined): string {
  if (status === OVERDUE_STATUS) return "Past the deadline. Not counted in pending pay until a manager moves it back into the flow."
  if (isReviewGroupStatus(status)) return "Past the deadline — the status is unchanged"
  return "Past the deadline"
}

/**
 * The overdue flag (spec §9.6 / §13) for a task row, card or the task view. Driven ONLY by the server's `overdue` boolean
 * (TaskResponse.overdue / TaskListItemResponse.overdue) — never by comparing the deadline here: the server knows the
 * workspace's switch C3 and the "all day = end of that day in its own zone" rule. Renders nothing when the task isn't
 * overdue.
 *
 * Safe inside a clickable card: it renders a `<span>`, not a button. Pass `focusable` where the hint should also be
 * reachable by keyboard (the task view); the hint is always in the accessible name either way.
 */
export default function TaskOverdueBadge({
  overdue,
  status,
  size = "default",
  focusable = false,
  className,
}: {
  overdue: boolean | null | undefined
  status?: string | null
  size?: "default" | "sm"
  focusable?: boolean
  className?: string
}) {
  if (!overdue) return null
  const hint = overdueBadgeHint(status)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={focusable ? 0 : undefined}
            data-slot="task-overdue-badge"
            className={cn(
              "inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-destructive/25 bg-destructive/10 font-medium whitespace-nowrap text-destructive outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              size === "sm" ? "h-4.5 px-1.5 text-xs" : "h-5 px-2 text-xs",
              className
            )}
          />
        }
      >
        <AlarmClock className={size === "sm" ? "size-2.5" : "size-3"} aria-hidden="true" />
        Overdue
        <span className="sr-only">: {hint}</span>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  )
}
