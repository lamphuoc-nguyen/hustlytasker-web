/**
 * analyticsService — typed wrappers around /api/v1/workspaces/{id}/analytics
 * and /leaderboard (P4). Every endpoint here is gated by the profile's plan
 * including the `ANALYTICS` feature; without it the backend answers
 * `BILLING_FEATURE_NOT_IN_PLAN` (see ./billing).
 *
 * Round B — every read takes an optional payroll `periodId`: a period id, or `"all"` for the whole workspace. Absent =
 * the server's default: the newest OPEN period, else the newest LOCKED/CLOSED one, else (no period at all) the whole
 * workspace. An unknown or foreign id is 404 / 1603; `"none"` is not a report scope (1603). Figures are live task values.
 */

import { apiFetch } from "./client";
import { viewQuery, type ViewLocation } from "./view-scope";
import type {
  AnalyticsEntryResponse,
  ApiResponse,
  LeaderboardEntryResponse,
  PayrollReportPeriod,
  UserPerformanceResponse,
} from "./types";

function workspacePath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

/** `?periodId=…`, or nothing for the server's default period. */
function periodQuery(periodId?: PayrollReportPeriod): string {
  return periodId ? `?periodId=${encodeURIComponent(periodId)}` : "";
}

/**
 * Top 10 by completed revenue in the period scope, already sorted. Any workspace member. Cached 24 h per workspace
 * and period.
 */
export async function getLeaderboard(
  workspaceId: string,
  periodId?: PayrollReportPeriod,
  location?: ViewLocation,
): Promise<ApiResponse<LeaderboardEntryResponse[]>> {
  return apiFetch<LeaderboardEntryResponse[]>(`${workspacePath(workspaceId)}/leaderboard${viewQuery(periodId, location)}`);
}

/**
 * Clears the workspace's cached leaderboards — every period's and the whole workspace's (kept for 24 hours otherwise);
 * the next `getLeaderboard` recomputes it. Any workspace member, once per 30 seconds
 * per workspace — sooner answers `LEADERBOARD_REFRESH_COOLDOWN` (1245).
 */
export async function refreshLeaderboard(workspaceId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${workspacePath(workspaceId)}/leaderboard/refresh`, { method: "POST" });
}

/**
 * Completed tasks per person in the period scope — only people with at least one Completed task there — sorted by
 * completed tasks (most first), then name. Workspace ADMIN. A plain array: it does not say which period it covers.
 */
export async function getTeamAnalytics(
  workspaceId: string,
  periodId?: PayrollReportPeriod,
  location?: ViewLocation,
): Promise<ApiResponse<AnalyticsEntryResponse[]>> {
  return apiFetch<AnalyticsEntryResponse[]>(`${workspacePath(workspaceId)}/analytics${viewQuery(periodId, location)}`);
}

/**
 * One person's completed-task count in the period scope, with the period it covers (`periodId`, `periodName`,
 * `periodStatus`, `periodDefaulted`). Workspace ADMIN, or that user themselves.
 */
export async function getUserPerformance(
  workspaceId: string,
  userId: string,
  periodId?: PayrollReportPeriod,
): Promise<ApiResponse<UserPerformanceResponse>> {
  return apiFetch<UserPerformanceResponse>(
    `${workspacePath(workspaceId)}/analytics/users/${encodeURIComponent(userId)}/performance${periodQuery(periodId)}`,
  );
}

// Penalty points and error logs were removed from Velox (round A2): the error-details, error-logs and
// DELETE error-log routes are gone (404), so they have no client here.
