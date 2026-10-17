import { apiFetch } from "./client"
import type { ApiResponse, ClientResponse } from "./types"

export function getAvailableFolderClients(workspaceId: string): Promise<ApiResponse<ClientResponse[]>> {
  return apiFetch(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/available`)
}

/** Include an existing project in a month without copying its tasks, contacts or files. */
export function includeFolderClient(workspaceId: string, clientId: number): Promise<ApiResponse<ClientResponse>> {
  return apiFetch(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/include`, { method: "POST" })
}
