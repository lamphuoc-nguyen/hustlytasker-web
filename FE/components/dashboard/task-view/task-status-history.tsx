"use client"

import { useEffect, useId, useMemo, useState, type ReactNode } from "react"
import { ArrowRight, CircleSlash, History, RotateCcw, Send } from "lucide-react"

import { getTaskStatusHistory } from "@/lib/api"
import type { TaskStatusHistoryResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { formatStatusHistoryRow, type StatusHistoryRowView } from "@/components/dashboard/task-view/status-history-format"
import {
  CLIENT_DECISION_CHANNEL_LABELS,
  CLIENT_DECISION_ICONS,
  CLIENT_DECISION_LABELS,
  SENT_TO_CLIENT,
  clientDecisionOf,
  type ClientDecision,
} from "@/components/dashboard/review/review-history"

/**
 * Amber for a skipped row (its chip, reason and icon). Light text is -800: -700 read 4.4:1 on its own tint over the card
 * (E7, the same shade as TASK_STATUS_STYLES); dark stays -300. Pinned by task-status-history.test.tsx.
 */
export const SKIPPED_TONE = "text-amber-800 dark:text-amber-300"

/** A formatted row plus the client trace (WP3.G): which client decision it records, and whether it sent the task. */
export interface TraceRowView extends StatusHistoryRowView {
  /** Set on a row that records a client's decision (review link or portal); its headline says which. */
  decision: ClientDecision | null
  /** A real move into Sent to client. Its move line already names it; the icon marks it in the trace. */
  sent: boolean
}

/**
 * WP3.G — one row in the words of the client trace. A client decision gets a headline ("Approved by client") and its
 * channel as the source ("Review link" / "Client portal"), because its move line alone can read as a failure: an
 * approval never moves the task (V8: it stays at Sent to client for a manager), so it is a skipped row. Everything else is
 * the §14 formatter's view, untouched.
 */
export function traceRowView(row: TaskStatusHistoryResponse): TraceRowView {
  const view = formatStatusHistoryRow(row)
  const sent = view.changed && row.toStatus === SENT_TO_CLIENT && row.fromStatus !== SENT_TO_CLIENT
  const trace = clientDecisionOf(row)
  if (!trace) return { ...view, decision: null, sent }
  const channel = CLIENT_DECISION_CHANNEL_LABELS[trace.channel]
  // The formatter's sentence names the trigger as "source: <words>"; the channel takes its place there too.
  const summary = view.source ? view.summary.replace(`source: ${view.source}`, `source: ${channel}`) : view.summary
  return {
    ...view,
    decision: trace.decision,
    sent,
    source: channel,
    summary: `${CLIENT_DECISION_LABELS[trace.decision]} (${channel}). ${summary}`,
  }
}

/**
 * Spec v2 §14 — a task's status history, read from `GET /tasks/{id}/status-history`. `refreshKey` re-reads it (pass
 * something that changes when the task does, e.g. its version). Staff only: never mount this on a client page.
 */
export function useTaskStatusHistory(taskId: string | null, refreshKey: unknown = null) {
  const [reloadCount, setReloadCount] = useState(0)
  const requestKey = taskId ? `${taskId}#${String(refreshKey)}#${reloadCount}` : null
  const [result, setResult] = useState<{
    key: string
    rows: TaskStatusHistoryResponse[]
    error: string | null
  } | null>(null)
  const current = result && result.key === requestKey ? result : null

  useEffect(() => {
    if (!requestKey || !taskId) return
    let cancelled = false
    getTaskStatusHistory(taskId)
      .then(({ data }) => {
        if (!cancelled) setResult({ key: requestKey, rows: data, error: null })
      })
      .catch((err) => {
        if (!cancelled) {
          setResult({ key: requestKey, rows: [], error: apiErrorMessage(err, "Couldn't load the status history.") })
        }
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, taskId])

  // While a refresh is in flight, keep showing the last rows instead of flashing the skeleton.
  const [shown, setShown] = useState<{ rows: TaskStatusHistoryResponse[]; error: string | null } | null>(null)
  if (current && (shown?.rows !== current.rows || shown?.error !== current.error)) {
    setShown({ rows: current.rows, error: current.error })
  }

  return {
    rows: shown?.rows ?? [],
    error: shown?.error ?? null,
    loading: requestKey !== null && shown === null,
    reload: () => setReloadCount((n) => n + 1),
  }
}

/**
 * A task's status history read from `GET /tasks/{id}/status-history` — see {@link StatusHistoryList}.
 */
export default function TaskStatusHistory({
  taskId,
  refreshKey,
  className,
}: {
  taskId: string
  refreshKey?: unknown
  className?: string
}) {
  const { rows, error, loading, reload } = useTaskStatusHistory(taskId, refreshKey)
  return <StatusHistoryList rows={rows} loading={loading} error={error} onRetry={reload} className={className} />
}

/**
 * The list itself: newest first (the question is usually "what just happened?"), each line saying from → to, whether
 * it changed or was skipped (and why), who, what set it off, which switch, which version, and when — in Vietnam time.
 * A client's decision leads its line with what they decided (WP3.G, {@link traceRowView}).
 * `rows` oldest first, as both history endpoints return them (the task's, and the player's lines of one cut).
 */
export function StatusHistoryList({
  rows,
  loading,
  error,
  onRetry,
  className,
}: {
  rows: TaskStatusHistoryResponse[]
  loading: boolean
  error: string | null
  onRetry: () => void
  className?: string
}) {
  const views = useMemo(() => rows.map(traceRowView).reverse(), [rows])

  if (loading) {
    return (
      <div className={cn("flex flex-col gap-3", className)} aria-busy="true" aria-label="Loading the status history">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-2.5">
            <Skeleton className="size-6 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div className={cn("flex flex-col items-start gap-2", className)} role="alert">
        <p className="text-xs text-destructive">{error}</p>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onRetry}>
          <RotateCcw className="size-3.5" />
          Retry
        </Button>
      </div>
    )
  }

  if (views.length === 0) {
    return (
      <Empty className={cn("gap-3 p-4 py-6", className)}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <History aria-hidden="true" />
          </EmptyMedia>
          <div className="flex items-center gap-1.5">
            <EmptyTitle>No status changes yet</EmptyTitle>
            <HelpTip
              topic="status changes"
              content="Every move of this task — by a person or an automation, and every automation that was skipped — shows up here."
            />
          </div>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <ol className={cn("flex flex-col gap-3", className)} aria-label="Status history, newest first">
      {views.map((row) => (
        <StatusHistoryRow key={row.id} row={row} />
      ))}
    </ol>
  )
}

function StatusHistoryRow({ row }: { row: TraceRowView }) {
  // The client trace first (the decision, or a send), then changed vs skipped.
  const Icon = row.decision
    ? CLIENT_DECISION_ICONS[row.decision]
    : row.sent
      ? Send
      : row.changed
        ? ArrowRight
        : CircleSlash
  const details = [row.source, row.switchName, row.version].filter(Boolean) as string[]
  return (
    <li className="flex gap-2.5" data-client-decision={row.decision ?? undefined}>
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
          row.changed || row.decision ? "bg-muted text-muted-foreground" : ["bg-amber-500/10", SKIPPED_TONE]
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="sr-only">{row.summary}</span>
        {row.decision && (
          <span aria-hidden="true" className="text-sm font-semibold">
            {CLIENT_DECISION_LABELS[row.decision]}
          </span>
        )}
        <span aria-hidden="true" className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm">
          {row.from ? (
            <>
              <span className={cn(!row.changed && "text-muted-foreground")}>{row.from}</span>
              <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
            </>
          ) : (
            <span className="text-muted-foreground">Created as</span>
          )}
          <span className={cn("font-medium", !row.changed && "text-muted-foreground line-through decoration-1")}>
            {row.to}
          </span>
          <span
            className={cn(
              "rounded-full border px-1.5 text-xs leading-4 font-medium",
              row.changed
                ? "border-border bg-muted text-muted-foreground"
                : ["border-amber-500/25 bg-amber-500/10", SKIPPED_TONE]
            )}
          >
            {row.outcome}
          </span>
        </span>
        {row.skipReason && (
          <span aria-hidden="true" className={cn("text-xs", SKIPPED_TONE)}>
            {row.skipReason}
          </span>
        )}
        {row.reason && (
          <span aria-hidden="true" className="text-xs break-words text-muted-foreground">
            {row.reason}
          </span>
        )}
        <span aria-hidden="true" className="text-xs break-words text-muted-foreground">
          {row.who}
          {details.length > 0 && ` · ${details.join(" · ")}`}
        </span>
        <time aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
          {row.time}
        </time>
      </div>
    </li>
  )
}

/**
 * The player's History tab block (spec §14 "managers read it right in the player"): the task's status history under its
 * own heading, above the cut's uploads and review decisions. Staff only, like the player itself. Reads the task endpoint
 * — for a task with no cut yet; with a cut, the player passes that cut's lines to {@link StatusHistorySection}.
 */
export function TaskStatusHistorySection({ taskId, refreshKey }: { taskId: string; refreshKey?: unknown }) {
  return (
    <StatusHistoryFrame>
      <TaskStatusHistory taskId={taskId} refreshKey={refreshKey} />
    </StatusHistoryFrame>
  )
}

/**
 * {@link TaskStatusHistorySection} for rows the caller already has — the player's lines of one cut
 * (`GET /review/assets/{id}/status-history`, its `TASK_STATUS` rows).
 */
export function StatusHistorySection(props: {
  rows: TaskStatusHistoryResponse[]
  loading: boolean
  error: string | null
  onRetry: () => void
}) {
  return (
    <StatusHistoryFrame>
      <StatusHistoryList {...props} />
    </StatusHistoryFrame>
  )
}

function StatusHistoryFrame({ children }: { children: ReactNode }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 border-b border-border px-4 py-4">
      <div className="flex items-center gap-1.5">
        <h3 id={headingId} className="text-sm font-semibold">
          Status history
        </h3>
        <HelpTip
          topic="Status history"
          content="Every move of the task and every automation that was skipped, newest first. Vietnam time."
        />
      </div>
      {children}
    </section>
  )
}
