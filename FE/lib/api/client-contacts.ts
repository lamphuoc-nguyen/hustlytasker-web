import { projectResourcePath } from "./resource-scope"
/**
 * Client contacts and personal invites (status automation v2, W5-C).
 *
 * - The contact directory of a brand: who at the client hears about their tasks, and on which channels.
 *   `clientId` in the path is the brand or one of its projects; a project narrows the list to the people who hear
 *   about that project (brand-wide contacts plus that project's own).
 * - "Share -> Invite client" on a task: each chosen contact gets a personal link on their own channels.
 *
 * Every route is workspace OWNER/ADMIN only — contact details are personal data, editors never read them.
 * Errors 1580-1591 are mapped to English in lib/api-error-messages.ts.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  ClientContactRequest,
  ClientContactResponse,
  ClientInviteResponse,
  CreateClientInvitesRequest,
} from "./types";

function contactsPath(workspaceId: string, clientId: number, folderId?: string | null): string {
  return projectResourcePath(workspaceId, clientId, "contacts", folderId);
}

function invitesPath(taskId: string): string {
  return `/api/v1/tasks/${encodeURIComponent(taskId)}/client-invites`;
}

/** The brand's contacts, A to Z. Archived ones only with `includeArchived`. */
export async function getClientContacts(
  workspaceId: string,
  clientId: number,
  options: { projectId?: number | null; includeArchived?: boolean; folderId?: string | null } = {},
): Promise<ApiResponse<ClientContactResponse[]>> {
  const params = new URLSearchParams();
  if (options.projectId != null) params.set("projectId", String(options.projectId));
  if (options.includeArchived) params.set("includeArchived", "true");
  const query = params.toString();
  return apiFetch<ClientContactResponse[]>(`${contactsPath(workspaceId, clientId, options.folderId)}${query ? `?${query}` : ""}`);
}

export async function createClientContact(
  workspaceId: string,
  clientId: number,
  payload: ClientContactRequest,
  folderId?: string | null,
): Promise<ApiResponse<ClientContactResponse>> {
  return apiFetch<ClientContactResponse>(contactsPath(workspaceId, clientId, folderId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Replaces the contact's details. `slackWebhookUrl`: null keeps the stored webhook, "" removes it. */
export async function updateClientContact(
  workspaceId: string,
  clientId: number,
  contactId: string,
  payload: ClientContactRequest,
  folderId?: string | null,
): Promise<ApiResponse<ClientContactResponse>> {
  return apiFetch<ClientContactResponse>(
    `${contactsPath(workspaceId, clientId, folderId)}/${encodeURIComponent(contactId)}`,
    { method: "PUT", body: JSON.stringify(payload) },
  );
}

/** Archives the contact: their personal links stop working and the sessions they opened end. */
export async function archiveClientContact(
  workspaceId: string,
  clientId: number,
  contactId: string,
  folderId?: string | null,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${contactsPath(workspaceId, clientId, folderId)}/${encodeURIComponent(contactId)}`, {
    method: "DELETE",
  });
}

/** The task's invites (oldest first), with each one's status. */
export async function getClientInvites(taskId: string): Promise<ApiResponse<ClientInviteResponse[]>> {
  return apiFetch<ClientInviteResponse[]>(invitesPath(taskId));
}

/** Invites contacts to the task; a contact with a live invite keeps it (`reused`). Messages go out after saving. */
export async function createClientInvites(
  taskId: string,
  payload: CreateClientInvitesRequest,
): Promise<ApiResponse<ClientInviteResponse[]>> {
  return apiFetch<ClientInviteResponse[]>(invitesPath(taskId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Revokes an invite: the personal link stops working and the sessions it opened end. */
export async function revokeClientInvite(taskId: string, inviteId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${invitesPath(taskId)}/${encodeURIComponent(inviteId)}`, { method: "DELETE" });
}
