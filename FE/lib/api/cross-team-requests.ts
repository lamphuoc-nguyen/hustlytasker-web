/**
 * crossTeamRequestService — typed wrappers around every
 * /api/v1/cross-team-requests endpoint (approve/reject side).
 *
 * To create or list cross-team requests, see `requestCrossTeamAccess` and
 * `getPendingCrossTeamRequests` in `profiles.ts`.
 */

import { apiFetch } from "./client";
import type { ApiResponse } from "./types";

/**
 * Approve a cross-team access request.
 * Requires OWNER/ADMIN role on the target Profile (not the requester's own Profile).
 */
export async function approveCrossTeamRequest(
  requestId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/cross-team-requests/${encodeURIComponent(requestId)}/approve`,
    { method: "POST" },
  );
}

/**
 * Reject a cross-team access request. Same permission requirement as approve.
 */
export async function rejectCrossTeamRequest(
  requestId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/cross-team-requests/${encodeURIComponent(requestId)}/reject`,
    { method: "POST" },
  );
}
