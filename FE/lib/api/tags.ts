/**
 * tagService — typed wrappers around /api/v1/workspaces/{id}/tags and
 * /api/v1/tasks/{id}/tags (P8 stage E).
 *
 * Tags are personal: each person has their own library per workspace, capped at
 * 15 across their whole account. Reading needs workspace MEMBER; creating,
 * renaming, deleting and tagging a task need ADMIN, and only your own tags can
 * be renamed, deleted or put on a task.
 */

import { apiFetch } from "./client";
import type { ApiResponse, TagCategoryResponse } from "./types";

function workspaceTagsPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tags`;
}

function taskTagsPath(taskId: string): string {
  return `/api/v1/tasks/${encodeURIComponent(taskId)}/tags`;
}

/** Your own tag library in this workspace, oldest first. Workspace MEMBER. */
export async function getMyTags(workspaceId: string): Promise<ApiResponse<TagCategoryResponse[]>> {
  return apiFetch<TagCategoryResponse[]>(workspaceTagsPath(workspaceId));
}

/** Create a tag. Name is trimmed, 1–30 characters, unique among your tags (case-insensitive). Workspace ADMIN. */
export async function createTag(
  workspaceId: string,
  name: string,
): Promise<ApiResponse<TagCategoryResponse>> {
  return apiFetch<TagCategoryResponse>(workspaceTagsPath(workspaceId), {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

/** Rename one of your own tags. Workspace ADMIN. */
export async function renameTag(
  workspaceId: string,
  tagId: string,
  name: string,
): Promise<ApiResponse<TagCategoryResponse>> {
  return apiFetch<TagCategoryResponse>(`${workspaceTagsPath(workspaceId)}/${encodeURIComponent(tagId)}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

/** Delete one of your own tags — it comes off every task it was on. Workspace ADMIN. */
export async function deleteTag(workspaceId: string, tagId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${workspaceTagsPath(workspaceId)}/${encodeURIComponent(tagId)}`, {
    method: "DELETE",
  });
}

/** Every tag on a task, whoever added it. Workspace MEMBER. */
export async function getTaskTags(taskId: string): Promise<ApiResponse<TagCategoryResponse[]>> {
  return apiFetch<TagCategoryResponse[]>(taskTagsPath(taskId));
}

/** Add/remove just one owned tag. Other tags remain, including tags added by other people. */
export async function changeTaskTag(taskId: string, tagId: string, present: boolean): Promise<ApiResponse<TagCategoryResponse[]>> {
  return apiFetch<TagCategoryResponse[]>(`${taskTagsPath(taskId)}/${encodeURIComponent(tagId)}`, {
    method: "PATCH", body: JSON.stringify({ present }),
  });
}

/**
 * Replace a task's whole tag set (an empty list removes them all). Every id must
 * be one of your own tags, so saving also drops tags other admins added.
 * Workspace ADMIN.
 */
export async function setTaskTags(
  taskId: string,
  tagCategoryIds: string[],
): Promise<ApiResponse<TagCategoryResponse[]>> {
  return apiFetch<TagCategoryResponse[]>(taskTagsPath(taskId), {
    method: "PUT",
    body: JSON.stringify({ tagCategoryIds }),
  });
}
