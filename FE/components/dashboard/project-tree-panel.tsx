"use client"

import { Fragment, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { hotkeysCoreFeature, syncDataLoaderFeature } from "@headless-tree/core"
import { useTree } from "@headless-tree/react"
import {
  ArrowUpDown,
  Building2,
  LayoutList,
  ListFilter,
  Check,
  ChevronLeft,
  ExternalLink,
  FolderClosed,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import {
  ApiError,
  createBrandFolder,
  createProjectFolder,
  deleteBrandFolder,
  deleteClient,
  getProfileMembers,
  renameBrandFolder,
  renameClient,
  setBrandFolder,
  setClientBrandKind,
} from "@/lib/api"
import type { BrandFolderResponse, BrandKind } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { canManageWorkspace } from "@/lib/access"
import type { FolderResponse } from "@/lib/api/profile-folders"
import { monthFolderHref, withFolderScope } from "@/lib/folder-navigation"
import CreateWorkspaceDialog from "@/components/dashboard/create-workspace-dialog"
import AddExistingClientDialog from "@/components/dashboard/add-existing-client-dialog"
import { SIDEBAR_TOGGLE_SHORTCUT } from "@/lib/hooks/use-sidebar-minimized"
import {
  brandFolderHref,
  brandFolderIdFromPath,
  projectFolderHref,
  projectIdFromPath,
  useClientTree,
  type ClientNode,
} from "@/lib/hooks/use-client-tree"
import { Tree, TreeItem, TreeItemLabel } from "@/components/reui/tree"
import { toast } from "@/components/ui/toast"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import CreateClientDialog from "@/components/dashboard/create-client-dialog"
import ImportBrandsDialog from "@/components/dashboard/import-brands-dialog"
import { useStoredString } from "@/lib/hooks/use-stored-preference"
import { joinWithOr } from "@/lib/dashboard-nav"
import { LOCK_BADGE_GROUP, LOCKED_ENTRY_TONE, LockBadge } from "@/components/ui/lock-badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useExplainTip } from "@/components/dashboard/account-menu"

const EXPANDED_KEY = "velox-project-tree-expanded"
/** A stored list never grows without bound (ids of deleted clients linger harmlessly until trimmed). */
const MAX_EXPANDED = 300

function readExpanded(): string | null {
  try {
    return localStorage.getItem(EXPANDED_KEY)
  } catch {
    return null
  }
}

/** The stored open rows; nothing stored (or unreadable) = the groups open, as the tree has always started. */
function parseExpanded(raw: string | null): string[] {
  if (raw) {
    try {
      const list = JSON.parse(raw)
      if (Array.isArray(list)) return list.filter((x): x is string => typeof x === "string")
    } catch {
      // Fall through to the default.
    }
  }
  // Nothing stored yet: nothing is forced open — the folders a person uses open themselves as they click.
  return []
}

const TREE_INDENT = 16
const ROOT_ID = "projects-root"
const GROUP_PREFIX = "group:"
const CLIENT_PREFIX = "client:"
const FOLDER_PREFIX = "folder:"
const MONTH_PREFIX = "month:"
/** V57 — the drawn cap, matched to the server's (BRAND_FOLDER_LIMIT). */
const MAX_BRAND_FOLDERS = 50

type SortMode = "custom" | "name"

type TreeRow =
  | { kind: "root"; name: string; children: string[] }
  | { kind: "month"; name: string; folder: FolderResponse; children: string[] }
  | { kind: "group"; name: string; folder: BrandFolderResponse; children: string[] }
  | { kind: "client"; name: string; node: ClientNode; children?: string[] }
  | { kind: "folder"; name: string; clientId: number; folderId: string; children?: undefined }

const byName = (a: ClientNode, b: ClientNode) => a.name.localeCompare(b.name)

const RENAME_HELP = "Everything filed under it keeps its place — only the name changes."

/**
 * The Projects panel beside the rail: groups → brands (root clients) → campaigns (sub-clients). A
 * campaign is a sub-client for now (decision A) — the page it opens is `/dashboard/projects/{clientId}`.
 */
/** Global View's two levels: tasks (the default) or projects on a board (`?level=project`). */
function LevelToggle() {
  const pathname = usePathname()
  const params = useSearchParams()
  return <LevelToggleLink projectLevel={pathname === "/dashboard/tasks" && params.get("level") === "project"} />
}

function LevelToggleLink({ projectLevel }: { projectLevel: boolean }) {
  return (
    <Link
      href={projectLevel ? "/dashboard/tasks" : "/dashboard/tasks?level=project"}
      className={cn(
        "flex h-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors",
        projectLevel
          ? "border-primary/40 bg-primary/10 text-foreground"
          : "border-sidebar-border text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
      )}
    >
      {projectLevel ? <LayoutList className="size-3.5" /> : <FolderOpen className="size-3.5" />}
      {projectLevel ? "Task Level View" : "Project Level View"}
    </Link>
  )
}

export default function ProjectTreePanel({
  brand,
  onMinimize,
}: {
  brand: string
  onMinimize: () => void
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { workspaceId, profile, profileFolders = [], selectedFolderId, selectFolder, addWorkspace, loading: foldersLoading } = useActiveWorkspace()
  const [createMonthOpen, setCreateMonthOpen] = useState(false)
  const [includeFolderId, setIncludeFolderId] = useState<string | null>(null)
  const canCreateFolder = profile?.role === "OWNER" || profile?.role === "ADMIN"
  const inFolder = Boolean(selectedFolderId && selectedFolderId === workspaceId)
  const {
    roots,
    loading,
    error,
    canManage,
    reload,
    applyUpdate,
    brandFolders,
    reloadBrandFolders,
    foldersByClient,
    reloadFolders,
    activeFolderId,
  } = useClientTree()

  const [sort, setSort] = useState<SortMode>("custom")
  const [query, setQuery] = useState<string | null>(null)
  const [createParent, setCreateParent] = useState<{ id: number; name: string } | null | undefined>(undefined)
  /**
   * Video review R1 (V07) — the brand folder whose menu said "New brand": the brand is made in THAT folder (not the one
   * open on screen). The global "+ › Brand" clears it, so a brand made there lands at the root.
   */
  const [createFolder, setCreateFolder] = useState<{ id: string; name: string } | null>(null)
  /** VX-NAV-ADD-001 — "Project" from the + , where the brand is still to be chosen. */
  const [createProject, setCreateProject] = useState(false)
  /** VX-NAV-IMPORT-001 — brands and projects from a CSV. */
  const [importOpen, setImportOpen] = useState(false)
  // VX-NAV-FOLDER-CREATE-001 — the brand folder dialogs: create, rename, delete.
  const [folderDialog, setFolderDialog] = useState<{ mode: "create" } | { mode: "rename"; folder: BrandFolderResponse } | null>(null)
  const [folderName, setFolderName] = useState("")
  const [folderToDelete, setFolderToDelete] = useState<BrandFolderResponse | null>(null)
  // VX-NAV-PROJECT-ACTIONS-001 / VX-NAV-BRAND-ACTIONS-001 — the node menu's own dialogs.
  const [renaming, setRenaming] = useState<ClientNode | null>(null)
  const [renameDraft, setRenameDraft] = useState("")
  const [subfolderFor, setSubfolderFor] = useState<ClientNode | null>(null)
  const [subfolderName, setSubfolderName] = useState("")
  const [deleting, setDeleting] = useState<ClientNode | null>(null)
  const [busyNode, setBusyNode] = useState(false)
  const [nodeError, setNodeError] = useState<string | null>(null)

  const activeId = projectIdFromPath(pathname)
  /** VX-NAV-FOLDER-SAVED-001 — the folder whose own page is open, so its heading reads as the place you are in. */
  const openFolderId = brandFolderIdFromPath(pathname)
  const needle = query?.trim().toLowerCase() ?? ""

  const rows = useMemo<Record<string, TreeRow>>(() => {
    const matches = (n: ClientNode) => !needle || n.name.toLowerCase().includes(needle)
    // A brand stays visible when one of its campaigns matches, so the match has somewhere to sit.
    const visibleRoots = roots
      .map((root) => ({ ...root, children: matches(root) ? root.children : root.children.filter(matches) }))
      .filter((root) => matches(root) || root.children.length > 0)
    const sorted = sort === "name" ? [...visibleRoots].sort(byName) : visibleRoots

    const result: Record<string, TreeRow> = {}
    const clientId = (n: ClientNode) => CLIENT_PREFIX + n.id
    // A project's subfolders sit under it, after its campaigns (one level — folders hold no folders).
    const folderRows = (n: ClientNode) =>
      (foldersByClient.get(n.id) ?? []).map((folder) => {
        const id = FOLDER_PREFIX + folder.id
        result[id] = { kind: "folder", name: folder.name, clientId: n.id, folderId: folder.id }
        return id
      })
    for (const root of sorted) {
      const children = sort === "name" ? [...root.children].sort(byName) : root.children
      result[clientId(root)] = {
        kind: "client",
        name: root.name,
        node: root,
        children: [...children.map(clientId), ...folderRows(root)],
      }
      for (const child of children) {
        const folders = folderRows(child)
        result[clientId(child)] = { kind: "client", name: child.name, node: child, children: folders }
      }
    }

    // V57 — the headings are rows of their own now, so an EMPTY folder still shows: it was made to be filled,
    // and a folder that vanishes until something is in it can't be dragged into.
    const top: string[] = []
    for (const folder of brandFolders) {
      const members = sorted.filter((r) => r.brandFolderId === folder.id)
      result[GROUP_PREFIX + folder.id] = {
        kind: "group",
        name: folder.name,
        folder,
        children: members.map(clientId),
      }
      top.push(GROUP_PREFIX + folder.id)
    }
    top.push(...sorted.filter((r) => !r.brandFolderId).map(clientId))
    const monthRows = profileFolders.map((folder) => {
      const id = MONTH_PREFIX + folder.id
      result[id] = { kind: "month", name: folder.name, folder,
        children: folder.id === workspaceId && selectedFolderId === folder.id ? top : [] }
      return id
    })
    result[ROOT_ID] = { kind: "root", name: "", children: monthRows }
    return result
  }, [roots, sort, needle, foldersByClient, brandFolders, profileFolders, workspaceId, selectedFolderId])

  // VX-D31: which brands/campaigns are open survives leaving Projects (and a reload), per browser.
  const [storedExpanded, setStoredExpanded] = useStoredString(EXPANDED_KEY)
  const expandedItems = useMemo(() => parseExpanded(storedExpanded), [storedExpanded])
  const setExpandedItems = useCallback(
    (update: string[] | ((prev: string[]) => string[])) => {
      const next = typeof update === "function" ? update(parseExpanded(readExpanded())) : update
      setStoredExpanded(JSON.stringify(next.slice(0, MAX_EXPANDED)))
    },
    [setStoredExpanded]
  )

  const tree = useTree<TreeRow>({
    state: { expandedItems },
    setExpandedItems,
    indent: TREE_INDENT,
    rootItemId: ROOT_ID,
    getItemName: (item) => item.getItemData().name,
    isItemFolder: (item) => {
      const data = item.getItemData()
      return data?.kind === "month" || data?.kind === "group" || (data?.kind === "client" && (data.children?.length ?? 0) > 0)
    },
    dataLoader: {
      // Never undefined — the sync loader throws on a missing item.
      getItem: (id) => rows[id] ?? { kind: "root", name: "", children: [] },
      getChildren: (id) => rows[id]?.children ?? [],
    },
    onPrimaryAction: (item) => {
      const data = item.getItemData()
      if (data.kind === "month") { selectFolder(data.folder.id); router.push(monthFolderHref(data.folder.id)) }
      if (data.kind === "group") router.push(withFolderScope(brandFolderHref(data.folder.id), workspaceId))
      if (data.kind === "client") router.push(withFolderScope(`/dashboard/projects/${data.node.id}`, workspaceId))
      if (data.kind === "folder") router.push(withFolderScope(projectFolderHref(data.clientId, data.folderId), workspaceId))
    },
    features: [syncDataLoaderFeature, hotkeysCoreFeature],
  })

  // Same reason as the Files rail: the tree only re-reads children lists on rebuildTree().
  const structureKey = Object.entries(rows)
    .map(([id, row]) => `${id}:${row.name}:${row.children?.join(",") ?? ""}`)
    .join("|")
  useEffect(() => {
    tree.rebuildTree()
  }, [tree, structureKey])

  useEffect(() => {
    if (!selectedFolderId || !rows[MONTH_PREFIX + selectedFolderId]) return
    const item = tree.getItemInstance(MONTH_PREFIX + selectedFolderId)
    if (!item.isExpanded()) item.expand()
  }, [selectedFolderId, rows, tree])

  // Opening a campaign (or a subfolder) by URL reveals it: expand its brand, that brand's group, and — for a
  // folder — the project it sits in.
  useEffect(() => {
    if (activeId == null) return
    for (const root of roots) {
      const inBrand = root.id === activeId || root.children.some((c) => c.id === activeId)
      if (!inBrand) continue
      const ids = [root.brandFolderId && GROUP_PREFIX + root.brandFolderId]
      if (root.id !== activeId || activeFolderId) ids.push(CLIENT_PREFIX + root.id)
      if (activeFolderId && root.id !== activeId) ids.push(CLIENT_PREFIX + activeId)
      for (const id of ids) {
        if (!id || !rows[id]) continue
        const instance = tree.getItemInstance(id)
        if (!instance.isExpanded()) instance.expand()
      }
    }
  }, [activeId, activeFolderId, roots, rows, tree])

  // A search shows every match, so open everything while it's active — and put the tree back as it was afterwards, so
  // a search doesn't leave every brand open next time.
  const beforeSearch = useRef<string[] | null>(null)
  useEffect(() => {
    if (!needle) {
      if (beforeSearch.current) {
        setExpandedItems(beforeSearch.current)
        beforeSearch.current = null
      }
      return
    }
    if (!beforeSearch.current) beforeSearch.current = parseExpanded(readExpanded())
    for (const [id, row] of Object.entries(rows)) {
      if (row.kind === "root" || !row.children?.length) continue
      const instance = tree.getItemInstance(id)
      if (!instance.isExpanded()) instance.expand()
    }
  }, [needle, rows, tree, setExpandedItems])

  // VX-E01: a brand is a client's or the agency's own. Becoming internal is refused while a portal link is live.
  async function submitFolderDialog() {
    if (!workspaceId || !folderDialog) return
    const name = folderName.trim()
    if (!name) return
    setBusyNode(true)
    setNodeError(null)
    try {
      if (folderDialog.mode === "create") {
        const { data } = await createBrandFolder(workspaceId, { name })
        // The new folder is empty, so it would otherwise be a silent line in the tree: open it and say it is there.
        setExpandedItems((prev) => [...prev, GROUP_PREFIX + data.id])
        toast.add({ type: "success", title: `Brand group “${data.name}” created`, description: "Move brands into it from their ... menu." })
      } else {
        await renameBrandFolder(workspaceId, folderDialog.folder.id, { name })
      }
      reloadBrandFolders()
      setFolderDialog(null)
      setFolderName("")
    } catch (err) {
      setNodeError(err instanceof ApiError ? err.message : "Couldn't save the brand group.")
    } finally {
      setBusyNode(false)
    }
  }

  /** Deletes the heading; the brands inside come back to the top level, which the server does, not a loop here. */
  async function submitFolderDelete() {
    if (!workspaceId || !folderToDelete) return
    setBusyNode(true)
    setNodeError(null)
    try {
      await deleteBrandFolder(workspaceId, folderToDelete.id)
      reloadBrandFolders()
      reload()
      // Standing on the folder's own page when it goes: leave before it becomes a dead route.
      if (openFolderId === folderToDelete.id) router.push("/dashboard/tasks")
      setFolderToDelete(null)
    } catch (err) {
      setNodeError(err instanceof ApiError ? err.message : "Couldn't delete the brand group.")
    } finally {
      setBusyNode(false)
    }
  }

  /** Files a brand under a folder, or takes it out of one. */
  async function changeBrandFolder(node: ClientNode, folderId: string | null) {
    if (!workspaceId) return
    try {
      const res = await setBrandFolder(workspaceId, node.id, { brandFolderId: folderId })
      applyUpdate(res.data)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't move the brand",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  async function submitRename() {
    if (!workspaceId || !renaming) return
    const name = renameDraft.trim()
    if (!name || name === renaming.name) {
      setRenaming(null)
      return
    }
    setBusyNode(true)
    setNodeError(null)
    try {
      await renameClient(workspaceId, renaming.id, { name })
      reload()
      setRenaming(null)
    } catch (err) {
      setNodeError(err instanceof ApiError ? err.message : "Couldn't rename it.")
    } finally {
      setBusyNode(false)
    }
  }

  async function submitSubfolder() {
    if (!workspaceId || !subfolderFor) return
    const name = subfolderName.trim()
    if (!name) return
    setBusyNode(true)
    setNodeError(null)
    try {
      const { data } = await createProjectFolder(workspaceId, { clientId: subfolderFor.id, name })
      reloadFolders()
      const target = subfolderFor
      setSubfolderFor(null)
      setSubfolderName("")
      router.push(withFolderScope(projectFolderHref(target.id, data.id), workspaceId))
    } catch (err) {
      setNodeError(err instanceof ApiError ? err.message : "Couldn't create the sub project.")
    } finally {
      setBusyNode(false)
    }
  }

  /** Soft delete — the project goes to the Clients trash, where it can be restored inside the retention window. */
  async function submitDelete() {
    if (!workspaceId || !deleting) return
    setBusyNode(true)
    setNodeError(null)
    try {
      await deleteClient(workspaceId, deleting.id)
      reload()
      setDeleting(null)
      router.push("/dashboard/tasks")
    } catch (err) {
      setNodeError(err instanceof ApiError ? err.message : "Couldn't delete it.")
    } finally {
      setBusyNode(false)
    }
  }

  async function changeBrandKind(node: ClientNode, kind: BrandKind) {
    if (!workspaceId) return
    try {
      const res = await setClientBrandKind(workspaceId, node.id, kind)
      applyUpdate(res.data)
    } catch (err) {
      toast.add({
        type: "error",
        title: kind === "INTERNAL" ? "Couldn't make it internal" : "Couldn't make it a client brand",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  // What each name dialog does waits behind a (?) after its title (and stays the dialog's description).
  const folderDialogTitle = folderDialog?.mode === "rename" ? "Rename brand group" : "Create brand group"
  const folderDialogHelp =
    folderDialog?.mode === "rename"
      ? "The brands inside keep their place — only the heading changes."
      : "Group brands inside this folder."
  const renameTitle = renaming?.parentId == null ? "Rename brand" : "Rename project"
  const subfolderHelp = `Group tasks inside “${subfolderFor?.name ?? ""}” with a sub project.`

  return (
    <div className="flex h-full w-[246px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex h-12 items-center px-4">
        <Link href="/dashboard/tasks" className="font-heading text-lg font-bold tracking-tight">
          {brand}
        </Link>
      </div>

      <div className="flex items-center gap-1 px-2 pb-2">
        {query === null ? (
          <>
            <button
              type="button"
              title="Search projects"
              onClick={() => setQuery("")}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            >
              <Search className="size-4" />
            </button>
            <Link
              href="/dashboard/tasks"
              className={cn(
                "min-w-0 flex-1 truncate rounded-md px-1.5 py-1 text-sm font-semibold",
                pathname === "/dashboard/tasks" ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60"
              )}
            >
              Global View
            </Link>
          </>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-1 rounded-md border border-border bg-background px-1.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery(null)}
              placeholder="Find a project..."
              className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <button type="button" title="Close search" onClick={() => setQuery(null)} className="text-muted-foreground">
              <X className="size-3.5" />
            </button>
          </div>
        )}
        {/* D2 (WP3.B): creating anything here — a folder, a brand group, a brand or a project — is the agency's
            Owners' and Admins' (folders: `canCreateFolder`; every client-tree write is also team ADMIN+ on the server,
            the same rule as the project page's `canEditProject`). Anyone else sees the + locked, with the reason, instead
            of a menu the server refuses. Not known yet (no agency loaded): no + at all. */}
        {profile && !canCreateFolder && <LockedCreateButton profileId={profile.id} />}
        {canCreateFolder && (
          /* VX-NAV-ADD-001 — the + says what each thing IS before you pick it, because "brand" and "project" are
             two levels of the same tree and the wrong one is only obvious afterwards.
             A root Folder owns a month or collection; a Brand group organizes brands inside it. */
          <DropdownMenu>
            <DropdownMenuTrigger
              title="New brand or project"
              aria-label="New brand or project"
              // An outline square, not lime: the page beside the tree holds the view's one lime action (D12).
              className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Plus className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuItem disabled={!canCreateFolder} onClick={() => setCreateMonthOpen(true)}>
                <FolderClosed aria-hidden="true" />
                <span className="flex flex-col">Folder
                  <span className="text-xs text-muted-foreground">Organize a month or a collection of work</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!inFolder || !canManage || brandFolders.length >= MAX_BRAND_FOLDERS}
                onClick={() => { setFolderName(""); setNodeError(null); setFolderDialog({ mode: "create" }) }}>
                <FolderPlus aria-hidden="true" />
                <span className="flex flex-col">Brand group
                  <span className="text-xs text-muted-foreground">Group brands inside the selected folder</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!inFolder || !canManage} onClick={() => setIncludeFolderId(workspaceId)}>
                <Plus aria-hidden="true" />Add existing brand or project
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!inFolder || !canManage}
                onClick={() => {
                  setCreateFolder(null)
                  setCreateParent(null)
                }}
              >
                <Building2 aria-hidden="true" />
                <span className="flex flex-col">
                  Brand
                  <span className="text-xs text-muted-foreground">A client you produce content for</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!inFolder || !canManage || roots.length === 0} onClick={() => setCreateProject(true)}>
                <FolderOpen aria-hidden="true" />
                <span className="flex flex-col">
                  Project
                  <span className="text-xs text-muted-foreground">
                    {roots.length === 0 ? "Create a brand first" : "Lives inside a brand — holds tasks"}
                  </span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!inFolder || !canManage} onClick={() => setImportOpen(true)}>
                <Upload aria-hidden="true" />
                <span className="flex flex-col">
                  Import
                  <span className="text-xs text-muted-foreground">Bring in brands &amp; projects from CSV</span>
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {foldersLoading ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">Loading…</p>
        ) : error && inFolder ? (
          <div className="px-2 py-3 text-xs text-muted-foreground">
            {error}{" "}
            <button type="button" onClick={reload} className="underline underline-offset-2">
              Retry
            </button>
          </div>
        ) : loading && roots.length === 0 && profileFolders.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">Loading…</p>
        ) : profileFolders.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            {canCreateFolder ? "No folders yet — add one with +." : "No folders available."}
          </p>
        ) : (
          <Tree indent={TREE_INDENT} tree={tree}>
            {tree.getItems().map((item) => {
              const id = item.getId()
              const data = item.getItemData()
              const node = data.kind === "client" ? data.node : null
              const isRoot = node?.parentId == null
              const isSelected =
                data.kind === "month"
                  ? data.folder.id === selectedFolderId && activeId == null && !openFolderId
                  : data.kind === "group"
                  ? data.folder.id === openFolderId
                  : data.kind === "folder"
                    ? data.folderId === activeFolderId
                    : node != null && node.id === activeId && !activeFolderId

              return (
                <Fragment key={id}>
                  <div
                    style={{ "--tree-padding": `${item.getItemMeta().level * TREE_INDENT}px` } as React.CSSProperties}
                    className="group/row relative flex flex-col not-last:pb-0.5"
                  >
                    <TreeItem item={item} data-selected={isSelected} className="not-last:pb-0">
                      <TreeItemLabel
                        className={cn(
                          // Rows sit on the sidebar's own tint — no bg-background mask (see files-view's rail).
                          "w-full bg-transparent py-1.5 text-[13px] hover:bg-sidebar-accent/60",
                          "in-data-[selected=true]:bg-sidebar-accent in-data-[selected=true]:font-semibold in-data-[selected=true]:text-sidebar-accent-foreground",
                          node && "pe-8"
                        )}
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          {data.kind === "month" ? (
                            item.isExpanded() ? <FolderOpen className="size-4 text-muted-foreground" /> : <FolderClosed className="size-4 text-muted-foreground" />
                          ) : data.kind === "group" ? null : data.kind === "folder" ? (
                            <FolderClosed className="size-4 text-muted-foreground" />
                          ) : isRoot && node?.raw.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element -- the brand's image (VX-E01), a public WebP
                            <img src={node.raw.logoUrl} alt="" className="size-4 rounded-sm object-cover" />
                          ) : isRoot ? (
                            <Building2 className="size-4 text-muted-foreground" />
                          ) : item.isExpanded() ? (
                            <FolderOpen className="size-4 text-muted-foreground" />
                          ) : (
                            <FolderClosed className="size-4 text-muted-foreground" />
                          )}
                          <span
                            className={cn(
                              "min-w-0 flex-1 truncate text-left",
                              data.kind === "group" && "text-xs font-medium text-muted-foreground"
                            )}
                          >
                            {item.getItemName()}
                          </span>
                          {isRoot && node?.raw.sample && (
                            <span className="shrink-0 rounded bg-muted px-1 text-xs font-medium text-muted-foreground">
                              Sample
                            </span>
                          )}
                        </span>
                      </TreeItemLabel>
                    </TreeItem>

                    {/* VX-NAV-FOLDER-SAVED-001 — a heading is a thing now, so it has the actions a thing has. */}
                    {data.kind === "month" && canManageWorkspace(data.folder.myRole) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger aria-label={`${data.name} folder actions`}
                          className="absolute top-1/2 right-1 z-20 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100">
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-60">
                          <DropdownMenuItem onClick={() => { selectFolder(data.folder.id); router.push(monthFolderHref(data.folder.id)) }}>
                            <FolderOpen aria-hidden="true" />Open folder
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setIncludeFolderId(data.folder.id)}>
                            <Plus aria-hidden="true" />Add existing brand or project
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}

                    {canManage && data.kind === "group" && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={`${data.name} actions`}
                          className={cn(
                            "absolute top-1/2 right-1 z-20 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
                            "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100"
                          )}
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-52">
                          <DropdownMenuItem render={<Link href={brandFolderHref(data.folder.id)} />}>
                            <ExternalLink aria-hidden="true" />
                            Open brand group
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => {
                              setFolderName(data.folder.name)
                              setNodeError(null)
                              setFolderDialog({ mode: "rename", folder: data.folder })
                            }}
                          >
                            <Pencil aria-hidden="true" />
                            Rename brand group
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              setCreateFolder({ id: data.folder.id, name: data.folder.name })
                              setCreateParent(null)
                            }}
                          >
                            <Building2 aria-hidden="true" />
                            New brand
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => {
                              setNodeError(null)
                              setFolderToDelete(data.folder)
                            }}
                          >
                            <Trash2 aria-hidden="true" />
                            Delete brand group
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}

                    {canManage && node && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={`${node.name} actions`}
                          className={cn(
                            "absolute top-1/2 right-1 z-20 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
                            "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100",
                            isSelected && "opacity-100"
                          )}
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-52">
                          {/* VX-NAV-PROJECT-ACTIONS-001 / VX-NAV-BRAND-ACTIONS-001 — the drawn menus. "Manage
                              Members" isn't here: there is no per-project membership to manage — who can open a
                              project is their workspace role (VX-R10) — so the agency's team page is what the
                              account menu offers instead of a per-row panel that couldn't do anything. */}
                          <DropdownMenuItem
                            onClick={() => {
                              setRenameDraft(node.name)
                              setNodeError(null)
                              setRenaming(node)
                            }}
                          >
                            <Pencil aria-hidden="true" />
                            {isRoot ? "Rename brand" : "Rename project"}
                          </DropdownMenuItem>
                          {!isRoot && (
                            <DropdownMenuItem
                              onClick={() => {
                                setSubfolderName("")
                                setNodeError(null)
                                setSubfolderFor(node)
                              }}
                            >
                              <FolderPlus aria-hidden="true" />
                              New sub project
                            </DropdownMenuItem>
                          )}
                          {isRoot && (
                            <DropdownMenuItem onClick={() => setCreateParent({ id: node.id, name: node.name })}>
                              <Plus aria-hidden="true" />
                              New project
                            </DropdownMenuItem>
                          )}
                          {isRoot && (
                            <DropdownMenuSub>
                              <DropdownMenuSubTrigger>Move to brand group</DropdownMenuSubTrigger>
                              <DropdownMenuSubContent className="w-52">
                                {brandFolders.map((folder) => (
                                  <DropdownMenuItem
                                    key={folder.id}
                                    onClick={() => void changeBrandFolder(node, folder.id)}
                                  >
                                    {folder.name}
                                    {node.brandFolderId === folder.id && (
                                      <Check className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
                                    )}
                                  </DropdownMenuItem>
                                ))}
                                <DropdownMenuItem onClick={() => void changeBrandFolder(node, null)}>
                                  No folder
                                  {!node.brandFolderId && (
                                    <Check className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                {/* Making the folder from here saves going to the + and back. */}
                                <DropdownMenuItem
                                  disabled={brandFolders.length >= MAX_BRAND_FOLDERS}
                                  onClick={() => {
                                    setFolderName("")
                                    setNodeError(null)
                                    setFolderDialog({ mode: "create" })
                                  }}
                                >
                                  <Plus aria-hidden="true" />
                                  New brand group…
                                </DropdownMenuItem>
                              </DropdownMenuSubContent>
                            </DropdownMenuSub>
                          )}
                          {isRoot && (
                            <DropdownMenuSub>
                              <DropdownMenuSubTrigger>Brand type</DropdownMenuSubTrigger>
                              <DropdownMenuSubContent className="w-52">
                                {(["CLIENT", "INTERNAL"] as const).map((kind) => (
                                  <DropdownMenuItem key={kind} onClick={() => changeBrandKind(node, kind)}>
                                    {kind === "CLIENT" ? "Client" : "Internal brand"}
                                    {(node.raw.brandKind ?? "CLIENT") === kind && (
                                      <Check className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
                                    )}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuSubContent>
                            </DropdownMenuSub>
                          )}
                          {isRoot && <DropdownMenuSeparator />}
                          <DropdownMenuItem render={<Link href="/dashboard/clients" />}>
                            <ExternalLink aria-hidden="true" />
                            Manage in Clients
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => {
                              setNodeError(null)
                              setDeleting(node)
                            }}
                          >
                            <Trash2 aria-hidden="true" />
                            {isRoot ? "Delete brand" : "Delete project"}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </Fragment>
              )
            })}
          </Tree>
        )}
      </div>

      {/* As on the reference: the level toggle, then Filter · Sort · Minimize in one row. */}
      <div className="mx-3 flex flex-col gap-2 border-t border-sidebar-border py-3 text-xs">
        <Suspense fallback={<LevelToggleLink projectLevel={false} />}>
          <LevelToggle />
        </Suspense>
        <div className="flex items-center gap-1.5">
          <span
            className="flex h-7 min-w-0 flex-1 items-center gap-1 rounded-md border border-sidebar-border px-2 text-muted-foreground"
            title="Filter: active brands and projects (archived ones are in Trash)"
          >
            <ListFilter className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Active</span>
          </span>
          <button
            type="button"
            onClick={() => setSort((s) => (s === "custom" ? "name" : "custom"))}
            title={`Sort: ${sort === "custom" ? "Custom" : "A–Z"}`}
            className="flex h-7 min-w-0 flex-1 items-center gap-1 rounded-md border border-sidebar-border px-2 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <ArrowUpDown className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{sort === "custom" ? "Custom" : "A–Z"}</span>
          </button>
          <button
            type="button"
            onClick={onMinimize}
            aria-expanded
            aria-label="Minimize sidebar"
            aria-keyshortcuts={SIDEBAR_TOGGLE_SHORTCUT.aria}
            title={`Collapse to the icon rail (${SIDEBAR_TOGGLE_SHORTCUT.label})`}
            className="flex size-7 shrink-0 items-center justify-center rounded-md border border-sidebar-border text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <ChevronLeft className="size-3.5" />
          </button>
        </div>
      </div>

      {profile && <CreateWorkspaceDialog profileId={profile.id} open={createMonthOpen} onOpenChange={setCreateMonthOpen}
        onCreated={(folder) => { addWorkspace(folder); router.push(monthFolderHref(folder.id)) }} />}
      {includeFolderId && <AddExistingClientDialog workspaceId={includeFolderId} open
        onOpenChange={(open) => !open && setIncludeFolderId(null)} onAdded={() => { reload(); reloadFolders() }} />}

      {workspaceId && createParent !== undefined && (
        <CreateClientDialog
          open
          onOpenChange={(open) => {
            if (open) return
            setCreateParent(undefined)
            setCreateFolder(null)
          }}
          workspaceId={workspaceId}
          parent={createParent}
          brandFolder={createParent === null ? createFolder : null}
          onCreated={(client) => {
            reload()
            router.push(withFolderScope(`/dashboard/projects/${client.id}`, workspaceId))
          }}
        />
      )}

      {/* VX-NAV-FOLDER-CREATE-001 — "Create brand group": one required name, Create disabled until it has one. */}
      <Dialog open={folderDialog !== null} onOpenChange={(open) => !open && !busyNode && setFolderDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>{folderDialogTitle}</DialogTitle>
              <HelpTip topic={folderDialogTitle} content={folderDialogHelp} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{folderDialogHelp}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              void submitFolderDialog()
            }}
          >
            <Label htmlFor="velox-brand-folder-name">Brand group name</Label>
            <Input
              id="velox-brand-folder-name"
              autoFocus
              value={folderName}
              maxLength={60}
              onChange={(e) => {
                setFolderName(e.target.value)
                setNodeError(null)
              }}
              placeholder="e.g. Retainer clients"
            />
            {nodeError && <p className="text-xs text-destructive">{nodeError}</p>}
          </form>
          <DialogFooter>
            <Button variant="ghost" disabled={busyNode} onClick={() => setFolderDialog(null)}>
              Cancel
            </Button>
            <Button disabled={busyNode || !folderName.trim()} onClick={() => void submitFolderDialog()}>
              {busyNode ? "Saving…" : folderDialog?.mode === "rename" ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deleting a heading is not deleting what is under it — said plainly, because from a tree it looks the same. */}
      <Dialog open={folderToDelete !== null} onOpenChange={(open) => !open && !busyNode && setFolderToDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete brand group &ldquo;{folderToDelete?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              Only the heading goes. The brands filed under it move back to the top of the tree, with their projects,
              tasks and files untouched.
            </DialogDescription>
          </DialogHeader>
          {nodeError && <p className="text-xs text-destructive">{nodeError}</p>}
          <DialogFooter>
            <Button variant="ghost" disabled={busyNode} onClick={() => setFolderToDelete(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busyNode} onClick={() => void submitFolderDelete()}>
              {busyNode ? "Deleting…" : "Delete brand group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* VX-NAV-PROJECT-ACTIONS-001 — rename, in place. */}
      <Dialog open={renaming !== null} onOpenChange={(open) => !open && !busyNode && setRenaming(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>{renameTitle}</DialogTitle>
              <HelpTip topic={renameTitle} content={RENAME_HELP} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{RENAME_HELP}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              void submitRename()
            }}
          >
            <Input
              autoFocus
              value={renameDraft}
              maxLength={100}
              onChange={(e) => {
                setRenameDraft(e.target.value)
                setNodeError(null)
              }}
              aria-label="Name"
            />
            {nodeError && <p className="text-xs text-destructive">{nodeError}</p>}
          </form>
          <DialogFooter>
            <Button variant="ghost" disabled={busyNode} onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button disabled={busyNode || !renameDraft.trim()} onClick={() => void submitRename()}>
              {busyNode ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* VX-NAV-SUBFOLDER-CREATE-001 — a sub-folder groups this project's TASKS. Raw files live in Storage, and
          saying which of the two this is stops it being used for the other. */}
      <Dialog open={subfolderFor !== null} onOpenChange={(open) => !open && !busyNode && setSubfolderFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>Create sub project</DialogTitle>
              <HelpTip topic="Create sub project" content={subfolderHelp} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{subfolderHelp}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              void submitSubfolder()
            }}
          >
            <Label htmlFor="velox-subfolder-name">Sub project name</Label>
            <Input
              id="velox-subfolder-name"
              autoFocus
              value={subfolderName}
              maxLength={80}
              onChange={(e) => {
                setSubfolderName(e.target.value)
                setNodeError(null)
              }}
              placeholder="e.g. Production"
            />
            {nodeError && <p className="text-xs text-destructive">{nodeError}</p>}
          </form>
          <DialogFooter>
            <Button variant="ghost" disabled={busyNode} onClick={() => setSubfolderFor(null)}>
              Cancel
            </Button>
            <Button disabled={busyNode || !subfolderName.trim()} onClick={() => void submitSubfolder()}>
              {busyNode ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete says what it does to everything below it, because from the tree that isn't visible. */}
      <Dialog open={deleting !== null} onOpenChange={(open) => !open && !busyNode && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Delete {deleting?.parentId == null ? "brand" : "project"} &ldquo;{deleting?.name}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              It moves to the Brands tab of Trash with everything under it — its
              {deleting?.parentId == null ? " projects, their tasks" : " tasks"} and their files — across every folder of the agency.
              It can be restored from there. Nothing is erased today.
            </DialogDescription>
          </DialogHeader>
          {nodeError && <p className="text-xs text-destructive">{nodeError}</p>}
          <DialogFooter>
            <Button variant="ghost" disabled={busyNode} onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busyNode} onClick={() => void submitDelete()}>
              {busyNode ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {workspaceId && (
        <ImportBrandsDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          workspaceId={workspaceId}
          existing={roots.map((root) => ({
            id: root.id,
            name: root.name,
            children: root.children.map((child) => ({ name: child.name })),
          }))}
          onImported={reload}
        />
      )}

      {createProject && workspaceId && (
        <CreateClientDialog
          open
          onOpenChange={(open) => !open && setCreateProject(false)}
          workspaceId={workspaceId}
          parent={null}
          brandOptions={roots.map((root) => ({ id: root.id, name: root.name }))}
          onCreated={(client) => {
            reload()
            router.push(withFolderScope(`/dashboard/projects/${client.id}`, workspaceId))
          }}
        />
      )}
    </div>
  )
}

/** At most this many names after "Ask …". */
const MAX_ASK_NAMES = 3

/**
 * Who may create here, and the second rule brands and projects add: every client-tree write is team ADMIN+ AND folder
 * OWNER/ADMIN on the server (`ClientServiceImpl.createClient` / `requireFolderWriter`); creating a folder is team
 * ADMIN+ (`canCreateFolder`). Role words are the UI's names for those roles.
 */
export const CREATE_LOCKED_REASON =
  "Locked: open to agency Owners and Admins. Brands and projects also need the Owner or Supervisor role in their folder."

/**
 * The agency's Owners by name — the people who can make someone an agency Admin. Read once, and only after someone asked
 * why the + is locked (`profileId` stays null until then). The viewer is never among them: an Owner's + isn't locked.
 */
function useAgencyOwnerNames(profileId: string | null): string[] {
  const [state, setState] = useState<{ profileId: string; names: string[] } | null>(null)
  useEffect(() => {
    if (!profileId) return
    let cancelled = false
    getProfileMembers(profileId)
      .then(({ data }) => {
        if (cancelled) return
        const names = data
          .filter((member) => member.role === "OWNER")
          .map((member) => member.displayName || member.username)
          .filter((name): name is string => !!name)
        setState({ profileId, names: names.slice(0, MAX_ASK_NAMES) })
      })
      .catch(() => {
        // No names: the reason still reads in full, without "Ask …".
      })
    return () => {
      cancelled = true
    }
  }, [profileId])
  return state && state.profileId === profileId ? state.names : []
}

/**
 * The tree's + for someone who isn't an agency Owner or Admin (D2): in its place, not lime (it opens nothing), on the
 * locked entry's paper with a dashed edge and the glowing corner lock — `aria-disabled`, reachable with Tab and read as
 * "New brand or project, locked". The reason is its description and a tooltip (hover, focus, a press or a tap).
 */
function LockedCreateButton({ profileId }: { profileId: string }) {
  const descriptionId = useId()
  const [askWanted, setAskWanted] = useState(false)
  const tip = useExplainTip(() => setAskWanted(true))
  const names = useAgencyOwnerNames(askWanted ? profileId : null)
  const sentence = names.length > 0 ? `${CREATE_LOCKED_REASON} Ask ${joinWithOr(names)}.` : CREATE_LOCKED_REASON
  return (
    <>
      <Tooltip open={tip.open} onOpenChange={tip.onOpenChange}>
        <TooltipTrigger
          closeOnClick={false}
          render={
            <button
              type="button"
              data-access="locked"
              aria-label="New brand or project, locked"
              aria-disabled="true"
              aria-describedby={descriptionId}
              {...tip.triggerProps}
              className={cn(
                "relative flex size-7 shrink-0 items-center justify-center rounded-md border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                LOCK_BADGE_GROUP,
                LOCKED_ENTRY_TONE.surface,
                LOCKED_ENTRY_TONE.edge,
                LOCKED_ENTRY_TONE.name,
                LOCKED_ENTRY_TONE.cursor
              )}
            />
          }
        >
          <Plus className="size-4" aria-hidden="true" />
          <LockBadge className="absolute -top-2 -right-2" />
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" className="block max-w-[min(300px,calc(100vw-2rem))] text-pretty">
          {sentence}
        </TooltipContent>
      </Tooltip>
      {/* The reason for assistive tech, whether or not the tooltip shows. */}
      <span id={descriptionId} hidden>
        {sentence}
      </span>
    </>
  )
}
