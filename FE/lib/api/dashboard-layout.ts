/**
 * Dashboard widget panel layout, saved per account (`/api/v1/users/me/dashboard-layout`) so a user's arrangement
 * follows them across browsers and devices, and two accounts on one browser don't share it.
 */

import { apiFetch } from "./client";
import type { ApiResponse, DashboardLayoutResponse, SaveDashboardLayoutRequest } from "./types";

const PATH = "/api/v1/users/me/dashboard-layout";

/** Never 404s — `widgets: null` means the caller hasn't saved a layout yet. */
export async function getDashboardLayout(): Promise<ApiResponse<DashboardLayoutResponse>> {
  return apiFetch<DashboardLayoutResponse>(PATH);
}

/**
 * Overwrites the caller's layout. Sent with `keepalive` so a save fired as the page is being closed or reloaded —
 * right after a drag — still reaches the server.
 */
export async function saveDashboardLayout(
  payload: SaveDashboardLayoutRequest,
): Promise<ApiResponse<DashboardLayoutResponse>> {
  return apiFetch<DashboardLayoutResponse>(PATH, {
    method: "PUT",
    body: JSON.stringify(payload),
    keepalive: true,
  });
}
