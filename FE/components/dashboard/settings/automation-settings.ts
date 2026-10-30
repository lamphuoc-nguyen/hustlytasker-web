import type { ClientDownloadPolicy, UpdateWorkspaceSettingsRequest, WorkspaceSettingsResponse } from "@/lib/api"
import { TASK_STATUS_LABELS } from "@/lib/constants/task"

/**
 * Status automation v2 (spec 7.1-7.4) — the pure rules behind Agency settings → Media & workflow: the editable draft,
 * what a save sends, when T2 is greyed out, the T5 day counts, and the English names the audit log shows for a
 * `workspace.setting_changed` row. Kept out of the component so they can be tested on their own.
 */

/** T5's day counts are whole numbers in this range (backend error 1520 otherwise). */
export const IDLE_DAYS_MIN = 1
export const IDLE_DAYS_MAX = 30

/** The on/off switches of the Media & workflow screen: C1-C3, T1-T3, T5 and T5's three kinds of wait. */
export const AUTOMATION_SWITCH_KEYS = [
  "moveToReviewWhenReady",
  "moveOnClientChanges",
  "markOverdueAndRemind",
  "advanceParentOnOutputsApproved",
  "reopenAfterClientFeedback",
  "autoSubmitRevisedVersions",
  "remindWhenIdle",
  "idleManagerReviewEnabled",
  "idleEditorFixEnabled",
  "idleClientEnabled",
] as const satisfies readonly (keyof WorkspaceSettingsResponse & keyof UpdateWorkspaceSettingsRequest)[]

export type AutomationSwitchKey = (typeof AUTOMATION_SWITCH_KEYS)[number]

export const IDLE_DAYS_KEYS = [
  "idleManagerReviewDays",
  "idleEditorFixDays",
  "idleClientDays",
] as const satisfies readonly (keyof WorkspaceSettingsResponse & keyof UpdateWorkspaceSettingsRequest)[]

export type IdleDaysKey = (typeof IDLE_DAYS_KEYS)[number]

/** The screen's unsaved state. Day counts stay as typed text, so a half-typed value never jumps under the cursor. */
export type AutomationDraft = Record<AutomationSwitchKey, boolean> & Record<IdleDaysKey, string>

export function automationDraftFrom(settings: WorkspaceSettingsResponse): AutomationDraft {
  const draft = {} as AutomationDraft
  for (const key of AUTOMATION_SWITCH_KEYS) draft[key] = settings[key]
  for (const key of IDLE_DAYS_KEYS) draft[key] = String(settings[key])
  return draft
}

/** A day count as typed: a whole number from 1 to 30, or null when it isn't one. */
export function parseIdleDays(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const days = Number(trimmed)
  return days >= IDLE_DAYS_MIN && days <= IDLE_DAYS_MAX ? days : null
}

/** What to say under a day count that can't be saved, or null when it can. */
export function idleDaysError(text: string): string | null {
  return parseIdleDays(text) === null ? `Enter a whole number of days from ${IDLE_DAYS_MIN} to ${IDLE_DAYS_MAX}.` : null
}

/**
 * A day count tidied when the field loses focus: rounded to a whole number and pulled into 1-30. Text that isn't a
 * number at all (or nothing) goes back to `fallback`, the saved count.
 */
export function clampIdleDays(text: string, fallback: number): string {
  const trimmed = text.trim()
  const value = Number(trimmed)
  if (trimmed === "" || !Number.isFinite(value)) return String(fallback)
  return String(Math.min(IDLE_DAYS_MAX, Math.max(IDLE_DAYS_MIN, Math.round(value))))
}

/** Anything on the screen differs from what is saved (a day count that isn't valid counts as a change). */
export function automationDirty(saved: WorkspaceSettingsResponse, draft: AutomationDraft): boolean {
  return (
    AUTOMATION_SWITCH_KEYS.some((key) => draft[key] !== saved[key]) ||
    IDLE_DAYS_KEYS.some((key) => parseIdleDays(draft[key]) !== saved[key])
  )
}

/** Every day count on the screen can be saved. */
export function automationValid(draft: AutomationDraft): boolean {
  return IDLE_DAYS_KEYS.every((key) => parseIdleDays(draft[key]) !== null)
}

/**
 * The PATCH for one Save changes: only the settings the admin changed, so a save never puts back a value another admin
 * saved meanwhile. Null while a day count can't be saved — the backend would refuse the whole save (1520).
 */
export function automationChanges(
  saved: WorkspaceSettingsResponse,
  draft: AutomationDraft,
): UpdateWorkspaceSettingsRequest | null {
  if (!automationValid(draft)) return null
  const changes: UpdateWorkspaceSettingsRequest = {}
  for (const key of AUTOMATION_SWITCH_KEYS) {
    if (draft[key] !== saved[key]) changes[key] = draft[key]
  }
  for (const key of IDLE_DAYS_KEYS) {
    const days = parseIdleDays(draft[key])
    if (days !== null && days !== saved[key]) changes[key] = days
  }
  return changes
}

/**
 * T2 needs C2. `greyed`: C2 is off on the screen, so T2 can't be switched. `inactive`: T2 is on but does nothing — as
 * saved, the server's effective flag says so; once either switch is edited, the draft decides.
 */
export function reopenAfterFeedbackState(
  saved: WorkspaceSettingsResponse,
  draft: AutomationDraft,
): { greyed: boolean; inactive: boolean } {
  const greyed = !draft.moveOnClientChanges
  const asSaved =
    draft.moveOnClientChanges === saved.moveOnClientChanges &&
    draft.reopenAfterClientFeedback === saved.reopenAfterClientFeedback
  const effective = asSaved
    ? saved.reopenAfterClientFeedbackEffective
    : draft.reopenAfterClientFeedback && draft.moveOnClientChanges
  return { greyed, inactive: draft.reopenAfterClientFeedback && !effective }
}

const S = TASK_STATUS_LABELS

/** T5's three kinds of wait, in the spec's order (7.3). */
export const IDLE_WAITS: {
  enabledKey: AutomationSwitchKey
  daysKey: IdleDaysKey
  title: string
  description: string
}[] = [
  {
    enabledKey: "idleManagerReviewEnabled",
    daysKey: "idleManagerReviewDays",
    title: "Waiting for manager review",
    description: `Reminds the manager when a task sits in ${S["Đã nộp video (nội bộ)"]}, ${S["Đã sửa feedback (nội bộ)"]} or ${S["Đã sửa feedback (khách)"]} — or in ${S["Đã gửi video (khách)"]} after the client answered.`,
  },
  {
    enabledKey: "idleEditorFixEnabled",
    daysKey: "idleEditorFixDays",
    title: "Waiting for editor to fix",
    description: `Reminds the editor when a task sits in ${S["Đang sửa feedback (nội bộ)"]} or ${S["Đã nhận feedback (khách)"]}.`,
  },
  {
    enabledKey: "idleClientEnabled",
    daysKey: "idleClientDays",
    title: "Waiting for client",
    description: `Reminds the manager to chase the client when a task sits in ${S["Đã gửi video (khách)"]}.`,
  },
]

/** A kind of wait can't be switched while T5 is off; its day count also waits for its own switch. */
export function idleWaitState(
  draft: AutomationDraft,
  wait: { enabledKey: AutomationSwitchKey },
): { switchDisabled: boolean; daysDisabled: boolean } {
  const off = !draft.remindWhenIdle
  return { switchDisabled: off, daysDisabled: off || !draft[wait.enabledKey] }
}

// ─── Audit log: `workspace.setting_changed` ───

/** English name of every setting the backend audits (WorkspaceSettingsServiceImpl.SETTINGS). */
export const WORKSPACE_SETTING_NAMES: Readonly<Record<string, string>> = {
  extendedEditorPermissions: "Extended editor permissions",
  // Stored as "supervisor review every round", shown (and named) the other way round — see Team permissions.
  supervisorReviewEveryRound: "Direct to client after first review",
  clientDownloadPolicy: "Client downloads",
  moveToReviewWhenReady: "Move to review when a cut is ready",
  moveOnClientChanges: "Move task when the client requests changes",
  markOverdueAndRemind: "Mark overdue and remind before deadline",
  advanceParentOnOutputsApproved: "Advance parent after all outputs approved",
  reopenAfterClientFeedback: "Reopen after new feedback",
  autoSubmitRevisedVersions: "Submit revised versions automatically",
  lockStatusForEditors: "Lock task status for editors",
  requireStartToView: "Require Start before editors see a task",
  remindWhenIdle: "Remind when a task sits still",
  idleManagerReviewEnabled: "Reminder · Waiting for manager review",
  idleManagerReviewDays: "Reminder · Waiting for manager review, days",
  idleEditorFixEnabled: "Reminder · Waiting for editor to fix",
  idleEditorFixDays: "Reminder · Waiting for editor to fix, days",
  idleClientEnabled: "Reminder · Waiting for client",
  idleClientDays: "Reminder · Waiting for client, days",
  // Payroll round E2 — General › Payroll.
  monthlyRankCountsAdjustments: "Count adjustments in the Monthly rank",
}

const DOWNLOAD_POLICY_LABELS: Record<ClientDownloadPolicy, string> = {
  ALWAYS: "Always allow",
  AFTER_APPROVAL: "After approval",
  MANUAL: "Manual access",
}

/** Settings whose stored value is the opposite of the switch people see. */
const INVERTED_SETTINGS = new Set(["supervisorReviewEveryRound"])

function settingName(setting: string): string {
  const known = WORKSPACE_SETTING_NAMES[setting]
  if (known) return known
  // Newer than this map: "someSetting" → "Some setting".
  const words = setting.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function settingValue(setting: string, value: unknown): string {
  if (typeof value === "boolean") return (INVERTED_SETTINGS.has(setting) ? !value : value) ? "On" : "Off"
  if (typeof value === "number") return `${value} ${value === 1 ? "day" : "days"}`
  if (typeof value === "string" && value in DOWNLOAD_POLICY_LABELS) {
    return DOWNLOAD_POLICY_LABELS[value as ClientDownloadPolicy]
  }
  if (value === null || value === undefined) return "Not set"
  return String(value)
}

function parseAuditData(json: string | null): { setting?: unknown; value?: unknown } | null {
  if (!json) return null
  try {
    const data: unknown = JSON.parse(json)
    return data && typeof data === "object" ? (data as { setting?: unknown; value?: unknown }) : null
  } catch {
    return null
  }
}

/**
 * One `workspace.setting_changed` row in words: which setting, from what, to what. The backend writes
 * `{"switch": "C1", "setting": "moveToReviewWhenReady", "value": false}` before and `… true` after. Null when the row
 * doesn't carry that (an older or redacted row).
 */
export function describeSettingChange(
  beforeData: string | null,
  afterData: string | null,
): { setting: string; from: string; to: string } | null {
  const before = parseAuditData(beforeData)
  const after = parseAuditData(afterData)
  const key = typeof after?.setting === "string" ? after.setting : typeof before?.setting === "string" ? before.setting : null
  if (!key || !after || !("value" in after)) return null
  return {
    setting: settingName(key),
    from: before && "value" in before ? settingValue(key, before.value) : "Not set",
    to: settingValue(key, after.value),
  }
}
