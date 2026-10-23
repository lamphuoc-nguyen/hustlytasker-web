"use client"

import { useEffect, useId, useState } from "react"
import { CheckCircle2, RotateCcw } from "lucide-react"

import { getMyPayItems } from "@/lib/api/my-pay"
import type { MyPayBucket, MyPayItem, MyPayItemsResponse } from "@/lib/api/my-pay"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"
import { formatMoney } from "@/lib/currency"
import { OVERDUE_PAY_NOTE } from "@/components/dashboard/pending-pay-format"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { Badge } from "@/components/reui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * The three groups, in the order of the period's figures (plan §8.2.3). "In progress" is the server's
 * `TaskStatusCatalog.PENDING_PAY` — Waiting to assign, Assigned, In progress, Revision and every review status — so its
 * tip doesn't name statuses (the same words as the "In progress" figure above it).
 */
const GROUPS: readonly { bucket: MyPayBucket; title: string; tip: string }[] = [
  {
    bucket: "IN_PROGRESS",
    title: "In progress",
    tip: "Your tasks of this period that aren't completed yet, except Overdue ones.",
  },
  { bucket: "NOT_COUNTED_OVERDUE", title: "Not counted (Overdue)", tip: OVERDUE_PAY_NOTE },
  {
    bucket: "APPROVED",
    title: "Approved",
    tip: "Completed work of this period, paid once the period is locked and your payment is recorded.",
  },
]

export interface MyPayGroup {
  bucket: MyPayBucket
  title: string
  tip: string
  items: MyPayItem[]
  taskCount: number
  adjustmentCount: number
  /** Dong: the sum of the group's own pay lines (adjustments included). */
  totalVnd: number
}

/** The caller's lines by group, in the figures' order, empty groups left out; each with its counts and its dong total. */
export function groupMyPayItems(items: readonly MyPayItem[]): MyPayGroup[] {
  return GROUPS.map(({ bucket, title, tip }) => {
    const inGroup = items.filter((item) => item.bucket === bucket)
    return {
      bucket,
      title,
      tip,
      items: inGroup,
      taskCount: inGroup.filter((item) => item.kind === "TASK").length,
      adjustmentCount: inGroup.filter((item) => item.kind === "ADJUSTMENT").length,
      totalVnd: inGroup.reduce((sum, item) => sum + item.valueVnd, 0),
    }
  }).filter((group) => group.items.length > 0)
}

/** "2 tasks · 1 adjustment". */
export function groupCountText(group: Pick<MyPayGroup, "taskCount" | "adjustmentCount">): string {
  const parts: string[] = []
  if (group.taskCount > 0) parts.push(`${group.taskCount} ${group.taskCount === 1 ? "task" : "tasks"}`)
  if (group.adjustmentCount > 0) {
    parts.push(`${group.adjustmentCount} ${group.adjustmentCount === 1 ? "adjustment" : "adjustments"}`)
  }
  return parts.join(" · ")
}

/** "Brand A › September campaign"; null when the line has neither. */
function placeText(item: MyPayItem): string | null {
  const parts = [item.brandName, item.projectName].filter((part): part is string => !!part && part.trim() !== "")
  return parts.length > 0 ? parts.join(" › ") : null
}

/** The status in English (`TASK_STATUS_LABELS`); a code this UI doesn't know shows nothing rather than raw text. */
function statusText(status: string | null): string | null {
  return status && isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : null
}

/** An adjustment carries its sign ("+150.000 đ", "-150.000 đ"); a task's own pay is plain. */
function amountText(item: MyPayItem): string {
  const money = formatMoney(item.valueVnd, "VND")
  return item.kind === "ADJUSTMENT" && item.valueVnd > 0 ? `+${money}` : money
}

function ItemRow({ item, onOpen }: { item: MyPayItem; onOpen: (taskId: string) => void }) {
  const adjustment = item.kind === "ADJUSTMENT"
  const namedTitle = item.title.trim()
  const title = namedTitle || (adjustment ? "Adjustment" : "Untitled task")
  // An untitled adjustment is already called "Adjustment": its second line doesn't repeat the word.
  const kindText = adjustment && namedTitle ? "Adjustment" : null
  const meta = [kindText, placeText(item), adjustment ? null : statusText(item.status)].filter(
    (part): part is string => !!part
  )
  const taskId = item.taskId
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        {taskId ? (
          <button
            type="button"
            onClick={() => onOpen(taskId)}
            className="block max-w-full truncate rounded-sm text-left text-sm font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {title}
          </button>
        ) : (
          <span className="truncate text-sm font-medium text-foreground">{title}</span>
        )}
        {meta.length > 0 && <span className="text-xs text-muted-foreground">{meta.join(" · ")}</span>}
        {adjustment && item.reason && <span className="text-xs text-muted-foreground">Reason: {item.reason}</span>}
      </div>
      <span className="shrink-0 text-sm tabular-nums text-foreground">{amountText(item)}</span>
    </li>
  )
}

function Group({ group, paid, onOpen }: { group: MyPayGroup; paid: boolean; onOpen: (taskId: string) => void }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-1.5">
          <h3 id={headingId} className="text-sm font-medium text-foreground">
            {group.title}
          </h3>
          <HelpTip topic={group.title} content={group.tip} />
          {group.bucket === "APPROVED" && paid && (
            <Badge variant="outline" radius="full" className="text-foreground">
              <CheckCircle2 aria-hidden="true" />
              Paid
            </Badge>
          )}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">
          {groupCountText(group)} · {formatMoney(group.totalVnd, "VND")}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {group.items.map((item, index) => (
          <ItemRow key={`${item.kind}-${item.taskId ?? "none"}-${index}`} item={item} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  )
}

/**
 * "Tasks in this period" (owner decision D2, plan §8.2.3): the caller's OWN pay lines of one period, from
 * `GET …/payroll/me/items` (§8.3) — grouped In progress / Not counted (Overdue) / Approved, each line with its title
 * (opens the task), Brand › Project, status and the caller's own pay; adjustments with their reason. Nothing else: no
 * other person, no price, revenue or profit. `periodId` null = the server's default (the newest OPEN period).
 */
export default function MyPayTasks({ workspaceId, periodId }: { workspaceId: string; periodId: string | null }) {
  const [reload, setReload] = useState(0)
  const requestKey = `${workspaceId}#${periodId ?? ""}#${reload}`
  const [result, setResult] = useState<{ key: string; data: MyPayItemsResponse | null } | null>(null)
  const current = result && result.key === requestKey ? result : null
  const openTask = useOpenTask()
  const headingId = useId()

  useEffect(() => {
    let cancelled = false
    getMyPayItems(workspaceId, periodId ?? undefined)
      .then(({ data }) => {
        if (!cancelled) setResult({ key: requestKey, data: data ?? null })
      })
      .catch(() => {
        // One generic line: a failed read says nothing about anyone's pay (plan §8.4).
        if (!cancelled) setResult({ key: requestKey, data: null })
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, workspaceId, periodId])

  let body: React.ReactNode
  if (current === null) {
    body = (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading your tasks">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    )
  } else if (current.data === null) {
    body = (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p className="text-sm text-destructive">Couldn&apos;t load your tasks.</p>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          aria-label="Retry loading your tasks"
          onClick={() => setReload((k) => k + 1)}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Retry
        </Button>
      </div>
    )
  } else if (current.data.payrollPeriodId === null) {
    body = <p className="text-sm text-muted-foreground">No payroll period is open right now.</p>
  } else {
    const groups = groupMyPayItems(current.data.items)
    const paid = current.data.paid
    // "yet" only while the period is OPEN (the one that still takes new work and adjustments); otherwise a plain state.
    const emptyText =
      current.data.periodStatus === "OPEN"
        ? "No tasks of yours in this period yet."
        : "No tasks of yours in this period."
    body =
      groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <Group key={group.bucket} group={group} paid={paid} onOpen={openTask} />
          ))}
        </div>
      )
  }

  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader>
        <div className="flex items-center gap-1.5">
          <h2 id={headingId} className="text-base font-semibold text-foreground">
            Tasks in this period
          </h2>
          <HelpTip
            topic="Tasks in this period"
            content="Your tasks of this period and your pay for each, in VND. A bonus isn't listed here."
          />
        </div>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  )
}
