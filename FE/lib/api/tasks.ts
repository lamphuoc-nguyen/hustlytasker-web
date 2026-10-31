/**
 * taskService — typed wrappers around every /api/v1/tasks and
 * /api/v1/workspaces/{id}/tasks endpoint (task lifecycle + marketplace).
 */

import { notifyTaskAssigneeSet } from "@/lib/task-events";
import { apiFetch } from "./client";
import type {
  ExchangeRates,
  UpdateTaskPricingRequest,
  TaskDocumentResponse,
  ProjectProgressResponse,
  ProjectAccessResponse,
  TaskColumnsResponse,
  TaskColumnView,
  CreateTaskColumnRequest,
  DocumentRevisionResponse,
  DocumentCommentResponse,
  DocumentCommentRequest,
  DocumentCommentStatus,
  ApiResponse,
  AssignTaskRequest,
  BulkTaskAssignRequest,
  BulkTaskFolderRequest,
  BulkTaskPeriodRequest,
  ProjectFolderResponse,
  BulkTaskStatusRequest,
  BulkTaskUpdateRequest,
  TaskMediaSummaryResponse,
  CreateTaskBatchRequest,
  CreateTaskRequest,
  DuplicateTaskRequest,
  GetTasksParams,
  PageResponse,
  TaskBatchResultResponse,
  TaskListItemResponse,
  TaskResponse,
  UpdateTaskRequest,
  UpdateTaskStatusRequest,
  TaskBulkResultResponse,
  SubmitTaskRequest,
  TaskStatusHistoryResponse,
} from "./types";

function queryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params) as [string, string | number | string[] | undefined][]) {
    // Arrays repeat the key (assigneeIds=a&assigneeIds=b) — how Spring binds a List parameter.
    if (Array.isArray(value)) value.forEach((v) => search.append(key, v));
    else if (value !== undefined) search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

/** Create a single Task in a Workspace. Requires ADMIN+. */
export async function createTask(
  workspaceId: string,
  payload: CreateTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  const response = await apiFetch<TaskResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  notifyTaskAssigneeSet(workspaceId, payload.assigneeId);
  return response;
}

/**
 * "Duplicate task": a new task like `taskId`, in the same project, sub-folder and kind. Needs the same right as creating
 * a task there; copying a price or pay needs Money access too (1615).
 */
export async function duplicateTask(
  workspaceId: string,
  taskId: string,
  payload: DuplicateTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/${encodeURIComponent(taskId)}/duplicate`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Create many Tasks at once (Velox batch). Requires ADMIN+. */
export async function createTaskBatch(
  workspaceId: string,
  payload: CreateTaskBatchRequest,
): Promise<ApiResponse<TaskBatchResultResponse>> {
  const response = await apiFetch<TaskBatchResultResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/batch`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  new Set(payload.rows.map((row) => row.assigneeId)).forEach((assigneeId) => notifyTaskAssigneeSet(workspaceId, assigneeId));
  return response;
}

/**
 * List a Workspace's Tasks, paginated and optionally filtered. Requires MEMBER+. `periodId`: a payroll period id, or
 * `"none"` for the tasks without a period (absent = any period).
 */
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
/** Task Pricing: the client price in its currency and the editor's pay (VND). Requires ADMIN+. */
export async function updateTaskPricing(
  taskId: string,
  payload: UpdateTaskPricingRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/pricing`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** VND per unit of each billing currency — live, cached on the server for 30 minutes. */
export async function getExchangeRates(): Promise<ApiResponse<ExchangeRates>> {
  return apiFetch<ExchangeRates>("/api/v1/exchange-rates");
}

export async function updateTask(
  taskId: string,
  payload: UpdateTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/**
 * Moves one task to another payroll period — `updateTask` with only `payrollPeriodId` (one version step). Workspace
 * OWNER/ADMIN (1126 for an editor); the target must be an OPEN period of the task's workspace (1603 / 1604) and the
 * task's current period OPEN or none (1604); 1128 on a stale `version`. A period is never cleared.
 */
export async function setTaskPayrollPeriod(
  taskId: string,
  payrollPeriodId: string,
  version: number,
): Promise<ApiResponse<TaskResponse>> {
  return updateTask(taskId, { payrollPeriodId, version });
}

/** Assign a Task to an editor. Requires ADMIN+. */
export async function assignTask(
  taskId: string,
  payload: AssignTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  const response = await apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/assignee`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  notifyTaskAssigneeSet(response.data?.workspaceId, payload.assigneeId);
  return response;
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

/** Change many Tasks' status in one call; each task goes through the single-task rules. Requires ADMIN+. */
export async function bulkUpdateTaskStatus(
  workspaceId: string,
  payload: BulkTaskStatusRequest,
): Promise<ApiResponse<TaskBulkResultResponse>> {
  return apiFetch<TaskBulkResultResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/bulk/status`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Assign (or, with `assigneeId: null`, unassign) many Tasks in one call. Requires ADMIN+. */
export async function bulkAssignTasks(
  workspaceId: string,
  payload: BulkTaskAssignRequest,
): Promise<ApiResponse<TaskBulkResultResponse>> {
  const response = await apiFetch<TaskBulkResultResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/bulk/assign`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  notifyTaskAssigneeSet(workspaceId, payload.assigneeId);
  return response;
}

/** Edit fields on many Tasks — the project page uses it for one task's raw-footage link (merges into `resources`). */
export async function bulkUpdateTasks(
  workspaceId: string,
  payload: BulkTaskUpdateRequest,
): Promise<ApiResponse<TaskBulkResultResponse>> {
  return apiFetch<TaskBulkResultResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/bulk/update`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Files tasks into a project folder (or back to the top level) — per-row results like the other bulk routes. */
export async function bulkSetTaskFolder(
  workspaceId: string,
  payload: BulkTaskFolderRequest,
): Promise<ApiResponse<TaskBulkResultResponse>> {
  return apiFetch<TaskBulkResultResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/bulk/folder`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/**
 * Moves tasks (1..200, distinct) to one OPEN payroll period — "Move to period" on the bulk bar and "Assign period"
 * for the tasks without a period. Per-row results like the other bulk routes (row codes 1603, 1604, 1128, 1125, 400);
 * the whole request needs workspace OWNER/ADMIN. Rate limited.
 */
export async function bulkSetTaskPeriod(
  workspaceId: string,
  payload: BulkTaskPeriodRequest,
): Promise<ApiResponse<TaskBulkResultResponse>> {
  return apiFetch<TaskBulkResultResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/bulk/period`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

// ─── Project folders (Velox Folders view) ────────────────────────────────────

function foldersPath(workspaceId: string) {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/project-folders`;
}

/** `clientId` omitted = every folder in the workspace (the sidebar tree). */
export async function getProjectFolders(
  workspaceId: string,
  clientId?: number,
): Promise<ApiResponse<ProjectFolderResponse[]>> {
  const query = clientId == null ? "" : `?clientId=${clientId}`;
  return apiFetch<ProjectFolderResponse[]>(`${foldersPath(workspaceId)}${query}`);
}

export async function createProjectFolder(
  workspaceId: string,
  payload: { clientId: number; name: string },
): Promise<ApiResponse<ProjectFolderResponse>> {
  return apiFetch<ProjectFolderResponse>(foldersPath(workspaceId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function renameProjectFolder(
  workspaceId: string,
  folderId: string,
  name: string,
): Promise<ApiResponse<ProjectFolderResponse>> {
  return apiFetch<ProjectFolderResponse>(`${foldersPath(workspaceId)}/${encodeURIComponent(folderId)}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

/** Its tasks go back to the project's top level — none are deleted. */
export async function deleteProjectFolder(workspaceId: string, folderId: string): Promise<ApiResponse<void>> {
  return apiFetch<void>(`${foldersPath(workspaceId)}/${encodeURIComponent(folderId)}`, { method: "DELETE" });
}

/**
 * Ids per media-summary request. The ids travel in the query string, and 200 UUIDs (the page size) plus encoded
 * commas is ~7.8 KB — past Tomcat's default 8 KB request-header limit once cookies are added. 50 stays well clear.
 */
const MEDIA_SUMMARY_CHUNK = 50;

/**
 * Output count, latest version and poster for any number of tasks — split into parallel requests of
 * {@link MEDIA_SUMMARY_CHUNK} ids and merged. Workspace MEMBER+. Tasks with no outputs are absent.
 */
export async function getTaskMediaSummary(
  workspaceId: string,
  taskIds: string[],
): Promise<TaskMediaSummaryResponse[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < taskIds.length; i += MEDIA_SUMMARY_CHUNK) {
    chunks.push(taskIds.slice(i, i + MEDIA_SUMMARY_CHUNK));
  }
  const pages = await Promise.all(
    chunks.map((ids) =>
      apiFetch<TaskMediaSummaryResponse[]>(
        `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/media-summary${queryString({ taskIds: ids.join(",") })}`,
      ),
    ),
  );
  return pages.flatMap((page) => page.data);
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

/** Someone saved the document since this copy was read (VX-D26). */
export const TASK_DOCUMENT_CONFLICT = 1384;

/** A Document task's text. MEMBER+ of the task's workspace. */
export async function getTaskDocument(taskId: string): Promise<ApiResponse<TaskDocumentResponse>> {
  return apiFetch<TaskDocumentResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/document`);
}

/** Saves a Document task's text against the version it was read at. Admin or the current assignee. */
export async function saveTaskDocument(
  taskId: string,
  html: string,
  baseVersion: number,
): Promise<ApiResponse<TaskDocumentResponse>> {
  return apiFetch<TaskDocumentResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/document`, {
    method: "PUT",
    body: JSON.stringify({ html, baseVersion }),
  });
}

// ─── VX-E04 document review ───

const documentBase = (taskId: string) => `/api/v1/tasks/${encodeURIComponent(taskId)}/document`;

/** Newest first, without text. MEMBER+. */
export async function getDocumentVersions(taskId: string): Promise<ApiResponse<DocumentRevisionResponse[]>> {
  return apiFetch<DocumentRevisionResponse[]>(`${documentBase(taskId)}/versions`);
}

export async function getDocumentVersion(taskId: string, number: number): Promise<ApiResponse<DocumentRevisionResponse>> {
  return apiFetch<DocumentRevisionResponse>(`${documentBase(taskId)}/versions/${number}`);
}

/** Freezes the saved text as the next version (unchanged text returns the latest). Admin or the assignee. */
export async function createDocumentVersion(taskId: string): Promise<ApiResponse<DocumentRevisionResponse>> {
  return apiFetch<DocumentRevisionResponse>(`${documentBase(taskId)}/versions`, { method: "POST" });
}

export async function getDocumentComments(taskId: string): Promise<ApiResponse<DocumentCommentResponse[]>> {
  return apiFetch<DocumentCommentResponse[]>(`${documentBase(taskId)}/comments`);
}

export async function addDocumentComment(
  taskId: string,
  payload: DocumentCommentRequest,
): Promise<ApiResponse<DocumentCommentResponse>> {
  return apiFetch<DocumentCommentResponse>(`${documentBase(taskId)}/comments`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** RESOLVED / OPEN for a comment; ACCEPTED / REJECTED for a suggestion (editors only). */
export async function setDocumentCommentStatus(
  taskId: string,
  commentId: string,
  status: DocumentCommentStatus,
): Promise<ApiResponse<DocumentCommentResponse>> {
  return apiFetch<DocumentCommentResponse>(`${documentBase(taskId)}/comments/${encodeURIComponent(commentId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function deleteDocumentComment(taskId: string, commentId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${documentBase(taskId)}/comments/${encodeURIComponent(commentId)}`, { method: "DELETE" });
}

/** VX-TASK-COLUMN-MENU-001 — a project's custom columns and their values. MEMBER+. */
export async function getTaskColumns(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<TaskColumnsResponse>> {
  return apiFetch<TaskColumnsResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${clientId}/task-columns`,
  );
}

/** Add a column. Workspace admin + agency admin; the type can't be changed afterwards. */
export async function createTaskColumn(
  workspaceId: string,
  clientId: number,
  payload: CreateTaskColumnRequest,
): Promise<ApiResponse<TaskColumnView>> {
  return apiFetch<TaskColumnView>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${clientId}/task-columns`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Rename a column, or replace a SELECT's options. */
export async function updateTaskColumn(
  workspaceId: string,
  clientId: number,
  columnId: string,
  payload: { name: string; options?: string[] },
): Promise<ApiResponse<TaskColumnView>> {
  return apiFetch<TaskColumnView>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${clientId}/task-columns/${encodeURIComponent(columnId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/** Delete a column and every value stored under it. */
export async function deleteTaskColumn(
  workspaceId: string,
  clientId: number,
  columnId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${clientId}/task-columns/${encodeURIComponent(columnId)}`,
    { method: "DELETE" },
  );
}

/** Set one task's value for one column; an empty string clears it. Workspace admin of the task. */
export async function setTaskColumnValue(
  taskId: string,
  columnId: string,
  value: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/columns/${encodeURIComponent(columnId)}`,
    { method: "PUT", body: JSON.stringify({ value }) },
  );
}

/**
 * VX-R10 — what each member of the workspace may do in this project, and (with `taskId`) on that one task. Computed by
 * the guards the endpoints enforce with, so it is a report of the server's answer, not a second opinion. ADMIN+.
 */
export async function getProjectAccess(
  workspaceId: string,
  clientId: number,
  taskId?: string | null,
): Promise<ApiResponse<ProjectAccessResponse>> {
  const query = taskId ? `?taskId=${encodeURIComponent(taskId)}` : "";
  return apiFetch<ProjectAccessResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${clientId}/access${query}`,
  );
}

/** VX-E10 — a project's progress (a brand includes its campaigns). MEMBER+. See ProjectProgressResponse for the formula. */
export async function getProjectProgress(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<ProjectProgressResponse>> {
  return apiFetch<ProjectProgressResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${clientId}/progress`,
  );
}

// ─── Status automation v2 (spec §10 guided buttons, §14 status history) ─────

/**
 * Spec v2 §10 "Start" — Assigned → In progress. The assignee only; works while switch T4 locks drag and the status menu.
 * The body is just the version (CAS): the button IS the move, so it can't be used to go anywhere else.
 */
export async function startTask(taskId: string, version: number): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/start`, {
    method: "POST",
    body: JSON.stringify({ version }),
  });
}

/**
 * Spec v2 §10 "Submit for review" — In progress / Revision / Internal feedback fixed → Submitted for review. The assignee
 * or an admin; never from Assigned or Overdue. `productLink` is optional (a cut uploaded on the review page needs none);
 * leaving it out keeps the link the task already has.
 */
export async function submitTask(
  taskId: string,
  payload: SubmitTaskRequest,
): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/submit`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Spec v2 §14 — every status change and every skipped automation of a task, oldest first. Staff only (MEMBER+). */
export async function getTaskStatusHistory(taskId: string): Promise<ApiResponse<TaskStatusHistoryResponse[]>> {
  return apiFetch<TaskStatusHistoryResponse[]>(`/api/v1/tasks/${encodeURIComponent(taskId)}/status-history`);
}

/** Changes only this task's optional property visibility; values are retained. */
export function patchTaskProperties(taskId: string, patch: { add?: string[]; remove?: string[] }) {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/properties`, {
    method: "PATCH", body: JSON.stringify(patch),
  });
}
