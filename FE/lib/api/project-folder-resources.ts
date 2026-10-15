import { apiFetch } from "./client"
import type { ClientBriefResponse, ClientLinkResponse, ClientContactResponse } from "./types"
import type { ClientPageResponse } from "./client-pages"
export const folderResourceBase = (workspaceId: string, folderId: string) =>
  `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/project-folders/${encodeURIComponent(folderId)}`
export interface FolderResources {
  mode: "PENDING" | "INDEPENDENT"
  projectFolderId: string
  clientId: number
  brief: ClientBriefResponse | null
  links: ClientLinkResponse[]
  pages: ClientPageResponse[]
  contactsVisible: boolean
  contacts: ClientContactResponse[]
  storageRootId: string | null
  parentReadable: boolean
  briefVisible: boolean
  linksVisible: boolean
  pagesVisible: boolean
  filesVisible: boolean
}
export interface CopySelection {
  brief: boolean
  briefMode: "SKIP_IF_PRESENT" | "REPLACE"
  linkIds: string[]
  pageIds: string[]
  contactIds: string[]
  assetIds: string[]
  versionMode: "ALL" | "LATEST"
}
export interface CopyItem { section: string; sourceId: string; targetId: string | null; outcome: string }
export interface CopyPreview { operationId: string; sourceHash: string; items: CopyItem[] }
export interface CopyResult extends CopyPreview { status: string }
export interface CopyCatalog {
  source: {
    brief: ClientBriefResponse | null
    links: ClientLinkResponse[]
    pages: ClientPageResponse[]
    contacts: ClientContactResponse[]
    files: { id: string; name: string; mediaKind: string; versions: number; sizeBytes: number; hash: string; ready: boolean }[]
  }
  briefAllowed: boolean; linksAllowed: boolean; pagesAllowed: boolean; contactsAllowed: boolean; filesAllowed: boolean
}
export const getFolderResources = (ws: string, folder: string) => apiFetch<FolderResources>(`${folderResourceBase(ws, folder)}/resources`)
export const getFolderCopySource = (ws: string, folder: string) => apiFetch<CopyCatalog>(`${folderResourceBase(ws, folder)}/copy/source`)
export const previewFolderCopy = (ws: string, folder: string, selection: CopySelection) => apiFetch<CopyPreview>(`${folderResourceBase(ws, folder)}/copy/preview`, { method: "POST", body: JSON.stringify(selection) })
export const applyFolderCopy = (ws: string, folder: string, selection: CopySelection, sourceHash: string, key: string) =>
  apiFetch<CopyResult>(`${folderResourceBase(ws, folder)}/copy/apply`, { method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify({ selection, sourceHash }) })
export const revertFolderCopy = (ws: string, folder: string, operation: string) => apiFetch<CopyResult>(`${folderResourceBase(ws, folder)}/copy/${encodeURIComponent(operation)}/revert`, { method: "POST" })
export const activateFolder = (ws: string, folder: string) => apiFetch<null>(`${folderResourceBase(ws, folder)}/activate`, { method: "POST" })
export const deactivateFolder = (ws: string, folder: string) => apiFetch<null>(`${folderResourceBase(ws, folder)}/deactivate`, { method: "POST" })
export const activateEmptyFolders = (ws: string, folderIds: string[]) => apiFetch<null>(`/api/v1/workspaces/${encodeURIComponent(ws)}/project-folders/activate-empty`, { method: "POST", body: JSON.stringify({ folderIds }) })
export const ensureFolderStorage = (ws: string, folder: string) => apiFetch<{ id: string }>(`${folderResourceBase(ws, folder)}/storage-root`, { method: "POST" })
