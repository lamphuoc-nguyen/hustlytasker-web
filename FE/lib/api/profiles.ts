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
  InviteToAgencyRequest,
  InviteToAgencyResponse,
  InviteToWorkspaceRequest,
  InviteToWorkspaceResponse,
  ProfileAccessRequestResponse,
  ProfileMemberResponse,
  ProfileResponse,
  ProfileSettingsResponse,
  ProfileTrashResponse,
  SelectProfileRequest,
  SelectProfileResponse,
  UpdateBonusConfigRequest,
  UpdateProfileSettingsRequest,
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
 * Invite someone into the agency (no folder), by username or email. Profile ADMIN+. A pending invite for them is refreshed
 * (`reinvite: true`). 1637 when they are in the agency already.
 */
export async function inviteToAgency(
  profileId: string,
  payload: InviteToAgencyRequest,
): Promise<ApiResponse<InviteToAgencyResponse>> {
  return apiFetch<InviteToAgencyResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/invitations`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/**
 * The agency's own invitations (every status), `scope: "AGENCY"`. Profile ADMIN+. Optionally filter by a single status.
 */
export async function getAgencyInvitations(
  profileId: string,
  status?: InvitationStatus,
): Promise<ApiResponse<WorkspaceInvitationResponse[]>> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch<WorkspaceInvitationResponse[]>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/invitations${query}`,
  );
}

/** Revoke a pending agency invitation. Profile ADMIN+. Idempotent if already resolved. */
export async function revokeAgencyInvitation(
  profileId: string,
  invitationId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/invitations/${encodeURIComponent(invitationId)}/revoke`,
    { method: "POST" },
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
 *
 * It also removes every workspace membership of that person in the profile WITHOUT the unpaid-pay warning of
 * `removeMember`: call `getMemberUnpaidPay` for each of their workspaces before the confirm dialog (contract §4.6).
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
 * The Profile's top-N bonus tiers (up to `maxTiers` = 10; `tiers: []` = no bonus), shared by every Workspace under it
 * and applied when a period is locked ("Calculate bonuses"). Profile ADMIN (1102 otherwise).
 */
export async function getBonusConfig(profileId: string): Promise<ApiResponse<BonusConfigResponse>> {
  return apiFetch<BonusConfigResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/bonus-config`,
  );
}

/**
 * Replaces the WHOLE tier list (`{ tiers }`; gaps allowed, `[]` = no bonus). 1596 when a rule is broken: ranks 1..10
 * each once, `enabled` and `percent` (0..100) on every tier, at most 10. Profile ADMIN, plan with payroll. Rate limited.
 */
export async function updateBonusConfig(
  profileId: string,
  payload: UpdateBonusConfigRequest,
): Promise<ApiResponse<BonusConfigResponse>> {
  return apiFetch<BonusConfigResponse>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/bonus-config`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
}

// ─── Team settings & trash ───

/** The team's name, logo, banner and portal colour. Any member can read; `callerRole` says who may edit. */
export async function getProfileSettings(profileId: string): Promise<ApiResponse<ProfileSettingsResponse>> {
  return apiFetch<ProfileSettingsResponse>(`/api/v1/profiles/${encodeURIComponent(profileId)}/settings`);
}

/** OWNER only. Merges — see `UpdateProfileSettingsRequest`. */
export async function updateProfileSettings(
  profileId: string,
  payload: UpdateProfileSettingsRequest,
): Promise<ApiResponse<ProfileSettingsResponse>> {
  return apiFetch<ProfileSettingsResponse>(`/api/v1/profiles/${encodeURIComponent(profileId)}/settings`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

function uploadProfileImage(profileId: string, kind: "banner" | "logo", file: File) {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<ProfileSettingsResponse>(`/api/v1/profiles/${encodeURIComponent(profileId)}/${kind}`, {
    method: "POST",
    body,
  });
}

/** OWNER only. Cropped to 1500×500 and converted to WebP. JPG, PNG, WebP, HEIC or AVIF, 10 MB max. */
export async function uploadProfileBanner(profileId: string, file: File): Promise<ApiResponse<ProfileSettingsResponse>> {
  return uploadProfileImage(profileId, "banner", file);
}

/** OWNER only. Cropped to a 512×512 square and converted to WebP. JPG, PNG, WebP, HEIC or AVIF, 5 MB max. */
export async function uploadProfileLogo(profileId: string, file: File): Promise<ApiResponse<ProfileSettingsResponse>> {
  return uploadProfileImage(profileId, "logo", file);
}

/** Every trashed team the caller owns, newest first — including ones past their restore deadline. */
export async function getTrashedProfiles(): Promise<ApiResponse<ProfileTrashResponse[]>> {
  return apiFetch<ProfileTrashResponse[]>("/api/v1/profiles/trash");
}

/**
 * OWNER only. Moves the team to trash for 30 days and suspends its workspaces.
 * Refused (1226) when it's the caller's last team.
 */
export async function deleteProfile(profileId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`/api/v1/profiles/${encodeURIComponent(profileId)}`, { method: "DELETE" });
}

/** OWNER only, within 30 days of deletion. Brings back the workspaces that were suspended with it. */
export async function restoreProfile(profileId: string): Promise<ApiResponse<ProfileResponse>> {
  return apiFetch<ProfileResponse>(`/api/v1/profiles/${encodeURIComponent(profileId)}/restore`, {
    method: "POST",
  });
}
