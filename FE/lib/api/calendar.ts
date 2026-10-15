import { apiFetch } from "./client"
import type { TaskKind } from "./types"
import type { ViewLocation } from "./view-scope"

/** Deliberately contains no pricing, wages or credentials. */
export interface CalendarTaskItem {
  id: string
  title: string
  kind: TaskKind
  status: string
  deadline: string
  completedAt: string | null
  assigneeId: string | null
  assigneeName: string | null
  clientId: number | null
  projectFolderId: string | null
  payrollPeriodId: string | null
}

export function getCalendarTasks(workspaceId: string, params: ViewLocation & { from?: string; to?: string; periodId?: string }) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, String(value))
  return apiFetch<{ items: CalendarTaskItem[]; truncated: boolean; limit: number }>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/calendar/tasks?${query}`,
  )
}
