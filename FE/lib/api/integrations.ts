/**
 * integrationService — personal cloud connections per workspace (/api/v1/workspaces/{id}/integrations, P2).
 *
 * ⚠️ Unlike the rest of the API these endpoints answer with bare bodies (no `ApiResponse` envelope, and 204 on
 * disconnect), so the wrappers here return the data itself.
 *
 * Connecting is an OAuth round trip: `connectIntegration` returns the provider's consent URL, the browser goes
 * there, and the backend's callback sends it back to `/auth/oauth2/callback?integration=…&status=…`.
 */

import { ApiError, apiFetchBare } from "./client";
import type { ConnectIntegrationResponse, IntegrationResponse, ScanFolderResponse } from "./types";

/** The providers the backend can connect. Frame.io uses static tokens and has no connect flow. */
export type IntegrationProvider = "google" | "dropbox";

function integrationsPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/integrations`;
}

/** Your own connections in this workspace — other members connect their own accounts. Workspace MEMBER. */
export async function getIntegrations(workspaceId: string): Promise<IntegrationResponse[]> {
  return (await apiFetchBare<IntegrationResponse[]>(integrationsPath(workspaceId))) ?? [];
}

/** Starts connecting (or reconnecting) a provider; send the browser to the returned URL. 5 per minute. */
export async function connectIntegration(workspaceId: string, provider: IntegrationProvider): Promise<string> {
  const body = await apiFetchBare<ConnectIntegrationResponse>(
    `${integrationsPath(workspaceId)}/${encodeURIComponent(provider)}/connect`,
    { method: "POST" },
  );
  if (!body?.authorizationUrl) throw new ApiError(500, "The server didn't return a sign-in link.");
  return body.authorizationUrl;
}

/** Revokes the connection at the provider (best effort) and removes it here. */
export async function disconnectIntegration(workspaceId: string, provider: string): Promise<void> {
  await apiFetchBare<null>(`${integrationsPath(workspaceId)}/${encodeURIComponent(provider)}`, {
    method: "DELETE",
  });
}

/**
 * Turns every file in a cloud folder link into a new task named after the file (max 200 files). Uses your
 * connection for that provider if you have one. Only Google Drive is implemented server-side (others ⇒ 1258).
 * 10 per minute.
 */
export async function scanCloudFolder(workspaceId: string, cloudLink: string): Promise<ScanFolderResponse> {
  const body = await apiFetchBare<ScanFolderResponse>(`${integrationsPath(workspaceId)}/scan`, {
    method: "POST",
    body: JSON.stringify({ cloudLink }),
  });
  if (!body) throw new ApiError(500, "The server didn't return a result.");
  return body;
}
