import { MessageSquare } from "lucide-react"

import { cn } from "@/lib/utils"

/** Unread-comment pill for a task row or card. Renders nothing at zero. */
export default function CommentUnreadBadge({ count, className }: { count: number | undefined; className?: string }) {
  if (!count) return null
  const label = `${count} unread comment${count === 1 ? "" : "s"}`
  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground tabular-nums",
        className
      )}
    >
      <MessageSquare className="size-3" aria-hidden="true" />
      {count > 99 ? "99+" : count}
    </span>
  )
}
