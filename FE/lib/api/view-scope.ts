/** Location is always sent to the server, which intersects it with the caller's current permission. */
export interface ViewLocation {
  clientId?: number
  projectFolderId?: string
}

export function viewQuery(periodId: string | undefined, location: ViewLocation = {}): string {
  const query = new URLSearchParams()
  if (periodId) query.set("periodId", periodId)
  if (location.clientId !== undefined) query.set("clientId", String(location.clientId))
  if (location.projectFolderId) query.set("projectFolderId", location.projectFolderId)
  return query.size ? `?${query}` : ""
}
