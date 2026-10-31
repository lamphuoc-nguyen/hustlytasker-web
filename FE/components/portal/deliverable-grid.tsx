"use client"

import type { PortalTask } from "@/lib/api"
import { PORTAL_DELIVERABLE_BADGES, PORTAL_STATUS_STYLES } from "@/lib/constants/portal"
import { formatFileSize, formatPortalDate } from "@/lib/portal-format"
import { cn } from "@/lib/utils"
import TaskPoster from "@/components/dashboard/project/task-poster"

/**
 * The client's deliverables as picture cards: poster (and length), title, a badge for what it means for them, and
 * "V2 · 4.2 MB · Sep 18". A card opens its review page. Pure — the live portal and the admin's sample preview
 * both render it, from real and sample tasks respectively.
 */
export default function DeliverableGrid({
  tasks,
  onOpen,
  canOpen,
  emptyText,
  periodNameOf,
}: {
  tasks: PortalTask[]
  /** Opens the task's review. The live portal follows `productLink`; the preview shows a sample instead. */
  onOpen: (task: PortalTask) => void
  /** False for a card with nothing to open. Omitted, every delivered card opens. */
  canOpen?: (task: PortalTask) => boolean
  emptyText: string
  /** Round C — the task's payroll period name (the snapshot's `periods`); a card without one shows none. */
  periodNameOf?: (task: PortalTask) => string | null
}) {
  if (tasks.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyText}</p>
  }
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
      {tasks.map((task) => {
        const d = task.deliverable
        const meta = [
          d ? `V${d.versionNumber}` : null,
          d ? formatFileSize(d.sizeBytes) : null,
          formatPortalDate(d?.uploadedAt ?? task.clientReviewedAt ?? null),
        ]
          .filter(Boolean)
          .join(" · ")
        const openable = task.status !== "IN_PROGRESS" && (canOpen?.(task) ?? true)
        const periodName = periodNameOf?.(task) ?? null
        return (
          <li key={task.id}>
            <button
              type="button"
              disabled={!openable}
              title={openable ? undefined : "This delivery isn't available to open"}
              onClick={() => onOpen(task)}
              className="flex w-full flex-col gap-3 rounded-xl border border-border bg-card p-2.5 text-left transition-colors enabled:hover:border-ring disabled:cursor-default"
            >
              <TaskPoster
                type={d?.mediaKind === "VIDEO" || !d ? "Video" : "Document"}
                summary={d ?? undefined}
                showDuration
                className="aspect-video w-full rounded-lg"
                iconClassName="size-5"
              />
              <div className="flex flex-col gap-2 px-1 pb-1">
                <p className="line-clamp-2 text-sm font-semibold text-foreground">{task.title}</p>
                {periodName && <p className="-mt-1 truncate text-xs text-muted-foreground">Period: {periodName}</p>}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-xs font-semibold",
                      PORTAL_STATUS_STYLES[task.status]
                    )}
                  >
                    {PORTAL_DELIVERABLE_BADGES[task.status]}
                  </span>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">{meta}</span>
                </div>
              </div>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
