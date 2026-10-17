/** Root folders retain the original workspace ID. */
export function monthFolderHref(workspaceId: string): string {
  return `/dashboard/folders/${encodeURIComponent(workspaceId)}`
}

export function folderScopeFromLocation(pathname: string, params: Pick<URLSearchParams, "get">): string | null {
  const match = /^\/dashboard\/folders\/([^/]+)\/?$/.exec(pathname)
  if (match) {
    try { return decodeURIComponent(match[1]) } catch { return match[1] }
  }
  return params.get("folderScope") || null
}

/** Retain subfolder, view and task query parameters when linking into a source folder. */
export function withFolderScope(href: string, workspaceId: string | null | undefined): string {
  if (!workspaceId) return href
  const [pathAndQuery, hash] = href.split("#", 2)
  const [pathname, query] = pathAndQuery.split("?", 2)
  const params = new URLSearchParams(query)
  params.set("folderScope", workspaceId)
  return `${pathname}?${params}${hash ? `#${hash}` : ""}`
}
