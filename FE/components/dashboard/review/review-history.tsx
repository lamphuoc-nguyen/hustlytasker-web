"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowRight, Check, MessageSquareWarning, Send, Tag, Upload } from "lucide-react"

import { ApiError, getReviewAssetStatusHistory } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewStatusHistoryEntry } from "@/lib/api"
import { Spinner } from "@/components/ui/spinner"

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
 * VX-R12 — the cut's status history. The endpoint has existed since RV C7 and nothing ever showed it; this is that
 * list, plus the version uploads the page already has, so the two halves of a round read in one place.
 */
export function useReviewHistory(assetId: string | null) {
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = assetId ? `${assetId}#${reloadKey}` : null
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
          const message = err instanceof ApiError ? err.message : "Couldn't load the history."
          setResult({ key: requestKey, entries: [], error: message })
        }
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, assetId])

  return {
    entries: current?.entries ?? [],
    error: current?.error ?? null,
    loading: requestKey !== null && current === null,
    reload: () => setReloadKey((k) => k + 1),
  }
}

/**
 * The moment this cut was last approved — and only when nothing has happened to it since. A later "changes requested"
 * or status change means it is no longer sitting approved, so the answer is null rather than a stale reassurance.
 */
export function standingApprovalAt(entries: ReviewStatusHistoryEntry[]): string | null {
  const last = entries.at(-1)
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
  const to = entry.meta?.toStatus ?? null
  const from = entry.meta?.fromStatus ?? null
  if (!to) return from ? `Cleared (was ${from})` : "Cleared"
  return from ? `${from} → ${to}` : to
}

/** One list from the two sources, oldest first — the order the round actually happened in. */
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
  const workflow: HistoryEvent[] = entries.map((entry) => ({
    id: entry.id,
    at: entry.createdAt,
    icon: ICONS[entry.type] ?? ArrowRight,
    title: TITLES[entry.type] ?? entry.type,
    detail: statusDetail(entry),
    who: entry.guestName ?? nameOf(entry.actorUserId),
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
      <p className="text-xs text-muted-foreground">
        Only what changed the work&apos;s state. Comments are in their own tab — writing one never moves the task.
      </p>
    </div>
  )
}
