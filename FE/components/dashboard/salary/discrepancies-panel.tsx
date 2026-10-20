"use client"

import { useEffect, useId, useState } from "react"
import Link from "next/link"
import { ChevronDown, GitCompareArrows, Plus, RotateCcw, UserRoundCheck } from "lucide-react"

import { getPayrollDiscrepancies } from "@/lib/api"
import type { PayrollDiscrepanciesResponse, PayrollDiscrepancy } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"
import { formatMoney } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/reui/badge"
import { breakdownPath, discrepancyKindLabels } from "@/components/dashboard/salary/salary-format"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"

/** "+100.000 đ" / "-100.000 đ" / "0 đ". */
export function signedMoney(amount: number): string {
  return `${amount > 0 ? "+" : ""}${formatMoney(amount, "VND")}`
}

function statusLabel(status: string | null): string | null {
  if (!status) return null
  return isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : null
}

/**
 * The editor who holds the task now, when that is someone other than the snapshot's editor and the task is Completed again:
 * the sourced adjustment takes the pay back from the snapshot's editor, and this person is paid with a free adjustment.
 */
export function liveEditorToPay(item: PayrollDiscrepancy): { userId: string; name: string; amount: number } | null {
  if (!item.kinds.includes("ASSIGNEE_CHANGED") || !item.liveCompleted || !item.liveAssigneeId) return null
  if (item.liveAssigneeId === item.assigneeId) return null
  return { userId: item.liveAssigneeId, name: item.liveAssigneeName ?? "the new editor", amount: item.liveValue ?? 0 }
}

function DiscrepancyItem({
  item,
  canWrite,
  onAdjust,
  onPayLiveEditor,
}: {
  item: PayrollDiscrepancy
  canWrite: boolean
  onAdjust: (item: PayrollDiscrepancy) => void
  onPayLiveEditor?: (item: PayrollDiscrepancy) => void
}) {
  const kinds = discrepancyKindLabels(item.kinds)
  const title = item.title || "Untitled task"
  const liveStatus = statusLabel(item.liveStatus)
  const path = breakdownPath(item)
  const undone = item.kinds.includes("CHANGE_UNDONE")
  const liveEditor = liveEditorToPay(item)
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {item.taskExists ? (
            <Link
              href={`/dashboard/tasks/${encodeURIComponent(item.taskId)}/review`}
              className="min-w-0 truncate font-medium text-foreground hover:text-primary-ink hover:underline"
            >
              {title}
            </Link>
          ) : (
            <span className="min-w-0 truncate font-medium text-foreground">{title}</span>
          )}
          {kinds.map((kind) => (
            <Badge key={kind} variant="warning-light" size="sm" radius="full">
              {kind}
            </Badge>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {item.assigneeName ?? "Unknown editor"} · {path}
        </p>
        <p className="text-xs text-foreground tabular-nums">
          Snapshot {formatMoney(item.itemValueVnd, "VND")}
          {item.taskExists && item.liveValue != null ? ` · now ${formatMoney(item.liveValue, "VND")}` : ""}
          {item.taskExists && liveStatus ? ` · ${liveStatus}` : ""}
          {item.taskExists && item.kinds.includes("ASSIGNEE_CHANGED") && item.liveAssigneeName
            ? ` · now ${item.liveAssigneeName}`
            : ""}
        </p>
        {undone && item.adjustment && (
          <p className="text-xs text-amber-800 dark:text-amber-300">
            The task matches the snapshot again: remove the adjustment in{" "}
            {item.adjustment.periodName ?? "its period"} while that period is open.
          </p>
        )}
        {liveEditor && (
          <p className="text-xs text-muted-foreground">
            {liveEditor.name} completed it. The snapshot pays {item.assigneeName ?? "the first editor"}: take that pay back
            with an adjustment, and pay {liveEditor.name} with another one.
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
        <span className={cn("text-sm font-semibold tabular-nums", item.deltaVnd < 0 ? "text-destructive" : "text-foreground")}>
          {signedMoney(item.deltaVnd)}
        </span>
        {item.adjustment ? (
          <span
            className={cn(
              "text-xs",
              undone ? "text-amber-800 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-400"
            )}
          >
            Made up in {item.adjustment.periodName ?? "another period"}: {signedMoney(item.adjustment.valueVnd)}
          </span>
        ) : (
          canWrite && (
            <Button
              variant="outline"
              size="xs"
              className="gap-1"
              aria-label={`Add adjustment for ${title}`}
              onClick={() => onAdjust(item)}
            >
              <Plus aria-hidden="true" />
              Add adjustment
            </Button>
          )
        )}
        {canWrite && liveEditor && onPayLiveEditor && (
          <Button
            variant="outline"
            size="xs"
            className="gap-1"
            aria-label={`Pay ${liveEditor.name} for ${title}`}
            onClick={() => onPayLiveEditor(item)}
          >
            <UserRoundCheck aria-hidden="true" />
            Pay {liveEditor.name}
          </Button>
        )}
      </div>
    </li>
  )
}

/**
 * "Changes after lock": tasks of this period's snapshot that changed since the Lock (value, status, editor, period or
 * deleted). The snapshot is what gets paid — nothing is paid or taken back on its own; an admin makes up for a change
 * with an adjustment in an open period, once per change.
 */
export default function DiscrepanciesPanel({
  workspaceId,
  periodId,
  count,
  reloadKey,
  canWrite,
  onAdjust,
  onPayLiveEditor,
}: {
  workspaceId: string
  periodId: string
  /** The detail's `discrepancyCount` — the panel reads the list only when there is something to show. */
  count: number
  /** Changes whenever the period was read again, so the list follows. */
  reloadKey: string | number
  canWrite: boolean
  onAdjust: (item: PayrollDiscrepancy, response: PayrollDiscrepanciesResponse) => void
  /**
   * The task changed editor after the lock and the new editor completed it: pay that editor with a free adjustment (the
   * change's own, sourced adjustment is the snapshot editor's — one per change).
   */
  onPayLiveEditor?: (item: PayrollDiscrepancy, response: PayrollDiscrepanciesResponse) => void
}) {
  const [result, setResult] = useState<{
    key: string
    data: PayrollDiscrepanciesResponse | null
    error: string | null
  } | null>(null)
  const [retry, setRetry] = useState(0)
  const [open, setOpen] = useState(true)
  const listId = useId()
  const requestKey = count > 0 ? `${workspaceId}:${periodId}:${reloadKey}:${retry}` : null

  useEffect(() => {
    if (!requestKey) return
    let cancelled = false
    getPayrollDiscrepancies(workspaceId, periodId)
      .then(({ data }) => {
        if (!cancelled) setResult({ key: requestKey, data, error: null })
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setResult({ key: requestKey, data: null, error: apiErrorMessage(err, "Couldn't load the changes after lock.") })
        }
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, workspaceId, periodId])

  if (count <= 0) return null

  const current = result && result.key === requestKey ? result : null
  // While a reload runs, the previous list of this period stays on screen.
  const shown = current ?? (result && result.key.startsWith(`${workspaceId}:${periodId}:`) ? result : null)

  return (
    <section
      aria-labelledby={`${listId}-title`}
      className="overflow-hidden rounded-xl border border-amber-500/30 bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <GitCompareArrows className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 id={`${listId}-title`} className="flex items-center gap-2 text-sm font-semibold text-foreground">
              Changes after lock
              <Badge variant="warning-light" size="sm" radius="full">
                {count}
              </Badge>
            </h2>
            <HelpTip
              topic="Changes after lock"
              content="These tasks changed after the period was locked. The snapshot is what gets paid: add an adjustment in an open period to make up for a change."
            />
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Hide" : "Show"}
          <ChevronDown aria-hidden="true" className={cn("transition-transform", !open && "-rotate-90")} />
        </Button>
      </div>
      {open && (
        <div id={listId}>
          {shown === null ? (
            <div className="flex flex-col gap-2 px-4 py-3" aria-busy="true" aria-label="Loading the changes after lock">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : shown.error || !shown.data ? (
            <div className="flex flex-wrap items-center gap-2 px-4 py-3" role="alert">
              <p className="text-sm text-destructive">{shown.error ?? "Couldn't load the changes after lock."}</p>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setRetry((r) => r + 1)}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : shown.data.discrepancies.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">Nothing changed after the lock.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {shown.data.discrepancies.map((item) => (
                <DiscrepancyItem
                  key={item.itemId}
                  item={item}
                  canWrite={canWrite}
                  onAdjust={(d) => shown.data && onAdjust(d, shown.data)}
                  onPayLiveEditor={
                    onPayLiveEditor ? (d) => shown.data && onPayLiveEditor(d, shown.data) : undefined
                  }
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

