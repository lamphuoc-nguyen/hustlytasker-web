import { apiFetch } from "./client"
import type { ApiResponse, GetTasksParams, PageResponse, TaskListItemResponse } from "./types"

/** Global View: the server checks each folder's membership and masks every row in its source folder. */
export function getProfileTasks(profileId: string, params: GetTasksParams = {}): Promise<ApiResponse<PageResponse<TaskListItemResponse>>> {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach(item => query.append(key, String(item)))
    else if (value !== undefined) query.set(key, String(value))
  }
  return apiFetch(`/api/v1/profiles/${encodeURIComponent(profileId)}/tasks?${query}`)
}

/** Follow real pagination; a workspace with more than one page must not disappear behind a client-side cap. */
export async function getAllProfileTasks(profileId: string, isCurrent: () => boolean = () => true) {
  const rows = new Map<string, TaskListItemResponse>()
  for (let page = 0; isCurrent(); page++) {
    const { data } = await getProfileTasks(profileId, { page, size: 200 })
    if (!isCurrent()) return []
    for (const task of data.content) rows.set(task.id, task)
    if (data.last || page + 1 >= data.totalPages) break
    if (data.content.length === 0) throw new Error("The task list changed while loading. Please refresh.")
  }
  return [...rows.values()]
}
