/**
 * Member access (video review 2026-10-14, round R0; SPEC.md §3.1) — who may see Workload / Calendar / Analytics and money,
 * and edit Brief / Links / Client contacts, per person. Guards are the server's; these are thin typed wrappers.
 */

import { apiFetch } from "./client";
import type {
  AccessPermission,
  ApiResponse,
  MemberAccessResponse,
  MyAccessResponse,
  SetDelegationRequest,
  SetMemberAccessRequest,
} from "./types";

const ws = (workspaceId: string) => `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`;
const member = (workspaceId: string, userId: string) => `${ws(workspaceId)}/members/${encodeURIComponent(userId)}`;

/** The caller's effective access in the workspace (any member). Resolved by the server on every call. */
export async function getMyAccess(workspaceId: string): Promise<ApiResponse<MyAccessResponse>> {
  return apiFetch<MyAccessResponse>(`${ws(workspaceId)}/me/access`);
}

/** The Access panel rows: everyone for the Owner; a delegated Supervisor gets only their Editors and keys (else 1613). */
export async function getMembersAccess(workspaceId: string): Promise<ApiResponse<MemberAccessResponse[]>> {
  return apiFetch<MemberAccessResponse[]>(`${ws(workspaceId)}/members/access`);
}

/** Owner: sets the Owner's row (an explicit OFF included). Supervisor: sets their delegated row, within the delegation. */
export async function setMemberAccess(
  workspaceId: string,
  userId: string,
  permission: AccessPermission,
  request: SetMemberAccessRequest,
): Promise<ApiResponse<MemberAccessResponse>> {
  return apiFetch<MemberAccessResponse>(`${member(workspaceId, userId)}/access/${permission}`, {
    method: "PUT",
    body: JSON.stringify(request),
  });
}

/** Owner: "Use role default" (removes the Owner's row). Supervisor: removes the row they set. */
export async function resetMemberAccess(
  workspaceId: string,
  userId: string,
  permission: AccessPermission,
): Promise<ApiResponse<MemberAccessResponse>> {
  return apiFetch<MemberAccessResponse>(`${member(workspaceId, userId)}/access/${permission}`, { method: "DELETE" });
}

/** Owner: the projects a Supervisor manages (their default view scope; an empty list = own tasks only). */
export async function setManagedProjects(
  workspaceId: string,
  userId: string,
  clientIds: number[],
): Promise<ApiResponse<MemberAccessResponse>> {
  return apiFetch<MemberAccessResponse>(`${member(workspaceId, userId)}/managed-projects`, {
    method: "PUT",
    body: JSON.stringify({ clientIds }),
  });
}

/** Owner: creates or edits a Supervisor's delegation. */
export async function setDelegation(
  workspaceId: string,
  userId: string,
  request: SetDelegationRequest,
): Promise<ApiResponse<MemberAccessResponse>> {
  return apiFetch<MemberAccessResponse>(`${member(workspaceId, userId)}/delegation`, {
    method: "PUT",
    body: JSON.stringify(request),
  });
}

/** Owner: revokes a Supervisor's delegation; rows they granted through it stop applying, the Owner's own rows stay. */
export async function revokeDelegation(workspaceId: string, userId: string): Promise<ApiResponse<MemberAccessResponse>> {
  return apiFetch<MemberAccessResponse>(`${member(workspaceId, userId)}/delegation`, { method: "DELETE" });
}
