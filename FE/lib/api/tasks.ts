/**
 * taskService — typed wrappers around every /api/v1/tasks and
 * /api/v1/workspaces/{id}/tasks endpoint (task lifecycle + marketplace).
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  AssignTaskRequest,
  CreateTaskBatchRequest,
  CreateTaskRequest,
  GetTasksParams,
  PageResponse,
  TaskBatchResultResponse,
  TaskListItemResponse,
  TaskResponse,
  UpdateTaskRequest,
  UpdateTaskStatusRequest,
} from "./types";

function queryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params) as [string, string | number | undefined][]) {
    if (value !== undefined) search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

/** Create a single Task in a Workspace. Requires ADMIN+. */
export async function createTask(
  workspaceId: string,
  payload: CreateTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Create many Tasks at once (Velox batch). Requires ADMIN+. */
export async function createTaskBatch(
  workspaceId: string,
  payload: CreateTaskBatchRequest,
): Promise<ApiResponse<TaskBatchResultResponse>> {
  return apiFetch<TaskBatchResultResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/batch`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** List a Workspace's Tasks, paginated and optionally filtered. Requires MEMBER+. */
export async function getTasks(
  workspaceId: string,
  params: GetTasksParams = {},
): Promise<ApiResponse<PageResponse<TaskListItemResponse>>> {
  return apiFetch<PageResponse<TaskListItemResponse>>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks${queryString(params)}`,
  );
}

/** List a Workspace's cancelled Tasks, paginated. Requires ADMIN+. */
export async function getCancelledTasks(
  workspaceId: string,
  params: { page?: number; size?: number; sort?: string } = {},
): Promise<ApiResponse<PageResponse<TaskListItemResponse>>> {
  return apiFetch<PageResponse<TaskListItemResponse>>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/cancelled${queryString(params)}`,
  );
}

/** Get full detail for one Task. Requires MEMBER+ of the owning Workspace. */
export async function getTask(taskId: string): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}`);
}

/**
 * Update Task fields (title/deadline/pricing/notes/...) — does NOT change
 * status or assignee, those have dedicated endpoints. Requires ADMIN+.
 */
export async function updateTask(
  taskId: string,
  payload: UpdateTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Assign a Task to an editor. Requires ADMIN+. */
export async function assignTask(
  taskId: string,
  payload: AssignTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/assignee`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Unassign a Task (revoke). Requires ADMIN+. */
export async function unassignTask(
  taskId: string,
  version: number,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/assignee${queryString({ version })}`,
    { method: "DELETE" },
  );
}

/** Change a Task's status (guarded by role + valid-transition rules server-side). */
export async function updateTaskStatus(
  taskId: string,
  payload: UpdateTaskStatusRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/status`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Restore a cancelled Task — status is derived from assignee, not chosen by the caller. */
export async function restoreCancelledTask(
  taskId: string,
  version: number,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/restore${queryString({ version })}`,
    { method: "POST" },
  );
}

// ─── Marketplace (F05) ──────────────────────────────────────────────────────

/** List Tasks waiting to be claimed on the marketplace. Empty (not an error) when it's closed. */
export async function getMarketplaceTasks(
  workspaceId: string,
  params: { page?: number; size?: number; sort?: string } = {},
): Promise<ApiResponse<PageResponse<TaskListItemResponse>>> {
  return apiFetch<PageResponse<TaskListItemResponse>>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/marketplace/tasks${queryString(params)}`,
  );
}

/** Self-claim a waiting Task from the marketplace. Requires MEMBER+, CAS version. */
export async function claimTask(
  taskId: string,
  version: number,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/claim`, {
    method: "POST",
    body: JSON.stringify({ version }),
  });
}

/** Return a claimed Task back to the marketplace (within 10 minutes of claiming). */
export async function returnTask(
  taskId: string,
  version: number,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/return`, {
    method: "POST",
    body: JSON.stringify({ version }),
  });
}
