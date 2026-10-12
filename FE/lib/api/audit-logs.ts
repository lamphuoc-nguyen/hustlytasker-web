/**
 * auditLogService — the audit trail, newest first, on two axes:
 *  - team (`/profiles/{id}/audit-logs`): team OWNER/ADMIN. Every workspace's rows plus team-level ones
 *    (billing profiles, bonus settings, client share links) that belong to no workspace.
 *  - workspace (`/workspaces/{id}/audit-logs`): workspace OWNER/ADMIN. That workspace's rows only.
 * There's no free-text search.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  AuditLogActorResponse,
  AuditLogQuery,
  AuditLogResponse,
  PageResponse,
} from "./types";

function teamAuditPath(profileId: string): string {
  return `/api/v1/profiles/${encodeURIComponent(profileId)}/audit-logs`;
}

function workspaceAuditPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/audit-logs`;
}

function queryString(query: AuditLogQuery): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

/** One page of the team's audit log. */
export async function getTeamAuditLogs(
  profileId: string,
  query: AuditLogQuery = {},
): Promise<ApiResponse<PageResponse<AuditLogResponse>>> {
  return apiFetch<PageResponse<AuditLogResponse>>(`${teamAuditPath(profileId)}${queryString(query)}`);
}

/** Action strings that have actually occurred in this team, A–Z — not a fixed catalogue. */
export async function getTeamAuditActionTypes(profileId: string): Promise<ApiResponse<string[]>> {
  return apiFetch<string[]>(`${teamAuditPath(profileId)}/action-types`);
}

/** People who appear as actors, by username. Leaves out system rows and deleted users. */
export async function getTeamAuditActors(profileId: string): Promise<ApiResponse<AuditLogActorResponse[]>> {
  return apiFetch<AuditLogActorResponse[]>(`${teamAuditPath(profileId)}/actors`);
}

/** One page of a single workspace's audit log. Workspace OWNER/ADMIN. */
export async function getWorkspaceAuditLogs(
  workspaceId: string,
  query: AuditLogQuery = {},
): Promise<ApiResponse<PageResponse<AuditLogResponse>>> {
  return apiFetch<PageResponse<AuditLogResponse>>(`${workspaceAuditPath(workspaceId)}${queryString(query)}`);
}

/** Action strings that have occurred in this workspace. */
export async function getWorkspaceAuditActionTypes(workspaceId: string): Promise<ApiResponse<string[]>> {
  return apiFetch<string[]>(`${workspaceAuditPath(workspaceId)}/action-types`);
}

/** People who have acted in this workspace. */
export async function getWorkspaceAuditActors(
  workspaceId: string,
): Promise<ApiResponse<AuditLogActorResponse[]>> {
  return apiFetch<AuditLogActorResponse[]>(`${workspaceAuditPath(workspaceId)}/actors`);
}
