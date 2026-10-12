/**
 * VX-R02 — one account's own interface preferences (`/api/v1/users/me/preferences`), saved per account so they follow
 * the person across browsers and devices. A preference, never a permission: it only chooses which of the views someone
 * already has access to opens first.
 */

import { apiFetch } from "./client";
import type { ApiResponse, ProjectViewMode, UserPreferencesResponse } from "./types";

const PATH = "/api/v1/users/me/preferences";

/** Never 404s — `defaultProjectView: null` means the page's own default. */
export async function getUserPreferences(): Promise<ApiResponse<UserPreferencesResponse>> {
  return apiFetch<UserPreferencesResponse>(PATH);
}

/** Null clears the preference. */
export async function saveUserPreferences(
  defaultProjectView: ProjectViewMode | null,
): Promise<ApiResponse<UserPreferencesResponse>> {
  return apiFetch<UserPreferencesResponse>(PATH, {
    method: "PUT",
    body: JSON.stringify({ defaultProjectView }),
  });
}
