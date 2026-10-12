/**
 * taskCommentService — typed wrappers around every F11 Task Comment endpoint
 * (/api/v1/tasks/{id}/comments and /api/v1/comments/{id}/*).
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  AssignTaskCommentRequest,
  CreateTaskCommentRequest,
  EditTaskCommentRequest,
  MentionTargetResponse,
  StaffCommentResponse,
  TaskFeedItemResponse,
  ToggleReactionRequest,
} from "./types";

/** Full activity feed (comments + system events) for a Task, oldest first. Requires MEMBER+. */
export async function getTaskActivityFeed(
  taskId: string,
): Promise<ApiResponse<TaskFeedItemResponse[]>> {
  return apiFetch<TaskFeedItemResponse[]>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/comments`,
  );
}

/** Post a comment on a Task. `visibility` has no default — caller must choose. Requires MEMBER+. */
export async function createTaskComment(
  taskId: string,
  payload: CreateTaskCommentRequest,
): Promise<ApiResponse<StaffCommentResponse>> {
  return apiFetch<StaffCommentResponse>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/comments`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Edit a comment's body. Author only — `visibility` is immutable after creation. */
export async function editTaskComment(
  commentId: string,
  payload: EditTaskCommentRequest,
): Promise<ApiResponse<StaffCommentResponse>> {
  return apiFetch<StaffCommentResponse>(
    `/api/v1/comments/${encodeURIComponent(commentId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/** Soft-delete a comment. Author or workspace ADMIN+. */
export async function deleteTaskComment(commentId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`/api/v1/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
}

/** Toggle the caller's own reaction on a comment. Requires MEMBER+. */
export async function toggleCommentReaction(
  commentId: string,
  payload: ToggleReactionRequest,
): Promise<ApiResponse<StaffCommentResponse>> {
  return apiFetch<StaffCommentResponse>(
    `/api/v1/comments/${encodeURIComponent(commentId)}/reactions`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Assign (or unassign, with `assigneeUserId: null`) the action item of a comment. Requires MEMBER+. */
export async function assignTaskComment(
  commentId: string,
  payload: AssignTaskCommentRequest,
): Promise<ApiResponse<StaffCommentResponse>> {
  return apiFetch<StaffCommentResponse>(
    `/api/v1/comments/${encodeURIComponent(commentId)}/assign`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Mark a comment's action item resolved. Requires it to currently be open. */
export async function resolveTaskComment(
  commentId: string,
): Promise<ApiResponse<StaffCommentResponse>> {
  return apiFetch<StaffCommentResponse>(
    `/api/v1/comments/${encodeURIComponent(commentId)}/resolve`,
    { method: "POST" },
  );
}

/** Reopen a resolved action item. Requires it to currently be resolved. */
export async function reopenTaskComment(
  commentId: string,
): Promise<ApiResponse<StaffCommentResponse>> {
  return apiFetch<StaffCommentResponse>(
    `/api/v1/comments/${encodeURIComponent(commentId)}/reopen`,
    { method: "POST" },
  );
}

/** Mark the whole activity feed of a Task read, as of now. Requires MEMBER+. */
export async function markTaskCommentsRead(taskId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`/api/v1/tasks/${encodeURIComponent(taskId)}/comments/read`, {
    method: "POST",
  });
}

/** Search @mention candidates in the Task's workspace (CLIENT role already excluded server-side). */
export async function getMentionTargets(
  taskId: string,
  query: string,
): Promise<ApiResponse<MentionTargetResponse[]>> {
  const q = query ? `?q=${encodeURIComponent(query)}` : "";
  return apiFetch<MentionTargetResponse[]>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/comments/mentions${q}`,
  );
}

/**
 * Unread comment count per Task, one round trip. `taskIds` is sent as a
 * repeated query param (`?taskIds=a&taskIds=b`), not comma-joined — that's
 * how Spring binds a `List<String>` `@RequestParam`.
 */
export async function getCommentUnreadCounts(
  workspaceId: string,
  taskIds: string[],
): Promise<ApiResponse<Record<string, number>>> {
  const search = new URLSearchParams();
  for (const id of taskIds) search.append("taskIds", id);
  return apiFetch<Record<string, number>>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/comments/unread-counts?${search.toString()}`,
  );
}
