"use client"

import { X } from "lucide-react"

import type { TaskListItemResponse } from "@/lib/api"
import { formatUsd } from "@/lib/format-money"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatDeadlineWith, hasDeadline } from "@/lib/deadline"

/** "Sep 22" — in the viewer's zone; an all-day deadline as its own date (lib/deadline.ts). */
const DUE_DATE_FORMAT: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }

/** A member's view of the marketplace: work posted for anyone to claim. */
export function MarketplacePool({
  loading,
  tasks,
  total,
  hasMore,
  onShowMore,
  claimingId,
  onPass,
  onClaim,
}: {
  loading: boolean
  tasks: TaskListItemResponse[]
  /** Everything open to claim, not just the cards on screen; null while unknown. */
  total: number | null
  hasMore: boolean
  onShowMore: () => void
  claimingId: string | null
  onPass: (taskId: string) => void
  onClaim: (task: TaskListItemResponse) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-foreground">Open for claim</h2>
        <span className="text-xs text-muted-foreground">{loading && tasks.length === 0 ? "Loading…" : `${total ?? tasks.length} open`}</span>
      </div>
      {!loading && tasks.length === 0 ? (
        <Card className="border-dashed p-6 text-center text-sm text-muted-foreground">
          Nothing left to claim right now — new tasks show up here as soon as they&apos;re posted.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((task) => {
            const claiming = claimingId === task.id
            return (
              <Card key={task.id} className="flex flex-col gap-2.5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="truncate rounded-full px-2.5 py-1">
                    {task.type}
                  </Badge>
                  {hasDeadline(task) && (
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      Due {formatDeadlineWith(task, "en-US", DUE_DATE_FORMAT)}
                    </span>
                  )}
                </div>
                <p className="text-sm leading-snug font-semibold text-foreground">{task.title}</p>
                <span className="font-heading text-lg font-bold text-foreground tabular-nums">
                  {task.jobPriceUSD != null && task.jobPriceUSD > 0 ? formatUsd(task.jobPriceUSD) : "—"}
                </span>
                <div className="mt-1 flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 gap-1.5"
                    disabled={claiming}
                    onClick={() => onPass(task.id)}
                  >
                    <X className="size-3.5" />
                    Pass
                  </Button>
                  <Button size="sm" className="flex-1 gap-1.5" disabled={claiming} onClick={() => onClaim(task)}>
                    {claiming ? "Claiming..." : "Claim"}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      {hasMore && (
        <Button variant="outline" size="sm" className="self-center" disabled={loading} onClick={onShowMore}>
          {loading ? "Loading…" : "Show more"}
        </Button>
      )}
    </div>
  )
}
