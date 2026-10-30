import { apiFetch } from "./client"
import type { TaskKind } from "./types"
import type { ViewLocation } from "./view-scope"

/** Deliberately contains no pricing, wages or credentials. */
export interface CalendarTaskItem {
  id: string
  title: string
  kind: TaskKind
  status: string
  /** V103 — the due moment with `Z` (before: zone-less Vietnam wall time). Read through lib/deadline.ts. */
  deadline: string
  /** V103 — draw it on `deadlineDate`, as a whole day. */
  deadlineAllDay?: boolean
  deadlineTimeZone?: string | null
  deadlineDate?: string | null
  completedAt: string | null
  assigneeId: string | null
  assigneeName: string | null
  clientId: number | null
  projectFolderId: string | null
  payrollPeriodId: string | null
}

/**
 * `from`/`to` are days in `timeZone` (V103; IANA, the server defaults to the caller's own zone) — send the browser's, so
 * the window is the one on screen.
 */
export function getCalendarTasks(
  workspaceId: string,
  params: ViewLocation & { from?: string; to?: string; periodId?: string; timeZone?: string },
) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, String(value))
  return apiFetch<{ items: CalendarTaskItem[]; truncated: boolean; limit: number }>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/calendar/tasks?${query}`,
  )
}
