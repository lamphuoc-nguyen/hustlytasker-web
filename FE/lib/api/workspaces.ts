/**
 * workspaceService — typed wrappers around every /api/v1/workspaces endpoint.
 */

import { apiFetch } from "./client";
import type { AgencyNotificationCell, AgencyNotificationChannel, AgencyNotificationEvent } from "./types";
import type {
  ApiResponse,
  AssignableOutsiderResponse,
  ChangeMemberRoleRequest,
  InviteToWorkspaceRequest,
  InviteToWorkspaceResponse,
  LandingResponse,
  MarketplaceStatusResponse,
  MemberUnpaidPayResponse,
  RemoveMemberResponse,
  ToggleMarketplaceRequest,
  UpdateWorkspaceSettingsRequest,
  WorkspaceMemberResponse,
  WorkspaceResponse,
  WorkspaceSettingsResponse,
} from "./types";

/**
 * Determine the user's landing Workspace within a Profile (the one where
 * they hold the highest role). `workspaceId` is null if the user is not a
 * member of any Workspace in this Profile yet.
 */
export async function getLanding(
  profileId: string,
): Promise<ApiResponse<LandingResponse>> {
  return apiFetch<LandingResponse>(
    `/api/v1/workspaces/landing?profileId=${encodeURIComponent(profileId)}`,
  );
}

/**
 * List members of a Workspace. Requires the caller to be a member.
 * Returns only id/userId/role/joinedAt — no username/displayName/avatarUrl.
 */
export async function getWorkspaceMembers(
  workspaceId: string,
): Promise<ApiResponse<WorkspaceMemberResponse[]>> {
  return apiFetch<WorkspaceMemberResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members`,
  );
}

/**
 * Active people in the agency who are not in this folder, by name: assigning one a task here adds them as Editor. ADMIN+.
 */
export async function getAssignableOutsiders(
  workspaceId: string,
): Promise<ApiResponse<AssignableOutsiderResponse[]>> {
  return apiFetch<AssignableOutsiderResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/assignable-outsiders`,
  );
}

/**
 * Soft-delete a Workspace. OWNER only. Recoverable for 30 days via `restoreWorkspace`.
 */
export async function deleteWorkspace(
  workspaceId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}`, {
    method: "DELETE",
  });
}

/**
 * Rename a folder. ADMIN+.
 *
 * QA S6 (BUG-S6-009): the server has carried this the whole time — `WorkspaceServiceImpl.renameWorkspace` checks the
 * name (1–100 chars), lets a partial unique index on (profileId, name) WHERE status=ACTIVE decide duplicates, and
 * writes `workspace.updated` to the Activity log. Only the web side was missing, and it said so in a tooltip
 * ("Read-only for now."). Errors worth telling apart: 1107 the name is taken by another live folder, 1109 this folder
 * is in the trash. Renaming to the name it already has is a no-op server-side, not an error.
 */
export async function renameWorkspace(
  workspaceId: string,
  name: string,
): Promise<ApiResponse<WorkspaceResponse>> {
  return apiFetch<WorkspaceResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`,
    { method: "PATCH", body: JSON.stringify({ name }) },
  );
}

/**
 * Restore a soft-deleted Workspace. OWNER only, within the 30-day recovery window.
 */
export async function restoreWorkspace(
  workspaceId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/restore`,
    { method: "POST" },
  );
}

// Roll over (POST /workspaces/{id}/rollover) was removed with payroll periods (404 now): pay goes by period, and a
// new period is created on the Salary page (`createPayrollPeriod` in ./payroll).

/**
 * Invite a user (by email or username) to a Workspace. Requires ADMIN+.
 * If the invitee already shares the parent Profile they are added directly
 * (`directAdd: true`); otherwise a PENDING invitation is created.
 */
export async function inviteToWorkspace(
  workspaceId: string,
  payload: InviteToWorkspaceRequest,
): Promise<ApiResponse<InviteToWorkspaceResponse>> {
  return apiFetch<InviteToWorkspaceResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

/**
 * Revoke a pending invitation. Requires ADMIN+. Idempotent if already resolved.
 */
export async function revokeInvitation(
  workspaceId: string,
  invitationId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}/revoke`,
    { method: "POST" },
  );
}

/**
 * Change a Workspace member's role. Requires ADMIN+.
 * Blocked if the target is the last remaining OWNER.
 */
export async function changeMemberRole(
  workspaceId: string,
  userId: string,
  payload: ChangeMemberRoleRequest,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}/role`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

/**
 * Remove a member from a Workspace. Requires ADMIN+.
 * Blocked if the target is the last remaining OWNER. Never refused because of unpaid pay: `data.unpaidPay` says what
 * they were still owed (they stay payable from the period). Call `getMemberUnpaidPay` before the confirm dialog.
 */
export async function removeMember(
  workspaceId: string,
  userId: string,
): Promise<ApiResponse<RemoveMemberResponse>> {
  return apiFetch<RemoveMemberResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
}

/**
 * The pre-check before Remove member: the member's Completed work not paid yet, per period (bonuses not counted).
 * Show "X has N completed tasks not paid yet (amount)…" when `hasUnpaidPay`. Workspace ADMIN+ (also while the plan is
 * locked); 1117 when the user is not a member.
 */
export async function getMemberUnpaidPay(
  workspaceId: string,
  userId: string,
): Promise<ApiResponse<MemberUnpaidPayResponse>> {
  return apiFetch<MemberUnpaidPayResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}/unpaid-pay`,
  );
}

/**
 * Leave a Workspace as the current user.
 * Blocked if the caller is the last remaining OWNER.
 */
export async function leaveWorkspace(
  workspaceId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/leave`,
    { method: "POST" },
  );
}

/** F05 B1: Marketplace open/closed state. Readable by any member. */
export async function getMarketplaceStatus(
  workspaceId: string,
): Promise<ApiResponse<MarketplaceStatusResponse>> {
  return apiFetch<MarketplaceStatusResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/marketplace`,
  );
}

/** F05 B2: Open/close the marketplace. Requires ADMIN+. */
export async function toggleMarketplace(
  workspaceId: string,
  payload: ToggleMarketplaceRequest,
): Promise<ApiResponse<MarketplaceStatusResponse>> {
  return apiFetch<MarketplaceStatusResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/marketplace`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

/** The workspace's review policies (any member reads them). */
export async function getWorkspaceSettings(workspaceId: string): Promise<ApiResponse<WorkspaceSettingsResponse>> {
  return apiFetch<WorkspaceSettingsResponse>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/settings`);
}

/** Change the review policies. ADMIN+; an omitted field keeps its value. */
export async function updateWorkspaceSettings(
  workspaceId: string,
  payload: UpdateWorkspaceSettingsRequest,
): Promise<ApiResponse<WorkspaceSettingsResponse>> {
  return apiFetch<WorkspaceSettingsResponse>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/settings`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** VX-E18 — the agency's notification defaults (event × channel). Any member of the agency's team reads them. */
export async function getNotificationDefaults(profileId: string): Promise<ApiResponse<AgencyNotificationCell[]>> {
  return apiFetch<AgencyNotificationCell[]>(`/api/v1/profiles/${encodeURIComponent(profileId)}/notification-defaults`);
}

/** Agency ADMIN+. Only cells with a send can change: `{ TASK_ASSIGNED: { EMAIL: false } }`. */
export async function saveNotificationDefaults(
  profileId: string,
  changes: Partial<Record<AgencyNotificationEvent, Partial<Record<AgencyNotificationChannel, boolean>>>>,
): Promise<ApiResponse<AgencyNotificationCell[]>> {
  return apiFetch<AgencyNotificationCell[]>(`/api/v1/profiles/${encodeURIComponent(profileId)}/notification-defaults`, {
    method: "PUT",
    body: JSON.stringify(changes),
  });
}
