import { apiFetch } from "./client"
export const RESOURCE_SLOTS = ["RAW_FOOTAGE", "BROLLS", "COLLECT_FILES", "SUBMISSION_FOLDER", "REFERENCES"] as const
export type ResourceSlot = typeof RESOURCE_SLOTS[number] | "SCRIPT"
export interface ResourceInput {
  slot: ResourceSlot
  kind: "URL" | "FILE" | "LIBRARY_ASSET" | "LIBRARY_FOLDER"
  /** Typed content (free text or a URL); URL remains the compatible API kind. */
  url?: string | null
  resourceFileId?: string | null
  libraryAssetId?: string | null
  libraryFolderId?: string | null
  label?: string | null
}
export interface ResourceFileInfo { id: string; fileName: string; sizeBytes: number; contentType: string }
export interface TaskResourceItem extends ResourceInput { id: string; taskId: string; sortOrder: number; file?: ResourceFileInfo | null; available: boolean }
export interface ResourceTicket { id: string; putUrl: string | null; parts: { partNumber: number; url: string }[]; partSizeBytes: number; contentType: string; status: "PENDING" | "READY"; expiresAt: string }
const path = (id: string) => `/api/v1/tasks/${encodeURIComponent(id)}/resources`
export const getTaskResources = (id: string) => apiFetch<TaskResourceItem[]>(path(id))
export const addTaskResource = (id: string, item: ResourceInput) => apiFetch<TaskResourceItem>(path(id), { method: "POST", body: JSON.stringify(item) })
export const updateTaskResource = (id: string, itemId: string, item: ResourceInput) => apiFetch<TaskResourceItem>(`${path(id)}/${encodeURIComponent(itemId)}`, { method: "PATCH", body: JSON.stringify(item) })
export const removeTaskResource = (id: string, itemId: string) => apiFetch<void>(`${path(id)}/${encodeURIComponent(itemId)}`, { method: "DELETE" })
export const orderTaskResources = (id: string, slot: ResourceSlot, ids: string[]) => apiFetch<TaskResourceItem[]>(`${path(id)}/order`, { method: "PUT", body: JSON.stringify({ slot, ids }) })
export function initiateResourceFile(workspaceId: string, file: File, key: string, taskId?: string) {
  return apiFetch<ResourceTicket>(taskId ? `/api/v1/tasks/${encodeURIComponent(taskId)}/resource-files/initiate` : "/api/v1/review/resource-files/initiate", {
    method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify({ workspaceId, fileName: file.name, contentType: file.type || "application/octet-stream", sizeBytes: file.size }),
  })
}
export const completeResourceFile = (id: string, parts: { partNumber: number; etag: string }[]) => apiFetch<ResourceFileInfo>(`/api/v1/review/resource-files/${encodeURIComponent(id)}/complete`, { method: "POST", body: JSON.stringify({ parts }) })
export const resourceDownloadUrl = (id: string) => apiFetch<{ url: string }>(`/api/v1/review/resource-files/${encodeURIComponent(id)}/download-url`)
