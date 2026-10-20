"use client"

import { useEffect, useState } from "react"
import { History } from "lucide-react"

import { formatDateLabel } from "@/lib/format-invitation"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { ApiError, getReviewAssetStatusHistory, getReviewStatusOptions, setReviewAssetStatus } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { parentAdvanceNotice } from "@/lib/review-send"
import type { ReviewStatusHistoryEntry } from "@/lib/api"
import { REVIEW_HISTORY_TASK_STATUS } from "@/lib/api/types"
import { formatStatusHistoryRow } from "@/components/dashboard/task-view/status-history-format"
import { taskStatusRows } from "@/components/dashboard/review/review-history"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

const NO_STATUS = "__none__"
/** The cut status that is the team's approval of the output (R6: not the task's own editor's to give — 1566). */
const APPROVED_STATUS = "Hoàn tất"
/** REVIEW_ASSET_ROW_VERSION_MISMATCH — someone changed the status since this page loaded it. */
const ROW_VERSION_MISMATCH = 1292
/** What the history dialog lists — behind the (?) next to its title. */
const STATUS_HISTORY_HELP =
  "Task status moves (and skipped automations), client decisions, status changes and completion for this video, oldest first."

function statusLabel(status: string | null | undefined): string {
  if (!status) return "No status"
  return isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : status
}

/**
 * The cut's own status — separate from the task's. Any workspace member can set it; setting it to Completed is what
 * lets an admin mark the task complete, and uploading a new version clears it. Also opens the cut's status history.
 */
export default function ReviewAssetStatus({
  assetId,
  statusId,
  rowVersion,
  members,
  onSaved,
  onConflict,
  onParentAdvanced,
  selfApprovalBlocked = false,
}: {
  assetId: string
  statusId: string | null
  rowVersion: number
  members: WorkspaceMemberRow[]
  onSaved: (next: { statusId: string | null; rowVersion: number }) => void
  /** The status changed elsewhere; reload the asset to show it. */
  onConflict: () => void
  /** VX-E06 — this approval carried a parent deliverable to the client; the task's status changed. */
  onParentAdvanced?: () => void
  /**
   * R6 / 1566 — the viewer is the task's own editor without Extended editor permissions: they can't mark their own cut
   * Completed (approve it), or take that approval back.
   */
  selfApprovalBlocked?: boolean
}) {
  const [options, setOptions] = useState<string[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    getReviewStatusOptions()
      .then(({ data }) => {
        if (!cancelled) setOptions(data)
      })
      .catch(() => {
        // Without the list, the menu still offers the current status and "No status".
        if (!cancelled) setOptions([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const choices = [...(options ?? [])]
  if (statusId && !choices.includes(statusId)) choices.unshift(statusId)

  async function change(next: string | null) {
    if (next === statusId) return
    setSaving(true)
    try {
      const { data } = await setReviewAssetStatus(assetId, next, rowVersion)
      onSaved({ statusId: data.statusId, rowVersion: data.rowVersion })
      // VX-E06 / T1: the workspace's "advance parent after all outputs approved" rule — sent, waiting for someone who
      // may send, or skipped (the approval stands; the task's status history says why).
      const notice = parentAdvanceNotice(data.parentAdvance)
      if (notice) toast.add(notice)
      if (data.parentAdvance === "SENT") onParentAdvanced?.()
    } catch (err) {
      if (err instanceof ApiError && err.code === ROW_VERSION_MISMATCH) {
        toast.add({
          type: "info",
          title: "Someone just changed this status",
          description: "Showing the latest one. Change it again if you still need to.",
        })
        onConflict()
      } else {
        toast.add({
          type: "error",
          title: "Couldn't change the status",
          description: apiErrorMessage(err, "Please try again."),
        })
      }
    } finally {
      setSaving(false)
    }
  }

  // The editor's own approval can be neither given nor taken back here (1566) — say so instead of letting it fail.
  const lockedApproval = selfApprovalBlocked && statusId === APPROVED_STATUS
  const approvalHint = selfApprovalBlocked
    ? "You can't approve your own video. Someone who can send to the client will review it."
    : undefined

  return (
    <div className="flex items-center gap-1">
      <Select
        value={statusId ?? NO_STATUS}
        onValueChange={(value) => void change(value == null || value === NO_STATUS ? null : String(value))}
        disabled={saving || lockedApproval}
      >
        <SelectTrigger size="sm" className="min-w-44" aria-label="Cut status" title={approvalHint}>
          <SelectValue>{saving ? "Saving…" : `Cut: ${statusLabel(statusId)}`}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_STATUS}>No status</SelectItem>
          {choices.map((status) => (
            <SelectItem key={status} value={status} disabled={selfApprovalBlocked && status === APPROVED_STATUS}>
              {statusLabel(status)}
              {selfApprovalBlocked && status === APPROVED_STATUS ? " (a reviewer approves)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Status history"
        title="Status history"
        onClick={() => setHistoryOpen(true)}
      >
        <History />
      </Button>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>Status history</DialogTitle>
              <HelpTip topic="Status history" content={STATUS_HISTORY_HELP} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{STATUS_HISTORY_HELP}</DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so it reloads each time. */}
          {historyOpen && <StatusHistoryList assetId={assetId} members={members} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function StatusHistoryList({ assetId, members }: { assetId: string; members: WorkspaceMemberRow[] }) {
  const [entries, setEntries] = useState<ReviewStatusHistoryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getReviewAssetStatusHistory(assetId)
      .then(({ data }) => {
        if (!cancelled) setEntries(data)
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, "Couldn't load the history."))
      })
    return () => {
      cancelled = true
    }
  }, [assetId])

  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!entries) {
    return (
      <div className="flex justify-center py-6">
        <Spinner className="size-5" />
      </div>
    )
  }
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing has happened to this video&apos;s status yet.</p>
  }

  function actorName(entry: ReviewStatusHistoryEntry): string {
    if (entry.guestName) return entry.guestName
    if (!entry.actorUserId) return "The system"
    const member = members.find((m) => m.userId === entry.actorUserId)
    return member ? memberDisplayName(member) : entry.actorName?.trim() || "A former team member"
  }

  function describe(entry: ReviewStatusHistoryEntry): string {
    if (entry.type === REVIEW_HISTORY_TASK_STATUS) {
      // Spec §14 — a row of the task's status history: from → to, changed or skipped (why), who, source, switch, version.
      const row = formatStatusHistoryRow(taskStatusRows([entry])[0])
      const move = row.from ? `${row.from} → ${row.to}` : `Created as ${row.to}`
      const details = [row.source, row.switchName, row.version].filter(Boolean).join(" · ")
      return [
        `Task ${row.changed ? "moved" : "not moved (skipped)"}: ${move}`,
        row.skipReason ? ` — ${row.skipReason}` : "",
        ` · ${row.who}`,
        details ? ` · ${details}` : "",
      ].join("")
    }
    const from = entry.fromStatus ?? entry.meta?.fromStatus ?? null
    const to = entry.toStatus ?? entry.meta?.toStatus ?? null
    switch (entry.type) {
      case "GUEST_DECISION_APPROVED":
        return `${entry.guestName ?? "The client"} approved this video`
      case "GUEST_DECISION_CHANGES_REQUESTED":
        return `${entry.guestName ?? "The client"} asked for changes`
      case "TASK_COMPLETED_FROM_ASSET":
        return `${actorName(entry)} marked the task complete`
      case "TASK_SENT_TO_CLIENT":
        return `${actorName(entry)} sent this video to the client`
      case "ASSET_STATUS_CHANGED":
        if (!to) return `${actorName(entry)} cleared the status (was ${statusLabel(from)})`
        if (!from) return `${actorName(entry)} set the status to ${statusLabel(to)}`
        return `${actorName(entry)} changed the status from ${statusLabel(from)} to ${statusLabel(to)}`
      default:
        // A row type newer than this list: still a readable line, never the raw code.
        return `${actorName(entry)} updated this video`
    }
  }

  return (
    <ol className="flex max-h-96 flex-col gap-3 overflow-y-auto">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-0.5 border-l-2 border-border pl-3">
          <span className="text-sm text-foreground">{describe(entry)}</span>
          <span className="text-xs text-muted-foreground">{formatDateLabel(entry.createdAt)}</span>
        </li>
      ))}
    </ol>
  )
}
