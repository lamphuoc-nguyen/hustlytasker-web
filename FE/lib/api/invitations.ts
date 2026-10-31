/**
 * invitationService — typed wrappers around every /api/v1/invitations endpoint.
 *
 * These cover the invitee's own view of invitations, to a folder or to the agency (accept/decline).
 * For an admin's view, see `getInvitationHistory` / `getAgencyInvitations` and
 * `inviteToWorkspace` / `inviteToAgency` in `profiles.ts` / `workspaces.ts`.
 */

import { apiFetch } from "./client";
import type {
  AcceptInvitationResponse,
  ApiResponse,
  WorkspaceInvitationResponse,
} from "./types";

/**
 * List the current user's own pending, non-expired invitations.
 */
export async function getMyPendingInvitations(): Promise<
  ApiResponse<WorkspaceInvitationResponse[]>
> {
  return apiFetch<WorkspaceInvitationResponse[]>("/api/v1/invitations/me");
}

/**
 * Accept an invitation. A folder invitation creates a WorkspaceMember and ProfileAccess for the current user; an agency
 * invitation creates the ProfileAccess only, so the answer names no folder.
 */
export async function acceptInvitation(
  invitationId: string,
): Promise<ApiResponse<AcceptInvitationResponse>> {
  return apiFetch<AcceptInvitationResponse>(
    `/api/v1/invitations/${encodeURIComponent(invitationId)}/accept`,
    { method: "POST" },
  );
}

/**
 * Decline an invitation.
 */
export async function declineInvitation(
  invitationId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/invitations/${encodeURIComponent(invitationId)}/decline`,
    { method: "POST" },
  );
}
