"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowRight, Check, MessageSquareWarning, Send, Tag, Upload } from "lucide-react"

import { getReviewAssetStatusHistory } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewStatusHistoryEntry, TaskStatusHistoryResponse } from "@/lib/api"
import { REVIEW_HISTORY_TASK_STATUS } from "@/lib/api/types"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Spinner } from "@/components/ui/spinner"
import { statusLabel } from "@/components/dashboard/task-view/status-history-format"

/** The workflow of one cut, oldest first: uploads from the version list, everything else from the server's history. */
export interface HistoryEvent {
  id: string
  at: string
  icon: typeof Upload
  title: string
  detail: string | null
  /** Who did it: a team member's name, a guest's, or null for the system. */
  who: string | null
}

/**
 * VX-R12 — the cut's status history (`GET /review/assets/{id}/status-history`): the cut's own activity and — spec v2 §14
 * — the task's status-history rows for this cut, every line with the v2 fields. `refreshKey` re-reads it (pass something
 * that changes when the task does, e.g. its version and status).
 */
export function useReviewHistory(assetId: string | null, refreshKey: unknown = null) {
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = assetId ? `${assetId}#${String(refreshKey)}#${reloadKey}` : null
  const [result, setResult] = useState<{
    key: string
    entries: ReviewStatusHistoryEntry[]
    error: string | null
  } | null>(null)
  const current = result && result.key === requestKey ? result : null

  useEffect(() => {
    if (!requestKey || !assetId) return
    let cancelled = false
    getReviewAssetStatusHistory(assetId)
      .then((res) => {
        if (!cancelled) setResult({ key: requestKey, entries: res.data, error: null })
      })
      .catch((err) => {
        if (!cancelled) {
          setResult({ key: requestKey, entries: [], error: apiErrorMessage(err, "Couldn't load the history.") })
        }
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, assetId])

  // While a refresh of the same cut is in flight, keep showing its last lines instead of flashing the spinner.
  const [shown, setShown] = useState<{
    assetId: string
    entries: ReviewStatusHistoryEntry[]
    error: string | null
  } | null>(null)
  if (current && assetId && (shown?.entries !== current.entries || shown?.error !== current.error)) {
    setShown({ assetId, entries: current.entries, error: current.error })
  }
  const visible = shown && shown.assetId === assetId ? shown : null

  return {
    entries: visible?.entries ?? [],
    error: visible?.error ?? null,
    loading: requestKey !== null && visible === null,
    reload: () => setReloadKey((k) => k + 1),
  }
}

/** A row of the task's status history (spec §14), as opposed to the cut's own activity. */
export function isTaskStatusLine(entry: ReviewStatusHistoryEntry): boolean {
  return entry.type === REVIEW_HISTORY_TASK_STATUS
}

/** The cut's own activity: sent, the client's decisions, the cut's status, completion. */
export function activityLines(entries: ReviewStatusHistoryEntry[]): ReviewStatusHistoryEntry[] {
  return entries.filter((entry) => !isTaskStatusLine(entry))
}

/**
 * The task's status-history rows of this cut, in the task endpoint's shape — what `formatStatusHistoryRow` and the
 * status history list read. Oldest first, like the endpoint.
 */
export function taskStatusRows(entries: ReviewStatusHistoryEntry[]): TaskStatusHistoryResponse[] {
  return entries.filter(isTaskStatusLine).map((entry) => ({
    id: entry.id,
    taskId: entry.taskId ?? "",
    fromStatus: entry.fromStatus ?? null,
    toStatus: entry.toStatus ?? "",
    outcome: entry.outcome ?? "CHANGED",
    skipReason: entry.skipReason ?? null,
    trigger: entry.trigger ?? null,
    switchCode: entry.switchCode ?? null,
    actorType: entry.actorType ?? null,
    actorUserId: entry.actorUserId,
    actorName: entry.actorName ?? null,
    actorEmail: entry.actorEmail ?? null,
    assetId: entry.assetId ?? null,
    versionId: entry.versionId,
    versionNumber: entry.versionNumber ?? null,
    reason: entry.reason ?? null,
    createdAt: entry.createdAt,
  }))
}

/**
 * The moment this cut was last approved — and only when nothing has happened to it since. A later "changes requested"
 * or status change means it is no longer sitting approved, so the answer is null rather than a stale reassurance.
 * Reads the cut's own activity only: the task's status rows (completion, for one) are not about this cut's approval.
 */
export function standingApprovalAt(entries: ReviewStatusHistoryEntry[]): string | null {
  const last = activityLines(entries).at(-1)
  if (!last) return null
  return last.type === "GUEST_DECISION_APPROVED" || last.type === "TASK_COMPLETED_FROM_ASSET" ? last.createdAt : null
}

const TITLES: Record<string, string> = {
  TASK_SENT_TO_CLIENT: "Sent to the client",
  GUEST_DECISION_APPROVED: "Client approved this cut",
  GUEST_DECISION_CHANGES_REQUESTED: "Client asked for changes",
  TASK_COMPLETED_FROM_ASSET: "Marked complete",
  ASSET_STATUS_CHANGED: "Status changed",
}

const ICONS: Record<string, typeof Upload> = {
  TASK_SENT_TO_CLIENT: Send,
  GUEST_DECISION_APPROVED: Check,
  GUEST_DECISION_CHANGES_REQUESTED: MessageSquareWarning,
  TASK_COMPLETED_FROM_ASSET: Check,
  ASSET_STATUS_CHANGED: Tag,
}

function statusDetail(entry: ReviewStatusHistoryEntry): string | null {
  if (entry.type !== "ASSET_STATUS_CHANGED") return null
  const to = entry.toStatus ?? entry.meta?.toStatus ?? null
  const from = entry.fromStatus ?? entry.meta?.fromStatus ?? null
  if (!to) return from ? `Cleared (was ${statusLabel(from)})` : "Cleared"
  return from ? `${statusLabel(from)} → ${statusLabel(to)}` : statusLabel(to)
}

/**
 * One list from the two sources, oldest first — the order the round actually happened in. Only the cut's own activity:
 * the task's status rows have their own list (the status history above it).
 */
export function buildHistory(
  entries: ReviewStatusHistoryEntry[],
  versions: ReviewAssetVersionItem[],
  nameOf: (userId: string | null) => string | null
): HistoryEvent[] {
  const uploads: HistoryEvent[] = versions.map((v) => ({
    id: `version:${v.id}`,
    at: v.createdAt,
    icon: Upload,
    title: `Version ${v.versionNumber} uploaded`,
    detail: v.fileName,
    who: nameOf(v.uploaderId),
  }))
  const workflow: HistoryEvent[] = activityLines(entries).map((entry) => ({
    id: entry.id,
    at: entry.createdAt,
    icon: ICONS[entry.type] ?? ArrowRight,
    title: TITLES[entry.type] ?? entry.type,
    detail: statusDetail(entry) ?? (entry.versionNumber != null ? `Version ${entry.versionNumber}` : null),
    // The page's own member names first; the server's name covers someone no longer in the member list.
    who: entry.guestName ?? nameOf(entry.actorUserId) ?? entry.actorName ?? null,
  }))
  return [...uploads, ...workflow].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

function formatMoment(iso: string) {
  return new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

/**
 * VX-R12 — the workflow half of a review, kept apart from the conversation: what moved this cut, when, and who moved
 * it. Comments live in their own tab because saving one changes nothing here.
 */
export default function ReviewHistory({
  entries,
  versions,
  nameOf,
  loading,
  error,
  onRetry,
}: {
  entries: ReviewStatusHistoryEntry[]
  versions: ReviewAssetVersionItem[]
  nameOf: (userId: string | null) => string | null
  loading: boolean
  error: string | null
  onRetry: () => void
}) {
  const events = useMemo(() => buildHistory(entries, versions, nameOf), [entries, versions, nameOf])

  if (loading) {
    return (
      <p className="flex items-center gap-2 px-4 py-4 text-xs text-muted-foreground">
        <Spinner className="size-3.5" /> Loading the history...
      </p>
    )
  }
  if (error) {
    return (
      <p className="px-4 py-4 text-xs text-destructive">
        {error}{" "}
        <button type="button" onClick={onRetry} className="underline underline-offset-2">
          Retry
        </button>
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet — uploads and decisions on this cut show up here.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {events.map((event) => (
            <li key={event.id} className="flex gap-2.5">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <event.icon className="size-3.5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm">{event.title}</span>
                {event.detail && <span className="truncate text-xs text-muted-foreground">{event.detail}</span>}
                <span className="text-xs text-muted-foreground">
                  {formatMoment(event.at)}
                  {event.who ? ` · ${event.who}` : " · automatic"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {/* What this list holds (only state changes; comments live in their own tab) is in the (?) of the "Versions and
          review" heading above it, in the player's History tab. */}
    </div>
  )
}
