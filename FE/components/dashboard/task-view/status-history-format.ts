import type { TaskStatusHistoryResponse } from "@/lib/api"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"

/**
 * Spec v2 §14 — turns one status-history row (machine codes) into the words a manager reads. Staff only: these rows name
 * internal statuses, people and switches, so nothing here is ever used on a client page. Unknown codes (the backend may
 * add values without a migration) fall back to a readable form of the code instead of breaking the row.
 */

/** Statuses the API can still return that are not in TASK_STATUSES: old rows' spellings. */
const LEGACY_STATUS_LABELS: Record<string, string> = {
  "Đã nhận task": "Assigned",
  "Đã hủy": "Cancelled",
}

export function statusLabel(status: string | null | undefined): string {
  if (!status) return "—"
  if (isKnownTaskStatus(status)) return TASK_STATUS_LABELS[status]
  return LEGACY_STATUS_LABELS[status] ?? status
}

const SKIP_REASON_LABELS: Record<string, string> = {
  TASK_CLOSED: "Task closed",
  NOT_A_VALID_PREDECESSOR: "Not a valid previous step",
  LOST_OPTIMISTIC_LOCK: "Someone else changed it first",
  VERSION_TRASHED: "Version trashed",
  SWITCH_OFF: "Switch off",
  NOT_PERMITTED: "Not permitted",
  ALREADY_IN_STATE: "Already there",
  OTHER: "Other reason",
}

const TRIGGER_LABELS: Record<string, string> = {
  VIDEO_READY: "Video ready",
  CLIENT_REQUEST_CHANGES: "Client requested changes",
  CLIENT_APPROVE: "Client approved",
  CLIENT_SILENCE: "Client quiet for 30 min",
  CRON_DEADLINE: "Deadline check",
  CRON_IDLE: "Idle check",
  TIMER: "Timer",
  MANUAL: "Manual",
  DRAG: "Drag",
  BULK: "Bulk",
  AI: "AI",
  PORTAL: "Client portal",
  ROLLOVER: "New month copy",
  ASSIGNMENT: "Assignment",
  MARKETPLACE: "Marketplace",
  GUIDED_BUTTON: "Guided button",
  OTHER: "Other",
}

/** The Media & workflow switch names (spec §7) — what a manager toggles in Agency settings. */
export const SWITCH_NAMES: Record<string, string> = {
  C1: "Move to review when a cut is ready",
  C2: "Move task when the client requests changes",
  C3: "Mark overdue and remind before deadline",
  T1: "Advance parent after all outputs approved",
  T2: "Reopen after new feedback",
  T3: "Submit revised versions automatically",
  T4: "Lock task status for editors",
  T5: "Remind when a task sits still",
}

/**
 * The `reason` codes the automations store (TaskSyncServiceImpl, TaskDeadlineScheduler, ClientSendChain, the V67
 * backfill), in a manager's words. Free-text reasons (e.g. "Auto: reopened after new feedback (…)") are already English
 * and are shown as written.
 */
const REASON_LABELS: Record<string, string> = {
  moveToReviewWhenReady: "A new cut was ready",
  readyBeforeStart: "Cut uploaded before Start",
  readyWhileOverdue: "Cut uploaded while the task was overdue",
  readyWhileTrashed: "The cut was in the trash when it became ready",
  revokeClientExposureOnNewVersion: "A new cut took back the client link",
  headChangedByRestoreOrStack: "The current cut changed by a restore or a stack",
  notSentToClient: "The task was never sent to the client",
  deadlinePassed: "Deadline passed",
  deadlinePassedBeforeStart: "Deadline passed before Start",
  advanceParentOnOutputsApproved: "Every output was approved",
  sentWithEveryOutput: "Sent with every output",
  reopenAfterClientFeedback: "Reopened after new client feedback",
  autoSubmitRevisedVersions: "Revised cut submitted automatically",
}

/** A bare machine code ("readyBeforeStart"): lowerCamelCase, no spaces. */
const MACHINE_CODE = /^[a-z][A-Za-z0-9]*$/

/**
 * A row's `reason` as a manager reads it: a known code in words, "code: words" as the words, free text as written. A
 * code this screen doesn't know (or "code: ExceptionName") shows nothing rather than a machine string.
 */
export function historyReasonLabel(raw: string | null | undefined): string | null {
  const reason = raw?.trim()
  if (!reason) return null
  // A rollover copy's first row points back at its source task: "rolledOverFrom:<id>".
  if (reason.startsWith("rolledOverFrom:")) return "Copied from last month"
  if (MACHINE_CODE.test(reason)) return REASON_LABELS[reason] ?? null
  const colon = reason.indexOf(":")
  const code = colon > 0 ? reason.slice(0, colon) : ""
  if (!MACHINE_CODE.test(code)) return reason
  const words = reason.slice(colon + 1).trim()
  if (/\s/.test(words)) return words.charAt(0).toUpperCase() + words.slice(1)
  return REASON_LABELS[code] ?? null
}

/** "SOME_CODE" → "Some code": the fallback for a code this screen doesn't know yet. */
function humanizeCode(code: string): string {
  const words = code.toLowerCase().replace(/_/g, " ").trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : code
}

export function skipReasonLabel(code: string | null | undefined): string | null {
  if (!code) return null
  return SKIP_REASON_LABELS[code] ?? humanizeCode(code)
}

export function triggerLabel(code: string | null | undefined): string | null {
  if (!code) return null
  return TRIGGER_LABELS[code] ?? humanizeCode(code)
}

/** "C1 · Move to review when a cut is ready", "Always on" for the switchless safety steps, null for a manual move. */
export function switchLabel(code: string | null | undefined): string | null {
  if (!code) return null
  if (code === "ALWAYS_ON") return "Always on"
  const name = SWITCH_NAMES[code]
  return name ? `${code} · ${name}` : code
}

/** Who did it, in the §14 words: a person (name and email), the client, the system, or an AI acting for someone. */
export function actorLabel(row: Pick<TaskStatusHistoryResponse, "actorType" | "actorName" | "actorEmail">): string {
  const name = row.actorName?.trim() || null
  const email = row.actorEmail?.trim() || null
  const person = name && email && name !== email ? `${name} (${email})` : name ?? email
  switch (row.actorType) {
    case "SYSTEM":
      return "System"
    case "AI":
      return person ? `AI for ${person}` : "AI"
    case "CLIENT":
      return person ? `Client · ${person}` : "Client"
    case "USER":
      return person ?? "A team member"
    default:
      return person ?? "System"
  }
}

const VIETNAM_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

/**
 * A moment in Vietnam time (§11 "times are shown in Vietnam time"), e.g. "8 Oct 2026, 14:35". The API client already
 * turned the server's zone-less `...At` into UTC (lib/api/client.ts), so this only changes how it's written.
 */
export function formatVietnamTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return VIETNAM_TIME.format(date)
}

export interface StatusHistoryRowView {
  id: string
  /** Null on a task's first row (created straight into its status). */
  from: string | null
  to: string
  changed: boolean
  /** "Changed" or "Skipped". */
  outcome: string
  /** Only on a skipped row. */
  skipReason: string | null
  who: string
  source: string | null
  switchName: string | null
  /** "v3" when the row is about one version of a cut. */
  version: string | null
  reason: string | null
  time: string
  /** For a screen reader: the whole row as one sentence. */
  summary: string
}

export function formatStatusHistoryRow(row: TaskStatusHistoryResponse): StatusHistoryRowView {
  const changed = row.outcome !== "SKIPPED"
  const from = row.fromStatus ? statusLabel(row.fromStatus) : null
  const to = statusLabel(row.toStatus)
  const skipReason = changed ? null : skipReasonLabel(row.skipReason) ?? "No reason given"
  const who = actorLabel(row)
  const source = triggerLabel(row.trigger)
  const switchName = switchLabel(row.switchCode)
  const version = row.versionNumber != null ? `v${row.versionNumber}` : null
  const time = formatVietnamTime(row.createdAt)
  const move = from ? `${from} to ${to}` : `Created as ${to}`
  const summary = [
    changed ? `Changed: ${move}` : `Skipped: ${move} (${skipReason})`,
    `by ${who}`,
    source ? `source: ${source}` : null,
    switchName ? `switch: ${switchName}` : null,
    version ? `version ${version}` : null,
    time,
  ]
    .filter(Boolean)
    .join(", ")
  return {
    id: row.id,
    from,
    to,
    changed,
    outcome: changed ? "Changed" : "Skipped",
    skipReason,
    who,
    source,
    switchName,
    version,
    reason: historyReasonLabel(row.reason),
    time,
    summary,
  }
}
