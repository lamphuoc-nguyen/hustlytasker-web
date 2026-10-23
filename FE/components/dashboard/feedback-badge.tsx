import { MessageSquareWarning } from "lucide-react"

/**
 * The counter's colours. Light text is amber-800: amber-700 on this 15 % tint read 4.0–4.5:1 (E7). Pinned by
 * lib/constants/task.contrast.test.ts.
 */
export const FEEDBACK_BADGE_TONE = "bg-amber-500/15 text-amber-800 dark:text-amber-300"

/**
 * Open review notes — unresolved top-level comments. Renders nothing at zero. A screen reader hears what the number
 * counts ("3 open feedback notes"): a span's `title` alone isn't announced.
 */
export default function FeedbackBadge({ count }: { count: number }) {
  if (count <= 0) return null
  const noun = `open feedback note${count === 1 ? "" : "s"}`
  return (
    <span
      title={`${count} ${noun}`}
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium tabular-nums ${FEEDBACK_BADGE_TONE}`}
    >
      <MessageSquareWarning className="size-3" aria-hidden="true" />
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {noun}</span>
    </span>
  )
}
