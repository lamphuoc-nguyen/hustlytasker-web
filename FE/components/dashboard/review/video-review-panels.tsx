"use client"

/** The states the review page shows instead of a player — nothing uploaded, still processing,
 *  failed — plus the panels around it: the client banner, the download row and the share-link
 *  dialog. Leaf components: every decision is made by VideoReviewView and arrives as a prop. */
import { useId, useRef, useState } from "react"
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Download,
  ListTodo,
  Loader2,
  MessageSquareWarning,
  Plus,
  Upload,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { isKnownTaskStatus, TASK_STATUS_LABELS } from "@/lib/constants/task"
import { isClosedTask } from "@/lib/task-transition-rules"
import { formatDateLabel } from "@/lib/format-invitation"
import { formatBytes } from "@/lib/format-bytes"
import { decodePortalText } from "@/lib/portal-text"
import { setReviewSharePassword } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import type {
  ClientDownloadPolicy,
  ReviewAssetVersionItem,
  ReviewShareLinkResponse,
  TaskResponse,
  TaskReviewAssetResponse,
} from "@/lib/api"
import type { UploadProgress } from "@/lib/review-upload"
import { CLIENT_FEEDBACK_REOPEN_DELAY_MINUTES } from "@/lib/api/types"
import { formatAgencyTime, isReopenPending } from "@/lib/client-review-time"
import { useNowAt } from "@/lib/hooks/use-now-at"
import { versionLabel } from "@/components/dashboard/review/version-select"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"

/**
 * Table A, E1 (API `TaskSyncServiceImpl.applyReadyTable`): with C1 on, a cut that is READY while the task is still
 * Assigned → Overdue, managers told. Uploading alone doesn't move it: Start pressed while the cut processes wins.
 */
export const EARLY_UPLOAD_HELP = "A cut that finishes processing before you press Start moves the task to Overdue and tells your manager."
const UPLOAD_KIND_HELP = "Upload a video for review."

export function EmptyState({
  canUpload,
  hasAssignee,
  assigneeName,
  onPick,
  onDropFile,
  fill = false,
  startDue = false,
  earlyUploadMovesToOverdue = false,
}: {
  canUpload: boolean
  hasAssignee: boolean
  assigneeName: string | null
  onPick: () => void
  /** A file dropped on the zone — same path as one picked with "Browse files". */
  onDropFile?: (file: File) => void
  /** Fill the space it's given (the full-screen task view) instead of a fixed-height block. */
  fill?: boolean
  /**
   * The uploader's Start is still due (the task is Assigned): the zone says "Press Start first". It still takes a file —
   * the server accepts one before Start — so the step is stated, not enforced.
   */
  startDue?: boolean
  /**
   * C1 "Move to review when a cut is ready" is on (known): an upload before Start moves the task to Overdue, which the
   * zone's (?) says while Start is due (PLAN-REVIEW #4). Off or unknown: no such claim.
   */
  earlyUploadMovesToOverdue?: boolean
}) {
  const [over, setOver] = useState(false)
  const startFirst = canUpload && startDue
  const uploadHelp = startFirst && earlyUploadMovesToOverdue ? [UPLOAD_KIND_HELP, EARLY_UPLOAD_HELP] : UPLOAD_KIND_HELP
  return (
    <div className={cn("flex items-center justify-center", fill ? "min-h-80 flex-1" : "h-64")}>
      <div
        onDragOver={(e) => {
          if (!canUpload || !onDropFile) return
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (!canUpload || !onDropFile) return
          e.preventDefault()
          setOver(false)
          const file = e.dataTransfer.files?.[0]
          if (file) onDropFile(file)
        }}
        onClick={canUpload ? onPick : undefined}
        className={cn(
          "flex w-full max-w-md flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
          over ? "border-primary bg-primary/5" : "border-border",
          canUpload && "cursor-pointer hover:border-primary/60"
        )}
      >
        <Plus className="size-8 text-muted-foreground" strokeWidth={1.25} />
        <div>
          <div className="flex items-center justify-center gap-1.5">
            <p className="text-sm font-semibold text-foreground">
              {startFirst ? "Press Start first" : canUpload ? "Drop your file here, or click to browse" : "Nothing submitted yet"}
            </p>
            {canUpload && <HelpTip topic="uploading for review" content={uploadHelp} />}
          </div>
          {startFirst && (
            <p className="mt-1 text-xs text-muted-foreground">Then drop your file here, or click to browse.</p>
          )}
          {!canUpload && (
            <p className="mt-1 text-xs text-muted-foreground">
              {hasAssignee
                ? `Only ${assigneeName ?? "the assignee"} can submit a video for this task.`
                : "Assign this task to someone before a video can be submitted."}
            </p>
          )}
        </div>
        {canUpload && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={(e) => {
              e.stopPropagation()
              onPick()
            }}
          >
            <Plus className="size-3.5" />
            Browse files
          </Button>
        )}
      </div>
    </div>
  )
}

/*
 * VX-E08's "Ready for the next review?" prompt (NextReviewPrompt) is gone (PLAN-REVIEW #17): after an upload the
 * next-step strip names the step ("Your turn: submit V<n> for review." with C1 off), and the header's Submit for review
 * is the only Submit on the page.
 */

/**
 * VX-E08 — the upload reached 100% but the preview is still being made. Says which wait this is (not the upload any
 * more), that the page can be left, that nothing was submitted, and lets the previous version be watched meanwhile.
 * Everything that needs the new version (playing it, commenting on it, submitting it) opens when it is ready.
 */
export function ProcessingPanel({
  fileName,
  versionNumber,
  previous,
  onWatchPrevious,
  onCompare,
}: {
  fileName: string
  versionNumber: number
  previous: ReviewAssetVersionItem | null
  onWatchPrevious: (versionId: string) => void
  /** VX-E13 — open Compare now; the new version's side waits there until it's ready. */
  onCompare?: () => void
}) {
  const steps: { label: string; state: "done" | "active" | "waiting" }[] = [
    { label: "Upload complete", state: "done" },
    { label: "Creating the preview", state: "active" },
    { label: "Ready to watch", state: "waiting" },
  ]
  return (
    <div
      role="status"
      className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-muted/40 p-6 text-center"
    >
      <Upload className="size-8 text-muted-foreground" strokeWidth={1.5} />
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-center gap-1.5">
          <p className="text-base font-medium text-foreground">Processing video…</p>
          {/* What the finished cut does to the task depends on the board's switches (C1, T3, V7 — TaskSyncServiceImpl
              Table A): the next-step strip's (?) says it. This tip only says what holds for every combination. */}
          <HelpTip
            topic="processing"
            content={["You can leave this page. We will update the status.", "Commenting on this version opens once it's ready."]}
          />
        </div>
        <p className="max-w-md truncate text-xs text-muted-foreground" title={fileName}>
          Version {versionNumber} · {fileName}
        </p>
      </div>
      <ol className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
        {steps.map((step) => (
          <li
            key={step.label}
            className={cn("flex items-center gap-1", step.state === "waiting" ? "text-muted-foreground" : "text-foreground")}
          >
            {step.state === "done" ? (
              <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : step.state === "active" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <span className="size-3.5 rounded-full border border-border" aria-hidden />
            )}
            {step.label}
          </li>
        ))}
      </ol>
      {previous && (
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => onWatchPrevious(previous.id)}>
            Watch {versionLabel(previous)} meanwhile
          </Button>
          {onCompare && (
            <Button variant="outline" size="sm" onClick={onCompare}>
              Compare with {versionLabel(previous)}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * VX-E06 / spec v2 §7.2 T2 "Reopen after new feedback": the client has commented on the cut they were sent without asking
 * for changes outright. Says when the task will reopen for changes if they add nothing more — the automation should never
 * be a surprise.
 *
 * `reopensAt`: the server's own time (TaskReviewAssetResponse.reopensAt) — the one its job fires on and the client's page
 * shows, so the two sides never disagree. Shown in Vietnam time, like every staff message. Hides itself once that time has
 * passed (the reopen has run).
 */
export function PendingReopenNotice({ reopensAt }: { reopensAt: string | null }) {
  const now = useNowAt(reopensAt)
  if (!isReopenPending(reopensAt, now) || !reopensAt) return null
  const time = formatAgencyTime(reopensAt, now)
  if (!time) return null
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-sm"
    >
      <MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
      <span>
        Your client left comments without pressing Request changes. Unless they add more, this task reopens for changes
        at <strong>{time}</strong> (Vietnam time) — {CLIENT_FEEDBACK_REOPEN_DELAY_MINUTES} minutes after their last one
        (agency setting).
      </span>
    </div>
  )
}

/**
 * VX-E05 — the receipt for an upload from this browser: the file arrived whole (name, size, 100%), then processing,
 * then ready for review — three states shown apart, so "uploaded" is never mistaken for "reviewable".
 */
export function UploadReceipt({
  fileName,
  totalBytes,
  pipelineStatus,
  versionNumber,
  onDismiss,
}: {
  fileName: string
  totalBytes: number
  pipelineStatus: TaskReviewAssetResponse["pipelineStatus"] | null
  versionNumber: number | null
  onDismiss: () => void
}) {
  const ready = pipelineStatus === "READY"
  const failed = pipelineStatus === "FAILED"
  const steps: { label: string; state: "done" | "active" | "failed" | "waiting" }[] = [
    { label: `Uploaded · ${formatBytes(totalBytes)} · 100%`, state: "done" },
    { label: failed ? "Processing failed" : ready ? "Processed" : "Processing", state: failed ? "failed" : ready ? "done" : "active" },
    {
      // VX-E08: ready to watch — not submitted; the task stays where it was until someone submits it.
      label: ready && versionNumber != null ? `Ready to watch · Version ${versionNumber}` : "Ready to watch",
      state: ready ? "done" : "waiting",
    },
  ]
  return (
    <section
      aria-label="Upload receipt"
      aria-live="polite"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-3 py-2.5"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Upload className="size-4 shrink-0 text-muted-foreground" />
        <span className="max-w-64 truncate text-sm font-medium" title={fileName}>
          {fileName}
        </span>
      </span>
      <ol className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {steps.map((step) => (
          <li
            key={step.label}
            className={cn(
              "flex items-center gap-1",
              step.state === "done" && "text-foreground",
              step.state === "active" && "text-foreground",
              step.state === "failed" && "text-destructive",
              step.state === "waiting" && "text-muted-foreground"
            )}
          >
            {step.state === "done" ? (
              <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : step.state === "active" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : step.state === "failed" ? (
              <X className="size-3.5" />
            ) : (
              <span className="size-3.5 rounded-full border border-border" aria-hidden />
            )}
            {step.label}
          </li>
        ))}
      </ol>
      <Button variant="ghost" size="icon-sm" aria-label="Dismiss upload receipt" onClick={onDismiss}>
        <X className="size-3.5" />
      </Button>
    </section>
  )
}

export function ProcessingState({
  fileName,
  label,
  progress,
  onCancel,
  cancelling,
}: {
  fileName: string
  label: string
  progress?: UploadProgress | null
  onCancel?: () => void
  cancelling?: boolean
}) {
  const pct = progress && progress.totalBytes > 0 ? Math.round((progress.loadedBytes / progress.totalBytes) * 100) : null
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-muted/20 text-center">
      <Loader2 className="size-8 animate-spin text-muted-foreground" strokeWidth={1.5} />
      <div>
        <p className="max-w-md truncate text-sm font-medium text-foreground">{fileName}</p>
        <p className="mt-1 text-xs text-muted-foreground">{label}</p>
      </div>
      {pct !== null && (
        <div className="w-64">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatBytes(progress!.loadedBytes)} / {formatBytes(progress!.totalBytes)} ({pct}%)
          </p>
        </div>
      )}
      {onCancel && (
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onCancel} disabled={cancelling}>
          <X className="size-3.5" />
          {cancelling ? "Cancelling…" : "Cancel upload"}
        </Button>
      )}
    </div>
  )
}

/**
 * The portal note that belongs to the client's current request for changes, or null.
 *
 * `clientFeedback` is never cleared. Only a portal Request changes writes it, together with `clientReviewedAt`. A /r/
 * decision and the "Reopen after new feedback" switch set `clientReview` alone (API `TaskRepository.settleGuestClientReview`),
 * and a new send or a new cut clears `clientReviewedAt` (`casSendToClient`, `revokeClientExposure`). So a note with no
 * review time is an earlier round's, and printing it would show an old request as the current one (PLAN-REVIEW #3).
 *
 * Known limit, not fixable from the task alone: a portal Approve writes `clientReviewedAt` too
 * (`casApproveByClient`), so a /r/ Request changes later in the same round keeps the Approve's time and whatever note an
 * earlier round left; and on a closed task the portal stores a new note but keeps the old review time (R1). The task
 * carries nothing that tells these apart from a fresh portal request — that needs the API.
 */
export function currentPortalNote(
  task: Pick<TaskResponse, "clientReview" | "clientFeedback" | "clientReviewedAt">
): string | null {
  if (task.clientReview !== "CHANGES" || task.clientReviewedAt == null) return null
  // Stored HTML-escaped (PortalTextSanitizer): show the client's "&", not "&amp;".
  return decodePortalText(task.clientFeedback)?.trim() || null
}

const S = TASK_STATUS_LABELS
/**
 * Assigned, in both spellings. A reassigned task keeps the client's mark (API `casAssign` writes Nhận task and leaves
 * `clientReview`), but Start comes first there (Table C), and with “Move to review when a cut is ready” on an upload
 * before Start moves the task to Overdue and tells the managers (E1). So the banner gives it no "Next: upload…" line.
 */
const NOT_STARTED: ReadonlySet<string> = new Set(["Nhận task", "Đã nhận task"])
const C1_SWITCH = "“Move to review when a cut is ready”"
const T3_SWITCH = "“Submit revised versions automatically”"
const T3_WHO = "you are the task's Editor, or an Owner or Supervisor of this folder"

/**
 * What a new version does to a task the client asked to change, once it is ready — the copy behind the banner's (?).
 * Each sentence holds for every switch combination; it branches on the status only, which the page has. Source: API
 * `review/service/impl/TaskSyncServiceImpl.java` — V7 `revokeClientLinkOnNewCut` (always on), then the C1 table
 * `applyReadyTable` and T3 `autoSubmitRevisedVersion` / `t3SkipReason`; links in `review/util/ClientLinkRevoker.java`.
 */
export function afterUploadHelp(task: Pick<TaskResponse, "status" | "assigneeId" | "isArchived">): string[] {
  // R1: a closed task is never moved, and only the links that show the uploaded output are taken back. (The banner
  // gives a closed task no Next line, so no (?) either; this keeps the function true for any task it is given.)
  if (isClosedTask(task)) {
    return [
      "When the new version is ready, any link that shows this output stops working.",
      `${S["Hoàn tất"]} or ${S["Đã huỷ"]} tasks don't move.`,
    ]
  }
  // V7: an open task carrying the client's mark is "with the client": its client link goes, whatever the switches.
  const revoked = "When the new version is ready, the client's current link stops working."
  const status = task.status
  // "Đã nhận task" is the legacy spelling of Assigned: still read, never written.
  const label = status === "Đã nhận task" ? S["Nhận task"] : isKnownTaskStatus(status) ? S[status] : null
  const stays = `Otherwise it stays in ${label}.`
  switch (status) {
    // V7 + T3 (decision 2026-10-03): the client round's fix goes on to A7 when T3 may act for the uploader, else A2.
    case "Đã nhận feedback (khách)":
      return [
        revoked,
        `The task then moves to ${S["Đã sửa feedback (khách)"]} if ${T3_SWITCH} is on and ${T3_WHO}. Otherwise it moves to ${S["Đã nộp video (nội bộ)"]}.`,
      ]
    // V7: the rest of the client group goes back to internal review, with no switch.
    case "Đã gửi video (khách)":
    case "Đã sửa feedback (khách)":
      return [revoked, `The task then moves to ${S["Đã nộp video (nội bộ)"]}.`]
    // Outside the client group V7 only clears the mark; C1 (V1) decides the move.
    case "Revision":
    case "Đang thực hiện":
    case "Đã sửa feedback (nội bộ)":
      return [revoked, `The task moves to ${S["Đã nộp video (nội bộ)"]} only when ${C1_SWITCH} is on. ${stays}`]
    // E1 (C1): a cut before Start.
    case "Nhận task":
    case "Đã nhận task":
      return [revoked, `The task moves to ${S["Quá hạn"]} only when ${C1_SWITCH} is on. ${stays}`]
    // The internal fix round: T3 or nothing.
    case "Đang sửa feedback (nội bộ)":
      return [
        revoked,
        `The task moves to ${S["Đã sửa feedback (nội bộ)"]} if ${T3_SWITCH} is on and ${T3_WHO}. ${stays}`,
      ]
    // A2 (already there), Overdue (E1b keeps it), Waiting to assign (no edge starts there).
    case "Đã nộp video (nội bộ)":
    case "Quá hạn":
    case "Đang đợi giao":
      return [revoked, `The task stays in ${label}.`]
    default:
      return [revoked]
  }
}

/**
 * The client's latest verdict on the delivery. `clientReview` is set by both client channels — the portal's
 * approve / request-changes (which also stores the typed `clientFeedback` and `clientReviewedAt`) and the /r/ review
 * link (which sets `clientReview` only; its notes arrive as client comments on the version). A new cut clears a live
 * verdict (V7), but a /r/ decision leaves an earlier round's portal note in place — so the note is printed only through
 * {@link currentPortalNote}. A Completed or Cancelled task (or an archived one) gets no "Next: upload…" line: nothing
 * an upload does moves it (R1), and its next step is a manager's, not a new version. Neither does an Assigned task: its
 * next step is Start, and an upload before Start can move it to Overdue (see {@link NOT_STARTED}).
 */
export function ClientReviewBanner({
  task,
  canUpload,
  compact = false,
  onShowOpenFeedback,
}: {
  task: TaskResponse
  canUpload: boolean
  /** A slim strip above the player (the full-screen task view) instead of a card. */
  compact?: boolean
  /**
   * Shows the review panel's Open feedback list (PLAN WP2.A): the client's notes on every version, with the portal
   * note first. Given, the request links there instead of pointing at the comment filter.
   */
  onShowOpenFeedback?: () => void
}) {
  const when = task.clientReviewedAt ? formatDateLabel(task.clientReviewedAt) : null
  const box = compact ? "rounded-lg px-3 py-2" : "rounded-xl px-4 py-3"

  if (task.clientReview === "CHANGES") {
    const note = currentPortalNote(task)
    return (
      <div className={cn("flex gap-3 border border-amber-500/30 bg-amber-500/5", box)}>
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium text-foreground">
            Client requested changes{when && <span className="font-normal text-muted-foreground"> · {when}</span>}
          </p>
          <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">
            {note ??
              (onShowOpenFeedback
                ? "Their notes are in the comments."
                : "Their notes are in the comments. Filter by Client to see them.")}
          </p>
          {onShowOpenFeedback && (
            <Button variant="link" size="xs" className="h-auto self-start px-0 py-0.5" onClick={onShowOpenFeedback}>
              <ListTodo aria-hidden="true" />
              See open feedback
            </Button>
          )}
          {canUpload && !isClosedTask(task) && !NOT_STARTED.has(task.status) && (
            <div className="flex items-center gap-1.5">
              <p className="text-xs text-muted-foreground">Next: upload a new version with the fixes.</p>
              <HelpTip topic="what happens after you upload" content={afterUploadHelp(task)} />
            </div>
          )}
        </div>
      </div>
    )
  }
  if (task.clientReview === "APPROVED") {
    return (
      <div className={cn("flex items-center gap-3 border border-emerald-500/30 bg-emerald-500/5", box)}>
        <Check className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <p className="text-sm font-medium text-foreground">
          Client approved this delivery{when && <span className="font-normal text-muted-foreground"> · {when}</span>}
        </p>
      </div>
    )
  }
  if (task.clientReview === "AWAITING") {
    return (
      <div className={cn("flex items-center gap-3 border border-sky-500/30 bg-sky-500/5", box)}>
        <Clock className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <p className="text-sm text-foreground">Sent to the client — waiting for their review.</p>
      </div>
    )
  }
  return null
}

/**
 * VX-R02 — the agency's download rule, said plainly on the task it applies to. Under "Manual access" it is also the
 * switch: whoever may send this task to the client may open its download.
 */
export function ClientDownloadRow({
  policy,
  granted,
  canChange,
  onChange,
}: {
  policy: ClientDownloadPolicy
  granted: boolean
  canChange: boolean
  onChange: (granted: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const helpId = useId()
  // The face says the rule in a word (the state); the sentence behind it waits in the (?).
  if (policy !== "MANUAL") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Download className="size-3.5" />
        {policy === "ALWAYS" ? "Client downloads · Always" : "Client downloads · After approval"}
        <HelpTip
          topic="Client downloads"
          content={
            policy === "ALWAYS"
              ? "Your agency lets clients download anything they can see."
              : "Your agency lets clients download a deliverable once they approve it."
          }
        />
      </p>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <Download className="size-3.5" />
            Client downloads
          </span>
          <HelpTip
            topic="Client downloads"
            content={["Your agency grants downloads per task.", "Open — the client can download the deliverable."]}
            descriptionId={helpId}
          />
        </div>
        <span className="text-xs text-muted-foreground">{granted ? "Open for this task" : "Closed"}</span>
      </div>
      <Switch
        checked={granted}
        disabled={!canChange || busy}
        aria-label="Allow this client to download"
        aria-describedby={helpId}
        onCheckedChange={(next: boolean | undefined) => {
          setBusy(true)
          void onChange(next === true).finally(() => setBusy(false))
        }}
      />
    </div>
  )
}

/** The /r/ link the client reviews on — shown right after approve & send, and on demand from "Client link". */
/** The agency's download rule for this task, in the words of the Client downloads row. */
export function downloadRuleInWords(policy: ClientDownloadPolicy, granted: boolean) {
  if (policy === "ALWAYS") return "Always"
  if (policy === "AFTER_APPROVAL") return "After approval"
  return granted ? "Open for this task" : "Closed"
}

/** What the client gets through this link, read out of what the server said about it. */
export interface ClientLinkSummary {
  /** "V3 · latest". Links follow the head, so this is the cut they see today. */
  version: string | null
  /** The agency's rule for this task, in words. Null while it's being read. */
  downloads: string | null
  /** The contacts invited to this task, when this person may see them. */
  invites: { id: string; name: string; opened: boolean }[] | null
  /** Offered when nobody is invited yet and this person can invite. */
  onInvite?: () => void
}

function clientLinkState(share: ReviewShareLinkResponse) {
  if (share.revokedAt) return "Revoked"
  if (share.expiresAt && new Date(share.expiresAt) < new Date()) return "Expired"
  const expiry = share.expiresAt
    ? ` until ${new Date(share.expiresAt).toLocaleDateString([], { day: "numeric", month: "short" })}`
    : ""
  const views = share.viewCount > 0 ? ` · opened ${share.viewCount} ${share.viewCount === 1 ? "time" : "times"}` : ""
  return `Live${expiry}${views}`
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-foreground">{children}</dd>
    </>
  )
}

export function ClientLinkDialog({
  link,
  summary,
  onClose,
  onShareChange,
}: {
  link: { share: ReviewShareLinkResponse; justSent: boolean } | null
  summary?: ClientLinkSummary
  onClose: () => void
  onShareChange: (share: ReviewShareLinkResponse) => void
}) {
  const [copied, setCopied] = useState(false)
  const [password, setPassword] = useState("")
  // The link field is what opening this dialog is for — focus it first, as before the (?) joined the header. A touch
  // open keeps Base UI's default (the popup itself).
  const linkInput = useRef<HTMLInputElement>(null)
  const [savingPassword, setSavingPassword] = useState(false)

  async function savePassword(next: string) {
    if (!link) return
    setSavingPassword(true)
    try {
      const { data } = await setReviewSharePassword(link.share.id, next)
      onShareChange(data)
      setPassword("")
      toast.add({ type: "success", title: next ? "Password set" : "Password removed" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't change the password",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setSavingPassword(false)
    }
  }

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.share.url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.add({ type: "error", title: "Couldn't copy the link", description: "Select it and copy it manually." })
    }
  }

  const linkHelp = link?.justSent
    ? [
        "Client contacts invited to this task get a message with their own link.",
        "Share this one with anyone else who reviews.",
      ]
    : ["The link your client uses to watch, comment on and approve this delivery."]

  return (
    <Dialog open={link !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg" initialFocus={(openType) => (openType === "touch" ? true : linkInput.current)}>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>{link?.justSent ? "Sent to the client" : "Client review link"}</DialogTitle>
            <HelpTip topic="Client review link" content={linkHelp} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{linkHelp.join(" ")}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <input
            ref={linkInput}
            readOnly
            value={link?.share.url ?? ""}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Client review link"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-muted/40 px-3 font-mono text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void copy()}>
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>

        {link && summary && (
          <dl aria-label="What the client gets" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-lg bg-muted/40 px-3 py-2.5 text-sm">
            <SummaryRow label="Link">{clientLinkState(link.share)}</SummaryRow>
            {summary.version && (
              <SummaryRow label="Version">{link.share.showAllVersions ? "Every version" : summary.version}</SummaryRow>
            )}
            <SummaryRow label="Comments">{link.share.allowComments ? "On" : "Off"}</SummaryRow>
            {summary.downloads && <SummaryRow label="Downloads">{summary.downloads}</SummaryRow>}
            {summary.invites && (
              <SummaryRow label="People">
                {summary.invites.length > 0 ? (
                  summary.invites.map((invite) => `${invite.name}${invite.opened ? " (opened)" : ""}`).join(", ")
                ) : (
                  <span className="text-muted-foreground">
                    No one invited yet.
                    {summary.onInvite && (
                      <>
                        {" "}
                        <button type="button" onClick={summary.onInvite} className="font-medium text-foreground hover:underline">
                          Invite client
                        </button>
                      </>
                    )}
                  </span>
                )}
              </SummaryRow>
            )}
          </dl>
        )}

        {/* VX-R08 — a password for this link. A brand that requires one keeps its links shut until this is set. */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="client-link-password" className="text-xs font-medium text-muted-foreground">
            {link?.share.hasPassword ? "Password · set" : "Password · none"}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="client-link-password"
              type="text"
              value={password}
              maxLength={72}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={link?.share.hasPassword ? "Type a new password to replace it" : "4–72 characters"}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={savingPassword || password.trim().length < 4}
              onClick={() => void savePassword(password.trim())}
            >
              {link?.share.hasPassword ? "Replace" : "Set"}
            </Button>
            {link?.share.hasPassword && (
              <Button variant="ghost" size="sm" disabled={savingPassword} onClick={() => void savePassword("")}>
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Send it separately from the link. Changing or removing it signs out everyone who unlocked before.
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => link && window.open(link.share.url, "_blank", "noopener,noreferrer")}>
            Open link
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function FailedState({
  fileName,
  errorMessage,
  canUpload,
  onRetry,
}: {
  fileName: string
  errorMessage: string | null
  canUpload: boolean
  onRetry: () => void
}) {
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 text-center">
      <AlertTriangle className="size-8 text-destructive" strokeWidth={1.5} />
      <div>
        <p className="max-w-md truncate text-sm font-medium text-foreground">{fileName}</p>
        <p className="mt-1 text-xs text-destructive">{errorMessage ?? "This upload failed."}</p>
      </div>
      {canUpload && (
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onRetry}>
          <Upload className="size-3.5" />
          Upload again
        </Button>
      )}
    </div>
  )
}
