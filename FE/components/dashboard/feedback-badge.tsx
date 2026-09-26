import { MessageSquareWarning } from "lucide-react"

/** Open review notes — unresolved top-level comments. Renders nothing at zero. */
export default function FeedbackBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span
      title={`${count} open feedback note${count === 1 ? "" : "s"}`}
      className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-1.5 text-[11px] font-medium text-amber-700 tabular-nums dark:text-amber-300"
    >
      <MessageSquareWarning className="size-3" aria-hidden="true" />
      {count > 99 ? "99+" : count}
    </span>
  )
}
