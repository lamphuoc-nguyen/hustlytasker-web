import { apiFetch } from "./client"
import type { ApiResponse } from "./types"

// ─── Project pages (V59, /crm/clients/{id}/pages) — "+ New page" ─────────────

export type ClientPageKind = "DOCUMENT" | "LINKS"
export type ClientPageSection = "PRODUCTION" | "MANAGEMENT"

export interface ClientPageLink {
  label: string
  url: string
}

/** A DOCUMENT has `content` (HTML) and no links; a LINKS page has `links` and empty content. */
export interface ClientPageResponse {
  id: string
  clientId: number
  kind: ClientPageKind
  section: ClientPageSection
  title: string
  content: string
  links: ClientPageLink[]
  createdById: string | null
  updatedById: string | null
  createdAt: string
  updatedAt: string
}

/** `kind` is required to create and ignored on update. */
export interface ClientPageRequest {
  kind?: ClientPageKind
  section?: ClientPageSection
  title: string
  content?: string
  links?: ClientPageLink[]
}

/** Backend errors for pages. */
export const CLIENT_PAGE_NOT_FOUND = 1500
export const CLIENT_PAGE_LIMIT = 1501

const pagesPath = (workspaceId: string, clientId: number) =>
  `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/crm/clients/${clientId}/pages`

/** Workspace ADMIN+. Oldest first. */
export async function getClientPages(workspaceId: string, clientId: number): Promise<ApiResponse<ClientPageResponse[]>> {
  return apiFetch<ClientPageResponse[]>(pagesPath(workspaceId, clientId))
}

/** Profile ADMIN+. At most 20 pages per project. */
export async function createClientPage(
  workspaceId: string,
  clientId: number,
  payload: ClientPageRequest
): Promise<ApiResponse<ClientPageResponse>> {
  return apiFetch<ClientPageResponse>(pagesPath(workspaceId, clientId), {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function updateClientPage(
  workspaceId: string,
  clientId: number,
  pageId: string,
  payload: ClientPageRequest
): Promise<ApiResponse<ClientPageResponse>> {
  return apiFetch<ClientPageResponse>(`${pagesPath(workspaceId, clientId)}/${encodeURIComponent(pageId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  })
}

export async function deleteClientPage(
  workspaceId: string,
  clientId: number,
  pageId: string
): Promise<ApiResponse<void>> {
  return apiFetch<void>(`${pagesPath(workspaceId, clientId)}/${encodeURIComponent(pageId)}`, { method: "DELETE" })
}
