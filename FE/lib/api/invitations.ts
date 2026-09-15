/**
 * invitationService — typed wrappers around every /api/v1/invitations endpoint.
 *
 * These cover the invitee's own view of Workspace invitations (accept/decline).
 * For an admin's view of a Workspace's invitations, see `getInvitationHistory`
 * and `inviteToWorkspace` in `profiles.ts` / `workspaces.ts`.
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
 * Accept an invitation. Creates a WorkspaceMember and ProfileAccess for the
 * current user.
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
