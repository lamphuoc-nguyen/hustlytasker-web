"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import { ApiError, getBrandFolders, getClients, getProjectFolders } from "@/lib/api"
import type { BrandFolderResponse, ClientResponse, ProjectFolderResponse } from "@/lib/api"


/** One node of the sidebar's project tree: a root client (brand) or one of its sub-clients (campaigns). */
export interface ClientNode {
  id: number
  name: string
  parentId: number | null
  /** V57 — the brand folder this root client is filed under; null = the tree's top level. Roots only. */
  brandFolderId: string | null
  children: ClientNode[]
  /** The row as the API returned it, for components that take a whole `ClientResponse` (e.g. the share dialog). */
  raw: ClientResponse
}

interface ClientTreeValue {
  /** Root clients in the backend's own order (`sortOrder`), each with its sub-clients. */
  roots: ClientNode[]
  /**
   * The same list exactly as the API returned it, for the several views that want
   * `ClientResponse[]` rather than the tree. They used to call `getClients` themselves — on the
   * board that meant three identical requests for one page — and this is already fetched.
   */
  clients: ClientResponse[]
  byId: Map<number, ClientNode>
  loading: boolean
  error: string | null
  /** False until the caller is a workspace member. An editor's list is already cut to their own projects server-side. */
  enabled: boolean
  /** Workspace ADMIN+: may create, rename, move and delete brands, projects and folders. An editor reads the tree. */
  canManage: boolean
  reload: () => void
  /** Swap in one client returned by a write (rename, group change) without refetching everything. */
  applyUpdate: (client: ClientResponse) => void
  /** V57 — the agency's brand folders in tree order; the sidebar's headings. */
  brandFolders: BrandFolderResponse[]
  /** Refetch after creating, renaming or deleting a brand folder. */
  reloadBrandFolders: () => void
  /** The folder list has answered for this workspace (even if it failed) — before that, "no such folder" isn't known yet. */
  brandFoldersLoaded: boolean
  /** Project subfolders per project (client id), in their saved order — the tree and the Folders view share them. */
  foldersByClient: Map<number, ProjectFolderResponse[]>
  /** Refetch folders after a folder write or after tasks were filed (counts change). */
  reloadFolders: () => void
  /** The folder list has answered for this workspace (even if it failed) — until then "not in the list" means "not known yet". */
  foldersLoaded: boolean
  /** The subfolder the project page is showing (its `?folder=`), so the tree can highlight it; null elsewhere. */
  activeFolderId: string | null
  setActiveFolderId: (folderId: string | null) => void
}

const NO_FOLDERS: ProjectFolderResponse[] = []
const NO_BRAND_FOLDERS: BrandFolderResponse[] = []

const ClientTreeContext = createContext<ClientTreeValue | null>(null)

function toNode(c: ClientResponse): ClientNode {
  return {
    id: c.id,
    name: c.name,
    parentId: c.parentId,
    brandFolderId: c.parentId == null ? c.brandFolderId : null,
    children: (c.subsidiaries ?? []).map(toNode),
    raw: c,
  }
}

/**
 * The workspace's client tree, fetched once for the whole dashboard — the sidebar tree, the navbar
 * breadcrumb and the project page all read the same list instead of each calling `getClients`.
 */
export function ClientTreeProvider({
  workspaceId,
  enabled,
  canManage,
  accessKey = "",
  children,
}: {
  workspaceId: string | null
  enabled: boolean
  canManage: boolean
  accessKey?: string
  children: React.ReactNode
}) {
  const [reloadKey, setReloadKey] = useState(0)
  // Each result remembers which request it answers. Another workspace's result reads as "still loading" rather
  // than showing the wrong clients, but a reload of the same workspace keeps the list it has until the new one
  // lands: blanking it made every reader (the project page) drop to its loading state and unmount what it held
  // open — the create-task dialog then reopened, reloaded again, and looped.
  const accessPrefix = `${workspaceId}#${accessKey}#`
  const requestKey = workspaceId && enabled ? `${accessPrefix}${reloadKey}` : null
  const [result, setResult] = useState<{ key: string; clients: ClientResponse[]; error: string | null } | null>(null)
  const current =
    result && requestKey && workspaceId && result.key.startsWith(accessPrefix) ? result : null
  const clients = useMemo(() => current?.clients ?? [], [current])
  const error = current?.error ?? null
  const loading = requestKey !== null && current === null

  useEffect(() => {
    if (!requestKey || !workspaceId) return
    let cancelled = false
    getClients(workspaceId)
      .then((res) => {
        if (!cancelled) setResult({ key: requestKey, clients: res.data, error: null })
      })
      .catch((err) => {
        if (!cancelled) {
          const message = err instanceof ApiError ? err.message : "Failed to load clients."
          setResult({ key: requestKey, clients: [], error: message })
        }
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, workspaceId])

  const reload = useCallback(() => setReloadKey((k) => k + 1), [])

  // Folders: same keyed-result pattern as the clients above, with their own reload counter.
  const [folderReloadKey, setFolderReloadKey] = useState(0)
  const folderKey = workspaceId && enabled ? `${accessPrefix}${folderReloadKey}` : null
  const [folderResult, setFolderResult] = useState<{ key: string; folders: ProjectFolderResponse[] } | null>(null)
  // A reload keeps showing the previous list until the new one lands (no flicker in the tree); another workspace doesn't.
  const folderResultHere = folderResult && workspaceId && folderResult.key.startsWith(accessPrefix) ? folderResult : null
  const folders = folderResultHere?.folders ?? NO_FOLDERS
  const foldersLoaded = folderResultHere !== null

  useEffect(() => {
    if (!folderKey || !workspaceId) return
    let cancelled = false
    getProjectFolders(workspaceId)
      .then((res) => {
        if (!cancelled) setFolderResult({ key: folderKey, folders: res.data })
      })
      .catch(() => {
        // The tree and the Folders view just show no subfolders; the page's own writes still report errors.
        if (!cancelled) setFolderResult({ key: folderKey, folders: [] })
      })
    return () => {
      cancelled = true
    }
  }, [folderKey, workspaceId])

  const reloadFolders = useCallback(() => setFolderReloadKey((k) => k + 1), [])

  // V57 — brand folders, the same keyed-result pattern again: a heading list is small, and it changes only when
  // someone edits it, so it is fetched once per workspace and re-read on demand.
  const [brandFolderReloadKey, setBrandFolderReloadKey] = useState(0)
  const brandFolderKey = workspaceId && enabled ? `${accessPrefix}${brandFolderReloadKey}` : null
  const [brandFolderResult, setBrandFolderResult] =
    useState<{ key: string; folders: BrandFolderResponse[] } | null>(null)
  const brandFolderResultHere =
    brandFolderResult && workspaceId && brandFolderResult.key.startsWith(accessPrefix)
      ? brandFolderResult
      : null
  const brandFoldersHere = brandFolderResultHere?.folders ?? NO_BRAND_FOLDERS
  const brandFoldersLoaded = brandFolderResultHere !== null

  useEffect(() => {
    if (!brandFolderKey || !workspaceId) return
    let cancelled = false
    getBrandFolders(workspaceId)
      .then((res) => {
        if (!cancelled) setBrandFolderResult({ key: brandFolderKey, folders: res.data })
      })
      .catch(() => {
        // No headings rather than no tree: every brand simply shows at the top level.
        if (!cancelled) setBrandFolderResult({ key: brandFolderKey, folders: [] })
      })
    return () => {
      cancelled = true
    }
  }, [brandFolderKey, workspaceId])

  const reloadBrandFolders = useCallback(() => setBrandFolderReloadKey((k) => k + 1), [])
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null)

  const applyUpdate = useCallback((updated: ClientResponse) => {
    setResult((prev) =>
      prev && {
        ...prev,
        clients: prev.clients.map((root) => {
          // The write returns the row without `subsidiaries` — keep the ones already loaded.
          if (root.id === updated.id) return { ...root, ...updated, subsidiaries: root.subsidiaries }
          if (!root.subsidiaries?.some((s) => s.id === updated.id)) return root
          return {
            ...root,
            subsidiaries: root.subsidiaries.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)),
          }
        }),
      }
    )
  }, [])

  const value = useMemo<ClientTreeValue>(() => {
    const roots = clients.map(toNode)
    const byId = new Map<number, ClientNode>()
    for (const root of roots) {
      byId.set(root.id, root)
      for (const child of root.children) byId.set(child.id, child)
    }
    const foldersByClient = new Map<number, ProjectFolderResponse[]>()
    for (const folder of folders) {
      const list = foldersByClient.get(folder.clientId)
      if (list) list.push(folder)
      else foldersByClient.set(folder.clientId, [folder])
    }
    return {
      roots,
      clients,
      byId,
      loading,
      error,
      enabled,
      canManage,
      reload,
      applyUpdate,
      brandFolders: brandFoldersHere,
      reloadBrandFolders,
      brandFoldersLoaded,
      foldersByClient,
      reloadFolders,
      foldersLoaded,
      activeFolderId,
      setActiveFolderId,
    }
  }, [
    clients,
    loading,
    error,
    enabled,
    canManage,
    reload,
    applyUpdate,
    brandFoldersHere,
    reloadBrandFolders,
    brandFoldersLoaded,
    folders,
    reloadFolders,
    foldersLoaded,
    activeFolderId,
  ])

  return <ClientTreeContext.Provider value={value}>{children}</ClientTreeContext.Provider>
}

export function useClientTree() {
  const ctx = useContext(ClientTreeContext)
  if (!ctx) throw new Error("useClientTree must be used within ClientTreeProvider")
  return ctx
}

/**
 * The tree when there is one — for a part of the dashboard that reads it only to add context (a brand and project name
 * beside a task) and must still render without it.
 */
export function useClientTreeIfAny(): ClientTreeValue | null {
  return useContext(ClientTreeContext)
}

/** The Folders view of a project, opened on one subfolder (or the project's top level). */
export function projectFolderHref(clientId: number, folderId?: string | null) {
  return `/dashboard/projects/${clientId}?view=folders${folderId ? `&folder=${encodeURIComponent(folderId)}` : ""}`
}

/** VX-NAV-FOLDER-SAVED — the folder-scope page: Global View narrowed to one brand folder. */
export function brandFolderHref(folderId: string) {
  return `/dashboard/brand-folders/${encodeURIComponent(folderId)}`
}

/** `/dashboard/brand-folders/{id}` → that id, else null — so the tree can mark the open heading. */
export function brandFolderIdFromPath(pathname: string): string | null {
  const match = /^\/dashboard\/brand-folders\/([^/?#]+)/.exec(pathname)
  return match ? decodeURIComponent(match[1]) : null
}

/** `/dashboard/projects/{id}` → that id, else null. */
export function projectIdFromPath(pathname: string): number | null {
  const match = /^\/dashboard\/projects\/(\d+)/.exec(pathname)
  return match ? Number(match[1]) : null
}

/** Where a task sits in the tree, for the task list's Brand / Project / Sub-folder columns. */
export interface TaskPlace {
  brand: { id: number; name: string } | null
  /** The campaign under the brand; null for a task filed straight on a brand (its own project). */
  project: { id: number; name: string } | null
  subfolder: string | null
}

export function taskPlace(
  byId: Map<number, ClientNode>,
  foldersByClient: Map<number, ProjectFolderResponse[]>,
  clientId: number | null,
  projectFolderId: string | null
): TaskPlace {
  const node = clientId == null ? undefined : byId.get(clientId)
  if (!node) return { brand: null, project: null, subfolder: null }
  const parent = node.parentId == null ? undefined : byId.get(node.parentId)
  const root = parent ?? node
  const folder = projectFolderId ? foldersByClient.get(node.id)?.find((f) => f.id === projectFolderId) : undefined
  return {
    brand: { id: root.id, name: root.name },
    project: parent ? { id: node.id, name: node.name } : null,
    subfolder: folder?.name ?? null,
  }
}

/**
 * Breadcrumb trail for a project: its brand folder (if it is in one), its parent brand (for a campaign), then
 * itself. Empty when the id isn't in the tree (still loading, or not visible to this user).
 */
export function projectTrail(
  byId: Map<number, ClientNode>,
  id: number | null,
  /** V57 — the agency's folders, to name the one the brand is filed under. */
  brandFolders: BrandFolderResponse[] = [],
) {
  const node = id == null ? undefined : byId.get(id)
  if (!node) return { folder: null as BrandFolderResponse | null, nodes: [] as ClientNode[] }
  const parent = node.parentId == null ? undefined : byId.get(node.parentId)
  const root = parent ?? node
  return {
    // The whole folder, not just its name: the crumb links to the folder's own page (VX-NAV-FOLDER-SAVED).
    folder: brandFolders.find((f) => f.id === root.brandFolderId) ?? null,
    nodes: parent ? [parent, node] : [node],
  }
}
