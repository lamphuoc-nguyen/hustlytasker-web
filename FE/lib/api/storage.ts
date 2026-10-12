/**
 * Velox Storage page: the agency's bytes by category, and a finder over a workspace's files. Workspace managers only
 * (the same gate as the Files page); readable while the plan is locked.
 */

import { apiFetch } from "./client";
import type { ApiResponse, StorageBreakdown, StorageFileSearch, StorageFileSearchParams } from "./types";

export async function getStorageBreakdown(workspaceId: string): Promise<ApiResponse<StorageBreakdown>> {
  return apiFetch<StorageBreakdown>(`/api/v1/review/storage?workspaceId=${encodeURIComponent(workspaceId)}`);
}

export async function searchStorageFiles(
  workspaceId: string,
  params: StorageFileSearchParams,
): Promise<ApiResponse<StorageFileSearch>> {
  const query = new URLSearchParams({ workspaceId });
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  }
  return apiFetch<StorageFileSearch>(`/api/v1/review/storage/files?${query.toString()}`);
}
