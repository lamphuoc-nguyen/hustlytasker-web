import type { AgencyNotificationCell, AgencyNotificationEvent } from "@/lib/api"

/**
 * VX-E18 + status automation v2 (W5-A) — the rows of the agency notification matrix, in the order people think about
 * them, and which cells a save may touch. Pure, so the panel's rules can be tested on their own.
 */

export interface MatrixRow {
  event: AgencyNotificationEvent
  label: string
  group: string
  /** A short line under the label, e.g. which automation switch decides whether it is sent at all. */
  hint?: string
  /** Always on (required by the workflow): shown, never switched. */
  locked: boolean
}

/** Labels and grouping for every event the backend lists. `locked` comes from the cells, not from here. */
const EVENT_ROWS: Omit<MatrixRow, "locked">[] = [
  { event: "TASK_ASSIGNED", label: "Task assigned", group: "Assignment" },
  { event: "TASK_STARTED", label: "Editor started the task", group: "Assignment" },
  { event: "VERSION_READY", label: "Version ready for review", group: "Versions" },
  { event: "VERSION_FAILED", label: "Version failed processing", group: "Versions", hint: "The uploader must upload it again." },
  { event: "INTERNAL_REVIEW_REQUESTED", label: "Internal review requested", group: "Internal approvals" },
  { event: "INTERNAL_CHANGES_REQUESTED", label: "Internal changes requested", group: "Internal approvals" },
  {
    event: "SUBMITTED_WITHOUT_START",
    label: "Cut submitted before Start or while overdue",
    group: "Internal approvals",
    hint: "Sent while “Move to review when a cut is ready” is on. A manager decides the next step.",
  },
  { event: "CLIENT_APPROVAL_REQUESTED", label: "Client approval requested", group: "Client approvals" },
  {
    event: "CLIENT_FEEDBACK_RECEIVED",
    label: "Client feedback received",
    group: "Client approvals",
    hint: "Approvals, change requests and comments from the client.",
  },
  {
    event: "CLIENT_LINK_REVOKED",
    label: "New cut took back the client link",
    group: "Client approvals",
    hint: "A manager must send it to the client again.",
  },
  {
    event: "DEADLINE_REMINDER",
    label: "Deadline in 24 hours or 1 hour",
    group: "Deadlines and reminders",
    hint: "Sent while “Mark overdue and remind before deadline” is on.",
  },
  {
    event: "TASK_OVERDUE",
    label: "Task overdue",
    group: "Deadlines and reminders",
    hint: "Sent while “Mark overdue and remind before deadline” is on.",
  },
  {
    event: "TASK_IDLE_REMINDER",
    label: "Task sitting still",
    group: "Deadlines and reminders",
    hint: "Sent while “Remind when a task sits still” is on.",
  },
  { event: "TASK_COMPLETED", label: "Task completed", group: "Delivery" },
]

function humanize(event: string): string {
  const words = event.toLowerCase().replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * The rows to show: every event the backend sent, in the order above. An event newer than this list still shows, at
 * the end under "Other", so a new notice never silently disappears from the settings.
 */
export function matrixRows(cells: AgencyNotificationCell[]): MatrixRow[] {
  const locked = new Map<string, boolean>()
  for (const c of cells) locked.set(c.event, (locked.get(c.event) ?? false) || c.locked === true)
  const known = EVENT_ROWS.filter((r) => locked.has(r.event)).map((r) => ({ ...r, locked: locked.get(r.event)! }))
  const listed = new Set<string>(EVENT_ROWS.map((r) => r.event))
  const extra = [...locked.keys()]
    .filter((event) => !listed.has(event))
    .map((event) => ({
      event: event as AgencyNotificationEvent,
      label: humanize(event),
      group: "Other",
      locked: locked.get(event)!,
    }))
  return [...known, ...extra]
}

/** Cells an admin can switch: a send exists and the row isn't locked. Only these ever go into a save. */
export function switchableCells(cells: AgencyNotificationCell[]): AgencyNotificationCell[] {
  return cells.filter((c) => c.available && !c.locked)
}
