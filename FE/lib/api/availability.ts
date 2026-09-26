/**
 * availabilityService — typed wrappers around /api/v1/workspaces/{id}/availability (P1).
 *
 * What the backend checks when a task is created or assigned with an assignee
 * (at the task's deadline, or now if it has none):
 *  1. A time-off / extra-hours exception covering that time wins (time off beats extra hours).
 *  2. Otherwise weekly working hours: with none set at all you're always available;
 *     once any are set, only an active day's window counts.
 *  3. An hour marked BUSY on that day's hour grid always makes you unavailable.
 *
 * Everyone only ever writes their own schedule; workspace ADMINs can read the whole team's.
 * All five writes share one limit of 60 per hour per person.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  AvailabilityWeekResponse,
  SaveDailyAvailabilityRequest,
  ScheduleExceptionRequest,
  UpsertScheduleRuleRequest,
} from "./types";

function availabilityPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/availability`;
}

/** `start`/`end` are local date-times (`YYYY-MM-DDTHH:mm:ss`); they only window exceptions and hour grids — rules always come back whole. */
function rangeQuery(start: string, end: string): string {
  return `?${new URLSearchParams({ start, end }).toString()}`;
}

/** Your own rules, plus exceptions and hour grids dated within the range. Workspace MEMBER. */
export async function getMyAvailability(
  workspaceId: string,
  start: string,
  end: string,
): Promise<ApiResponse<AvailabilityWeekResponse>> {
  return apiFetch<AvailabilityWeekResponse>(`${availabilityPath(workspaceId)}/me${rangeQuery(start, end)}`);
}

/** Everyone's rules, plus exceptions and hour grids dated within the range. Workspace ADMIN. */
export async function getTeamAvailability(
  workspaceId: string,
  start: string,
  end: string,
): Promise<ApiResponse<AvailabilityWeekResponse>> {
  return apiFetch<AvailabilityWeekResponse>(`${availabilityPath(workspaceId)}/admin${rangeQuery(start, end)}`);
}

/** Set (or replace) your working hours for one weekday. Today or later only applies to hour grids, not here. */
export async function upsertScheduleRule(
  workspaceId: string,
  payload: UpsertScheduleRuleRequest,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${availabilityPath(workspaceId)}/rules`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

/** Remove one of your weekday rules. */
export async function deleteScheduleRule(workspaceId: string, ruleId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${availabilityPath(workspaceId)}/rules/${encodeURIComponent(ruleId)}`, {
    method: "DELETE",
  });
}

/** Add 1–50 time-off / extra-hours entries at once. */
export async function createScheduleExceptions(
  workspaceId: string,
  exceptions: ScheduleExceptionRequest[],
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${availabilityPath(workspaceId)}/exceptions/batch`, {
    method: "POST",
    body: JSON.stringify({ exceptions }),
  });
}

/** Remove one of your time-off / extra-hours entries. */
export async function deleteScheduleException(
  workspaceId: string,
  exceptionId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${availabilityPath(workspaceId)}/exceptions/${encodeURIComponent(exceptionId)}`, {
    method: "DELETE",
  });
}

/** Save your hour grid for one day (today or later). */
export async function saveDailyAvailability(
  workspaceId: string,
  payload: SaveDailyAvailabilityRequest,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${availabilityPath(workspaceId)}/me/daily`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}
