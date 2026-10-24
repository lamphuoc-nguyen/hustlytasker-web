/**
 * clientRequestService — typed wrappers around the F10 client request inbox,
 * /api/v1/workspaces/{id}/client-requests. The admin side of the portal's
 * "submit a request" form: clients send requests through their share link,
 * the team accepts (creates a Task) or rejects them here.
 *
 * Every route requires ADMIN+ on the workspace. The list returns unresolved
 * requests (NEW/REVIEWING) unless a `status` is asked for — `REJECTED` brings
 * back the declined ones, which can still be accepted.
 * Accept/reject share one per-user hourly rate limit server-side.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  ClientRequestAcceptResponse,
  ClientRequestDetailResponse,
  ClientRequestStatus,
  ClientRequestSummaryResponse,
  PageResponse,
  RejectClientRequestRequest,
} from "./types";

function requestsPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/client-requests`;
}

/** List a Workspace's unresolved client requests (or, with `status: "REJECTED"`, its declined ones), paginated. */
export async function getClientRequests(
  workspaceId: string,
  params: { page?: number; size?: number; status?: ClientRequestStatus } = {},
): Promise<ApiResponse<PageResponse<ClientRequestSummaryResponse>>> {
  const search = new URLSearchParams();
  if (params.status !== undefined) search.set("status", params.status);
  if (params.page !== undefined) search.set("page", String(params.page));
  if (params.size !== undefined) search.set("size", String(params.size));
  const qs = search.toString();
  return apiFetch<PageResponse<ClientRequestSummaryResponse>>(
    `${requestsPath(workspaceId)}${qs ? `?${qs}` : ""}`,
  );
}

/** One request with its full intake form (footage, refs, script, notes…) — the list only carries triage fields. */
export async function getClientRequest(
  workspaceId: string,
  requestId: string,
): Promise<ApiResponse<ClientRequestDetailResponse>> {
  return apiFetch<ClientRequestDetailResponse>(`${requestsPath(workspaceId)}/${encodeURIComponent(requestId)}`);
}

/** Number of unresolved client requests — for a nav/inbox badge. */
export async function getClientRequestUnreadCount(
  workspaceId: string,
): Promise<ApiResponse<number>> {
  return apiFetch<number>(`${requestsPath(workspaceId)}/unread-count`);
}

/**
 * Accept a request — creates an unassigned Task ("Đang đợi giao") carrying the
 * request's title, client and desired deadline. Fails only if already accepted.
 */
export async function acceptClientRequest(
  workspaceId: string,
  requestId: string,
): Promise<ApiResponse<ClientRequestAcceptResponse>> {
  return apiFetch<ClientRequestAcceptResponse>(
    `${requestsPath(workspaceId)}/${encodeURIComponent(requestId)}/accept`,
    { method: "POST" },
  );
}

/** Reject (decline) a request with an optional note. A rejected request can still be accepted later. */
export async function rejectClientRequest(
  workspaceId: string,
  requestId: string,
  payload: RejectClientRequestRequest = {},
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `${requestsPath(workspaceId)}/${encodeURIComponent(requestId)}/reject`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}
