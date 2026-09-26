/**
 * analyticsService — typed wrappers around /api/v1/workspaces/{id}/analytics
 * and /leaderboard (P4). Every endpoint here is gated by the profile's plan
 * including the `ANALYTICS` feature; without it the backend answers
 * `BILLING_FEATURE_NOT_IN_PLAN` (see ./billing).
 */

import { apiFetch } from "./client";
import type {
  AnalyticsEntryResponse,
  ApiResponse,
  LeaderboardEntryResponse,
  StaffErrorTaskResponse,
  UserErrorDetailResponse,
  UserPerformanceResponse,
} from "./types";

function workspacePath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

/** Top 10 by completed revenue, already sorted. Any workspace member. */
export async function getLeaderboard(
  workspaceId: string,
): Promise<ApiResponse<LeaderboardEntryResponse[]>> {
  return apiFetch<LeaderboardEntryResponse[]>(`${workspacePath(workspaceId)}/leaderboard`);
}

/**
 * Clears the workspace's cached leaderboard (kept for 24 hours otherwise); the
 * next `getLeaderboard` recomputes it. Any workspace member, once per 30 seconds
 * per workspace — sooner answers `LEADERBOARD_REFRESH_COOLDOWN` (1245).
 */
export async function refreshLeaderboard(workspaceId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${workspacePath(workspaceId)}/leaderboard/refresh`, { method: "POST" });
}

/** Completed tasks and penalty points per person, sorted by penalty. Workspace ADMIN. */
export async function getTeamAnalytics(
  workspaceId: string,
): Promise<ApiResponse<AnalyticsEntryResponse[]>> {
  return apiFetch<AnalyticsEntryResponse[]>(`${workspacePath(workspaceId)}/analytics`);
}

/** One person's headline numbers. Workspace ADMIN, or that user themselves. */
export async function getUserPerformance(
  workspaceId: string,
  userId: string,
): Promise<ApiResponse<UserPerformanceResponse>> {
  return apiFetch<UserPerformanceResponse>(
    `${workspacePath(workspaceId)}/analytics/users/${encodeURIComponent(userId)}/performance`,
  );
}

/** One person's violations grouped by error code. Workspace ADMIN, or that user themselves. */
export async function getUserErrorDetails(
  workspaceId: string,
  userId: string,
): Promise<ApiResponse<UserErrorDetailResponse[]>> {
  return apiFetch<UserErrorDetailResponse[]>(
    `${workspacePath(workspaceId)}/analytics/users/${encodeURIComponent(userId)}/error-details`,
  );
}

/**
 * Hard-deletes one error-log entry (`errors[].id` from `getUserErrorLogs`). Workspace ADMIN.
 * The row is gone for good; the removal is recorded in the audit log.
 */
export async function deleteErrorLog(
  workspaceId: string,
  errorLogId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `${workspacePath(workspaceId)}/analytics/error-logs/${encodeURIComponent(errorLogId)}`,
    { method: "DELETE" },
  );
}

/** One person's violations grouped by task. Workspace ADMIN, or that user themselves. */
export async function getUserErrorLogs(
  workspaceId: string,
  userId: string,
): Promise<ApiResponse<StaffErrorTaskResponse[]>> {
  return apiFetch<StaffErrorTaskResponse[]>(
    `${workspacePath(workspaceId)}/analytics/users/${encodeURIComponent(userId)}/error-logs`,
  );
}
