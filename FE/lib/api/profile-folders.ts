import { apiFetch } from "./client"
import type { ApiResponse, WorkspaceResponse, WorkspaceRole } from "./types"

/** Existing workspace IDs remain the folder's permission and data boundary. */
export interface FolderResponse extends WorkspaceResponse {
  myRole: WorkspaceRole
}
export type ProfileFolder = FolderResponse

/** Active folders the caller belongs to; team access alone never grants folder access. */
export function getProfileFolders(profileId: string): Promise<ApiResponse<FolderResponse[]>> {
  return apiFetch<FolderResponse[]>(`/api/v1/profiles/${encodeURIComponent(profileId)}/folders`)
}
