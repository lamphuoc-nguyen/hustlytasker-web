/**
 * clientService — typed wrappers around every /api/v1/workspaces/{id}/crm/clients endpoint (F15).
 *
 * All routes require ADMIN+ on the workspace. There is still no general
 * `updateClient` endpoint — changing tier/ratings isn't possible from the API
 * (see `ClientService` backend javadoc: deliberately deferred, no spec to
 * build against). `renameClient` is a narrow exception to that, same
 * precedent as `moveClient`/`reorderClients`: one field, a specific product
 * ask (inline rename in the client detail sheet), not a general PATCH.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  ClientResponse,
  ClientTrashResponse,
  CreateClientRequest,
  MoveClientRequest,
  RenameClientRequest,
  ReorderClientsRequest,
  RestoreClientResponse,
} from "./types";

/** List root clients + one level of sub-clients, ACTIVE only. */
export async function getClients(workspaceId: string): Promise<ApiResponse<ClientResponse[]>> {
  return apiFetch<ClientResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients`,
  );
}

/** Create a root client (omit `parentId`) or a sub-client (set `parentId`). */
export async function createClient(
  workspaceId: string,
  payload: CreateClientRequest,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Flat list of SOFT_DELETED clients, most recently deleted first. */
export async function getTrashedClients(
  workspaceId: string,
): Promise<ApiResponse<ClientTrashResponse[]>> {
  return apiFetch<ClientTrashResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/trash`,
  );
}

/** Soft-delete a client and its entire subtree. Idempotent. */
export async function deleteClient(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}`,
    { method: "DELETE" },
  );
}

/**
 * Restore a soft-deleted client and its subtree. May only partially succeed —
 * check `skipped` on the response for descendants left behind (name
 * collision or a parent that itself got skipped).
 */
export async function restoreClient(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<RestoreClientResponse>> {
  return apiFetch<RestoreClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/restore`,
    { method: "POST" },
  );
}

/** Permanently delete a client. Blocked if it still has ACTIVE children or an Invoice. */
export async function permanentlyDeleteClient(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/permanent`,
    { method: "DELETE" },
  );
}

/**
 * Drag-and-drop "move to a new client" — reparents `clientId` under
 * `payload.parentId`. The destination must be an ACTIVE root client, and
 * `clientId` must not itself have children (both enforced server-side).
 */
export async function moveClient(
  workspaceId: string,
  clientId: number,
  payload: MoveClientRequest,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/move`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/**
 * Drag-and-drop reorder of root clients. `orderedIds` must contain exactly
 * the caller's current ACTIVE root client ids — a mismatched set is rejected
 * rather than partially applied. Returns the roots in their new order.
 */
export async function reorderClients(
  workspaceId: string,
  payload: ReorderClientsRequest,
): Promise<ApiResponse<ClientResponse[]>> {
  return apiFetch<ClientResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/reorder`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/**
 * Drag-and-drop "drop a sub-client onto its own parent" — swaps them:
 * `clientId` (a sub-client) becomes the root, and its former parent becomes
 * `clientId`'s sub-client. Only defined when the parent has no other
 * children — otherwise their siblings would become grandchildren, rejected
 * server-side.
 */
export async function swapClientWithParent(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/swap-with-parent`,
    { method: "PATCH" },
  );
}

/** Renames a client — the only field this endpoint touches (see file javadoc). */
export async function renameClient(
  workspaceId: string,
  clientId: number,
  payload: RenameClientRequest,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}
