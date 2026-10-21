"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowRight, Check, MessageSquareWarning, Send, Tag, Upload } from "lucide-react"

import { getReviewAssetStatusHistory } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewStatusHistoryEntry, TaskStatusHistoryResponse, TaskStatusValue } from "@/lib/api"
import { REVIEW_HISTORY_TASK_STATUS } from "@/lib/api/types"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Spinner } from "@/components/ui/spinner"
import { formatVietnamTime, statusLabel } from "@/components/dashboard/task-view/status-history-format"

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

/** WP3.G — a client's decision on the work, as the history records it. */
export type ClientDecision = "APPROVED" | "CHANGES_REQUESTED"

/** Where the client decided: the review link (`/r/`) or the client portal. */
export type ClientDecisionChannel = "REVIEW_LINK" | "PORTAL"

/** The trace's words — the same in the cut's list below and in the task's status history. */
export const CLIENT_DECISION_LABELS: Record<ClientDecision, string> = {
  APPROVED: "Approved by client",
  CHANGES_REQUESTED: "Changes requested by client",
}

export const CLIENT_DECISION_CHANNEL_LABELS: Record<ClientDecisionChannel, string> = {
  REVIEW_LINK: "Review link",
  PORTAL: "Client portal",
}

export const CLIENT_DECISION_ICONS: Record<ClientDecision, typeof Upload> = {
  APPROVED: Check,
  CHANGES_REQUESTED: MessageSquareWarning,
}

/**
 * Sent to client (A5). Where a portal approval leaves the task: ClientDecisionServiceImpl.approveDeliverable writes its
 * row `.to(REVIEW_A5)`. The status history's send marker reads it too.
 */
export const SENT_TO_CLIENT: TaskStatusValue = "Đã gửi video (khách)"

/**
 * WP3.G — the client decision a task status-history row records, or null. Read only from the row's own fields, exactly as
 * the server writes them (spec v2 §14):
 * - the review link (`/r/`): trigger CLIENT_APPROVE (`TaskSyncServiceImpl.settleTaskOnGuestApproved`) or
 *   CLIENT_REQUEST_CHANGES (`TaskSyncServiceImpl.guestRow`), with the cut and its version on the row;
 * - the client portal: trigger PORTAL (`ClientDecisionServiceImpl`), task-level (no cut, no version). Request changes
 *   always carries switch C2; Approve carries no switch and always targets Sent to client.
 * Each is written by the client (actorType CLIENT). T2's reopen (CLIENT_SILENCE) is the system acting on comments, and a
 * row this rule doesn't recognise is no decision — never guessed.
 */
export function clientDecisionOf(row: {
  trigger?: string | null
  switchCode?: string | null
  actorType?: string | null
  toStatus?: string | null
}): { decision: ClientDecision; channel: ClientDecisionChannel } | null {
  if (row.actorType != null && row.actorType !== "CLIENT") return null
  switch (row.trigger) {
    case "CLIENT_APPROVE":
      return { decision: "APPROVED", channel: "REVIEW_LINK" }
    case "CLIENT_REQUEST_CHANGES":
      return { decision: "CHANGES_REQUESTED", channel: "REVIEW_LINK" }
    case "PORTAL":
      if (row.switchCode === "C2") return { decision: "CHANGES_REQUESTED", channel: "PORTAL" }
      if (row.switchCode == null && row.toStatus === SENT_TO_CLIENT) return { decision: "APPROVED", channel: "PORTAL" }
      return null
    default:
      return null
  }
}

const TITLES: Record<string, string> = {
  TASK_SENT_TO_CLIENT: "Sent to client",
  GUEST_DECISION_APPROVED: CLIENT_DECISION_LABELS.APPROVED,
  GUEST_DECISION_CHANGES_REQUESTED: CLIENT_DECISION_LABELS.CHANGES_REQUESTED,
  TASK_COMPLETED_FROM_ASSET: "Marked complete",
  ASSET_STATUS_CHANGED: "Status changed",
}

const ICONS: Record<string, typeof Upload> = {
  TASK_SENT_TO_CLIENT: Send,
  GUEST_DECISION_APPROVED: CLIENT_DECISION_ICONS.APPROVED,
  GUEST_DECISION_CHANGES_REQUESTED: CLIENT_DECISION_ICONS.CHANGES_REQUESTED,
  TASK_COMPLETED_FROM_ASSET: Check,
  ASSET_STATUS_CHANGED: Tag,
}

/** The review link's decisions: the cut's own activity, written by GuestDecisionServiceImpl with the version decided on. */
const REVIEW_LINK_DECISIONS = new Set(["GUEST_DECISION_APPROVED", "GUEST_DECISION_CHANGES_REQUESTED"])

function statusDetail(entry: ReviewStatusHistoryEntry): string | null {
  if (entry.type !== "ASSET_STATUS_CHANGED") return null
  const to = entry.toStatus ?? entry.meta?.toStatus ?? null
  const from = entry.fromStatus ?? entry.meta?.fromStatus ?? null
  if (!to) return from ? `Cleared (was ${statusLabel(from)})` : "Cleared"
  return from ? `${statusLabel(from)} → ${statusLabel(to)}` : statusLabel(to)
}

function versionDetail(entry: ReviewStatusHistoryEntry): string | null {
  const version = entry.versionNumber != null ? `Version ${entry.versionNumber}` : null
  if (!REVIEW_LINK_DECISIONS.has(entry.type)) return version
  return [version, CLIENT_DECISION_CHANNEL_LABELS.REVIEW_LINK].filter(Boolean).join(" · ")
}

/**
 * WP3.G — the portal's decisions in this cut's read. They are task-level rows of the task's status history (the portal
 * decides on the task, so the row names no cut and no version), so the cut's activity never holds them. The review link's
 * decisions are not taken from here: each one that changed the decision is an activity line with its version
 * (GuestDecisionServiceImpl.recordActivity), and a repeated Request changes with a new note — a note on the cut, no new
 * decision — stays in the status history.
 *
 * The server reads the task-level rows into every cut's history, so a decision only joins this cut's list once the cut
 * went out to the client: its own TASK_SENT_TO_CLIENT line at or before the decision — the server's own test of what the
 * portal showed the client (ClientDeliverableQueryImpl.keepOnlySentCutsOfOpenTasks). A cut made after the decision, or
 * never sent, carries no client decision in its version history (it stays in the task's status history above).
 */
function portalDecisionEvents(entries: ReviewStatusHistoryEntry[]): HistoryEvent[] {
  const sends = activityLines(entries)
    .filter((entry) => entry.type === "TASK_SENT_TO_CLIENT")
    .map((entry) => Date.parse(entry.createdAt))
    .filter((at) => !Number.isNaN(at))
  if (sends.length === 0) return []
  const firstSent = Math.min(...sends)
  return entries.filter(isTaskStatusLine).flatMap((entry) => {
    const trace = clientDecisionOf(entry)
    if (trace?.channel !== "PORTAL" || !(Date.parse(entry.createdAt) >= firstSent)) return []
    return [
      {
        id: entry.id,
        at: entry.createdAt,
        icon: CLIENT_DECISION_ICONS[trace.decision],
        title: CLIENT_DECISION_LABELS[trace.decision],
        detail: CLIENT_DECISION_CHANNEL_LABELS.PORTAL,
        // The client's name as the portal link's client was called then; a decision is never "automatic".
        who: entry.actorName?.trim() || "Client",
      },
    ]
  })
}

/**
 * One list from the two sources, oldest first — the order the round actually happened in: uploads, sends, the client's
 * decisions (review link and portal), the cut's own status, completion. The task's other status rows have their own list
 * (the status history above it).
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
    detail: statusDetail(entry) ?? versionDetail(entry),
    // The page's own member names first; the server's name covers someone no longer in the member list.
    who: entry.guestName ?? nameOf(entry.actorUserId) ?? entry.actorName ?? null,
  }))
  return [...uploads, ...workflow, ...portalDecisionEvents(entries)].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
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
                {/* Vietnam time, like the status history above it: the two lists show the same decision at one time. */}
                <span className="text-xs text-muted-foreground">
                  <time dateTime={event.at}>{formatVietnamTime(event.at)}</time>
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
