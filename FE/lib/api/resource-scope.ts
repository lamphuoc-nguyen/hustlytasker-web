/** Explicit content identity: callers never infer a folder from its display name. */
export function projectResourcePath(workspaceId: string, clientId: number, section: string, folderId?: string | null) {
  const root = `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`
  return folderId
    ? `${root}/project-folders/${encodeURIComponent(folderId)}/${section}`
    : `${root}/crm/clients/${clientId}/${section}`
}
