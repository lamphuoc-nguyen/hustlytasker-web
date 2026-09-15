/**
 * profileService — typed wrappers around every /api/v1/profiles endpoint.
 *
 * A Profile represents an organization/team; a user can belong to several,
 * each with its own Workspaces and member roster.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  BonusConfigResponse,
  CreateProfileRequest,
  CreateWorkspaceRequest,
  InvitationStatus,
  InviteToWorkspaceRequest,
  InviteToWorkspaceResponse,
  ProfileAccessRequestResponse,
  ProfileMemberResponse,
  ProfileResponse,
  SelectProfileRequest,
  SelectProfileResponse,
  UpdateBonusConfigRequest,
  WorkspaceInvitationResponse,
  WorkspaceResponse,
} from "./types";

/**
 * Create a new Profile owned by the current user.
 * The creator is automatically granted the OWNER role.
 */
export async function createProfile(
  payload: CreateProfileRequest,
): Promise<ApiResponse<ProfileResponse>> {
  return apiFetch<ProfileResponse>("/api/v1/profiles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * List every Profile the current user can access, each annotated with
 * their role in it.
 */
export async function getMyProfiles(): Promise<ApiResponse<ProfileResponse[]>> {
  return apiFetch<ProfileResponse[]>("/api/v1/profiles/me");
}

/**
 * Switch the active Profile. Re-signs the access token with the new
 * `activeProfileId` claim — for web clients the new token is also re-set as
 * an HttpOnly cookie by the backend; mobile/API clients must store the
 * `accessToken` returned in the response body.
 */
export async function selectProfile(
  payload: SelectProfileRequest,
): Promise<ApiResponse<SelectProfileResponse>> {
  return apiFetch<SelectProfileResponse>("/api/v1/profiles/select", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * List the active (non-deleted) Workspaces in a Profile that the current
 * user has access to.
 */
export async function getProfileWorkspaces(
  profileId: string,
): Promise<ApiResponse<WorkspaceResponse[]>> {
  return apiFetch<WorkspaceResponse[]>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/workspaces`,
  );
}

/**
 * Create a new Workspace inside a Profile.
 * Requires OWNER/ADMIN role on the Profile; the creator becomes Workspace OWNER.
 */
export async function createWorkspace(
  profileId: string,
  payload: CreateWorkspaceRequest,
): Promise<ApiResponse<WorkspaceResponse>> {
  return apiFetch<WorkspaceResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/workspaces`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

/**
 * List soft-deleted Workspaces in a Profile (the "trash").
 * Only the Profile OWNER can view this.
 */
export async function getWorkspaceTrash(
  profileId: string,
): Promise<ApiResponse<WorkspaceResponse[]>> {
  return apiFetch<WorkspaceResponse[]>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/workspaces/trash`,
  );
}

/**
 * Invite a user to a Workspace, scoped via its parent Profile.
 * Nested alias of `inviteToWorkspace` in `workspaces.ts` — same behavior.
 */
export async function inviteToWorkspaceViaProfile(
  profileId: string,
  workspaceId: string,
  payload: InviteToWorkspaceRequest,
): Promise<ApiResponse<InviteToWorkspaceResponse>> {
  return apiFetch<InviteToWorkspaceResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

/**
 * Full invitation history for a Workspace (every status, not just PENDING).
 * Requires ADMIN+ role. Optionally filter by a single status.
 */
export async function getInvitationHistory(
  profileId: string,
  workspaceId: string,
  status?: InvitationStatus,
): Promise<ApiResponse<WorkspaceInvitationResponse[]>> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch<WorkspaceInvitationResponse[]>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/workspaces/${encodeURIComponent(workspaceId)}/invitations${query}`,
  );
}

/**
 * Roster of every user with access to a Profile, with username/displayName/avatarUrl.
 */
export async function getProfileMembers(
  profileId: string,
): Promise<ApiResponse<ProfileMemberResponse[]>> {
  return apiFetch<ProfileMemberResponse[]>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/members`,
  );
}

/**
 * Request cross-team access into another Profile.
 * Caller must currently be OWNER/ADMIN of at least one Profile.
 */
export async function requestCrossTeamAccess(
  targetProfileId: string,
): Promise<ApiResponse<ProfileAccessRequestResponse>> {
  return apiFetch<ProfileAccessRequestResponse>(
    `/api/v1/profiles/${encodeURIComponent(targetProfileId)}/cross-team-requests`,
    { method: "POST" },
  );
}

/**
 * List cross-team access requests pending against a Profile.
 * Requires OWNER/ADMIN role on the target Profile.
 */
export async function getPendingCrossTeamRequests(
  profileId: string,
): Promise<ApiResponse<ProfileAccessRequestResponse[]>> {
  return apiFetch<ProfileAccessRequestResponse[]>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/cross-team-requests`,
  );
}

/**
 * Revoke a previously granted cross-team ProfileAccess.
 * Requires OWNER/ADMIN role on the Profile.
 */
export async function removeCrossTeamAccess(
  profileId: string,
  userId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/cross-team-access/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
}

/**
 * F13 — the Profile's top-1/2/3 monthly bonus percentages, shared by every
 * Workspace under it. Guarded Profile-ADMIN+ server-side.
 */
export async function getBonusConfig(profileId: string): Promise<ApiResponse<BonusConfigResponse>> {
  return apiFetch<BonusConfigResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/bonus-config`,
  );
}

/** Full upsert, not a partial patch — send all six fields. Guarded Profile-ADMIN+ server-side. */
export async function updateBonusConfig(
  profileId: string,
  payload: UpdateBonusConfigRequest,
): Promise<ApiResponse<BonusConfigResponse>> {
  return apiFetch<BonusConfigResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/bonus-config`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}
