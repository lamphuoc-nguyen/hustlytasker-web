import { projectResourcePath } from "./resource-scope"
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
import type { BrandKind, ProjectStage, SampleProjectResponse, ShareLinkAccessRequest } from "./types";
import type {
  ApiResponse,
  ClientResponse,
  ClientTrashResponse,
  CreateClientRequest,
  MoveClientRequest,
  RenameClientRequest,
  ReorderClientsRequest,
  RestoreClientResponse,
  SetClientAcceptsRequestsRequest,
  BrandFolderRequest,
  BrandFolderResponse,
  SetBrandFolderRequest,
  SetClientTimelineRequest,
  ClientBriefResponse,
  ClientLinkRequest,
  ClientLinkResponse,
  ClientShareLinkResponse,
  SetShareLinkPassphraseRequest,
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

/**
 * VX-E03 — the ready-made example: a sample brand with a campaign, its brief, two folders and a task of every kind.
 * One per agency — asking again returns the one that's there. Removed like any brand (to Trash).
 */
export async function createSampleProject(workspaceId: string): Promise<ApiResponse<SampleProjectResponse>> {
  return apiFetch<SampleProjectResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/sample-project`,
    { method: "POST" },
  );
}

/** VX-E01 — a brand's (or campaign's) image: cropped to a 512×512 WebP. JPG, PNG, WebP, HEIC or AVIF, 5 MB max. */
export async function uploadClientLogo(
  workspaceId: string,
  clientId: number,
  file: File,
): Promise<ApiResponse<ClientResponse>> {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/logo`,
    { method: "POST", body },
  );
}

export async function removeClientLogo(workspaceId: string, clientId: number): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/logo`,
    { method: "DELETE" },
  );
}

/** VX-E01 — brands only. INTERNAL is refused (1395) while a portal link of the brand is live. */
export async function setClientBrandKind(
  workspaceId: string,
  clientId: number,
  kind: BrandKind,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/brand-kind`,
    { method: "PATCH", body: JSON.stringify({ kind }) },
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

/**
 * The share-link dialog's "Receive requests" switch — one field, same narrow
 * precedent as `renameClient`. Returns the updated client.
 */
export async function setClientAcceptsRequests(
  workspaceId: string,
  clientId: number,
  payload: SetClientAcceptsRequestsRequest,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/accepts-requests`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/**
 * VX-R08 — a brand's "client links need a password" rule. Profile ADMIN+, same narrow PATCH as the others. While it
 * is on, a link of this brand with no password doesn't open, and an existing password can't be cleared.
 */
export async function setClientRequireLinkPassword(
  workspaceId: string,
  clientId: number,
  requireLinkPassword: boolean,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/require-link-password`,
    { method: "PATCH", body: JSON.stringify({ requireLinkPassword }) },
  );
}

/** Put a root client under a sidebar group, or clear it with `group: null`. Profile ADMIN+. */
export async function setBrandFolder(
  workspaceId: string,
  clientId: number,
  payload: SetBrandFolderRequest,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/brand-folder`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

// ─── Brand folders (V57, /crm/brand-folders) ─────────────────────────────────

/** The agency's sidebar headings, in tree order. Workspace ADMIN+, like the client list itself. */
export async function getBrandFolders(workspaceId: string): Promise<ApiResponse<BrandFolderResponse[]>> {
  return apiFetch<BrandFolderResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/brand-folders`,
  );
}

/** Name unique per agency (1413), at most 50 folders (1414). Workspace + profile ADMIN. */
export async function createBrandFolder(
  workspaceId: string,
  payload: BrandFolderRequest,
): Promise<ApiResponse<BrandFolderResponse>> {
  return apiFetch<BrandFolderResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/brand-folders`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export async function renameBrandFolder(
  workspaceId: string,
  folderId: string,
  payload: BrandFolderRequest,
): Promise<ApiResponse<BrandFolderResponse>> {
  return apiFetch<BrandFolderResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/brand-folders/${encodeURIComponent(folderId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/** Deletes the heading only — the brands inside return to the tree's top level. */
export async function deleteBrandFolder(workspaceId: string, folderId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/brand-folders/${encodeURIComponent(folderId)}`,
    { method: "DELETE" },
  );
}

/**
 * VX-NAV-TIMELINE — set (or, with both dates null, clear) a project's own period. Applies to a campaign as much
 * as to a brand. `endDate` may not precede `startDate`, and one date alone is refused (1411). Workspace ADMIN+.
 */
export async function setClientTimeline(
  workspaceId: string,
  clientId: number,
  payload: SetClientTimelineRequest,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/timeline`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/** V60 — set (or, with null, clear) where a project stands on the Project Level View. Workspace ADMIN+. */
export async function setClientStage(
  workspaceId: string,
  clientId: number,
  stage: ProjectStage | null,
): Promise<ApiResponse<ClientResponse>> {
  return apiFetch<ClientResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/stage`,
    { method: "PATCH", body: JSON.stringify({ stage }) },
  );
}

// ─── Project brief (V31, /crm/clients/{id}/brief) ────────────────────────────

/** Workspace ADMIN+. */
export async function getClientBrief(
  workspaceId: string,
  clientId: number,
  folderId?: string | null,
): Promise<ApiResponse<ClientBriefResponse>> {
  return apiFetch<ClientBriefResponse>(
    projectResourcePath(workspaceId, clientId, "brief", folderId),
  );
}

/** EDIT_BRIEF in this workspace. A stale revision returns 1616 with the current brief; never silently overwrites. */
export async function setClientBrief(
  workspaceId: string,
  clientId: number,
  brief: string | null,
  baseRevision: number,
  keepalive = false,
  folderId?: string | null,
): Promise<ApiResponse<ClientBriefResponse>> {
  return apiFetch<ClientBriefResponse>(
    projectResourcePath(workspaceId, clientId, "brief", folderId),
    { method: "PUT", body: JSON.stringify({ brief, baseRevision }), keepalive },
  );
}

// ─── Project links (V30, /crm/clients/{id}/links) ─────────────────────────────

function linksPath(workspaceId: string, clientId: number, folderId?: string | null) {
  return projectResourcePath(workspaceId, clientId, "links", folderId);
}

/** A project's links, oldest first. Workspace ADMIN+. */
export async function getClientLinks(
  workspaceId: string,
  clientId: number,
  folderId?: string | null,
): Promise<ApiResponse<ClientLinkResponse[]>> {
  return apiFetch<ClientLinkResponse[]>(linksPath(workspaceId, clientId, folderId));
}

/** Profile ADMIN+. At most 50 links per project. */
export async function createClientLink(
  workspaceId: string,
  clientId: number,
  payload: ClientLinkRequest,
  folderId?: string | null,
): Promise<ApiResponse<ClientLinkResponse>> {
  return apiFetch<ClientLinkResponse>(linksPath(workspaceId, clientId, folderId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateClientLink(
  workspaceId: string,
  clientId: number,
  linkId: string,
  payload: ClientLinkRequest,
  folderId?: string | null,
): Promise<ApiResponse<ClientLinkResponse>> {
  return apiFetch<ClientLinkResponse>(`${linksPath(workspaceId, clientId, folderId)}/${encodeURIComponent(linkId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteClientLink(
  workspaceId: string,
  clientId: number,
  linkId: string,
  folderId?: string | null,
): Promise<ApiResponse<void>> {
  return apiFetch<void>(`${linksPath(workspaceId, clientId, folderId)}/${encodeURIComponent(linkId)}`, {
    method: "DELETE",
  });
}

// ─── Share links ────────────────────────────────────────────────────────────

/**
 * Mint a share link for a client. **The raw token in `url` is returned exactly
 * once** — the backend only stores its hash, so a link that isn't copied here
 * can never be recovered, only revoked and replaced. Rate limited per user.
 */
export async function createClientShareLink(
  workspaceId: string,
  clientId: number,
  /** VX-D28 — role, expiry and optionally a guest to email it to. Omitted = Approver, never expires. */
  access?: ShareLinkAccessRequest,
): Promise<ApiResponse<ClientShareLinkResponse>> {
  return apiFetch<ClientShareLinkResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/share-links`,
    access ? { method: "POST", body: JSON.stringify(access) } : { method: "POST" },
  );
}

/** VX-D28 — change an active link's role and expiry (the expiry is counted from now). */
export async function updateClientShareLinkAccess(
  workspaceId: string,
  linkId: string,
  access: ShareLinkAccessRequest,
): Promise<ApiResponse<ClientShareLinkResponse>> {
  return apiFetch<ClientShareLinkResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/share-links/${encodeURIComponent(linkId)}/access`,
    {
      method: "PUT",
      body: JSON.stringify({ role: access.role, expiresInDays: access.expiresInDays, keepExpiry: access.keepExpiry }),
    },
  );
}

/** A client's links, newest first. `url` is always null here — see above. */
export async function getClientShareLinks(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<ClientShareLinkResponse[]>> {
  return apiFetch<ClientShareLinkResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/share-links`,
  );
}

/**
 * Set or clear a link's passphrase — an absent/empty `passphrase` clears it.
 * Already-issued unlock tokens survive this; revoke the link to cut access now.
 */
export async function setClientShareLinkPassphrase(
  workspaceId: string,
  linkId: string,
  payload: SetShareLinkPassphraseRequest,
): Promise<ApiResponse<void>> {
  return apiFetch<void>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/share-links/${encodeURIComponent(linkId)}/passphrase`,
    { method: "PUT", body: JSON.stringify(payload) },
  );
}

/** Kills the link immediately. */
export async function revokeClientShareLink(
  workspaceId: string,
  linkId: string,
): Promise<ApiResponse<void>> {
  return apiFetch<void>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/share-links/${encodeURIComponent(linkId)}/revoke`,
    { method: "POST" },
  );
}
