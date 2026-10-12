"use client"

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  ChevronRight,
  CloudUpload,
  Download,
  File as FileIcon,
  Folder,
  FolderOpen,
  FolderPlus,
  Group as GroupIcon,
  List,
  ListFilter,
  Plus,
  Search,
  Trash2,
  Ungroup,
  X,
} from "lucide-react"
import { hotkeysCoreFeature, syncDataLoaderFeature } from "@headless-tree/core"
import { useTree } from "@headless-tree/react"

import { cn } from "@/lib/utils"
import { folderDisplayName, useTaskTitles } from "@/lib/hooks/use-task-titles"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import {
  ROOT_ALIAS,
  collectSubtree,
  describeError,
  isProcessing,
  type DragSourceHandlers,
  type DropZoneHandlers,
  type MovableItem,
  type UploadItem,
} from "@/components/dashboard/files/files-shared"
import {
  CenteredSpinner,
  EmptyState,
  FileCard,
  FolderCard,
  UploadCard,
} from "@/components/dashboard/files/files-grid"
import {
  FolderNameDialog,
  MoveDialog,
  RecentlyDeletedList,
  ShareLinksList,
} from "@/components/dashboard/files/files-panels"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import {
  copyReviewItems,
  createReviewFolder,
  createReviewFolderBatch,
  deleteReviewItems,
  getReviewFolderChildren,
  getReviewImageViewUrl,
  getReviewTree,
  getReviewVersionDownloadUrl,
  groupReviewItems,
  listReviewTrash,
  moveReviewItems,
  renameReviewFolder,
  restoreReviewItems,
  createReviewShare,
  listReviewShares,
  revokeReviewShare,
  ungroupReviewFolder,
  type ReviewExplorerAssetResponse,
  type ReviewFolderResponse,
  type ReviewItemType,
  type ReviewShareLinkResponse,
  type ReviewTrashItemResponse,
  type ReviewTreeNode,
} from "@/lib/api"
import { isReviewUploadable, uploadFileToReviewLibrary } from "@/lib/review-upload"
import { downloadReviewFolder, startBrowserDownload } from "@/lib/review-folder-download"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
} from "@/components/ui/dialog"
import {
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { Tree, TreeItem, TreeItemLabel } from "@/components/reui/tree"
import AssetVersionsDialog from "@/components/dashboard/asset-versions-dialog"
import StackAssetDialog from "@/components/dashboard/stack-asset-dialog"
import {
  EMPTY_STORAGE_FILTERS,
  StorageFilterBar,
  StorageFinder,
  StorageUsage,
  storageFiltersActive,
  type StorageFilters,
} from "@/components/dashboard/storage/storage-panel"

// "assets" is the workspace root folder; `folderId` is any folder below it.
type Section = "assets" | "recently-deleted" | "share-links" | { folderId: string }

// Left-rail tree (ReUI Tree on @headless-tree). Folder rows are prefixed so a folder id can
// never collide with one of the fixed rows.
const TREE_INDENT = 20
const ROOT_ID = "files-root"
const COLLECTIONS_ID = "collections"
const SHARE_LINKS_ID = "share-links"
const FOLDER_PREFIX = "folder:"

/** Children endpoint alias for the workspace root folder (needs `workspaceId`). */
const PAGE_SIZE = 60
const TRASH_PAGE_SIZE = 50
/** Re-list while any visible asset is still uploading/encoding. */
const PROCESSING_POLL_MS = 5000
const MAX_PARALLEL_UPLOADS = 3

/** dataTransfer type for an in-page drag, so it can't be confused with files dragged in from the OS. */
const DRAG_MIME = "application/x-hustlytasker-review-item"

type ViewSize = "small" | "medium" | "large"
const VIEW_SIZE_STORAGE_KEY = "files-view-size"
const VIEW_SIZES: readonly ViewSize[] = ["small", "medium", "large"]
const GRID_CLASSES: Record<ViewSize, string> = {
  small: "grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6",
  medium: "grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4",
  large: "grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3",
}

const EMPTY_FOLDERS: ReviewTreeNode[] = []
const EMPTY_SELECTION: ReadonlySet<string> = new Set()
/** The group endpoint takes 2–200 assets at once. */
const MAX_GROUP_ASSETS = 200
/** The batch folder endpoint takes up to 250 paths per request. */
const FOLDER_BATCH_SIZE = 250

interface RailItem {
  name: string
  /** Leaf icon; folders use Folder / FolderOpen. */
  icon?: React.ComponentType<{ className?: string }>
  count?: number
  /** Present (even empty) = folder, so "Collections" stays expandable with no folders yet. */
  children?: string[]
}

interface Listing {
  key: string
  folders: ReviewFolderResponse[]
  assets: ReviewExplorerAssetResponse[]
  nextCursor: string | null
}

interface TrashListing {
  key: string
  items: ReviewTrashItemResponse[]
  nextCursor: string | null
}

interface UploadJob {
  file: File
  displayName: string
  /** null = workspace root. */
  targetFolderId: string | null
}

type NameDialogState =
  | { mode: "create"; parentId: string | undefined }
  | { mode: "rename"; folder: ReviewFolderResponse }
  | { mode: "group"; assetIds: string[] }

type ContextTarget =
  | { type: "FOLDER"; folder: ReviewFolderResponse }
  | { type: "ASSET"; asset: ReviewExplorerAssetResponse }
  | null

function isFolderSection(section: Section): section is { folderId: string } {
  return typeof section === "object"
}

function isViewSize(value: unknown): value is ViewSize {
  return typeof value === "string" && (VIEW_SIZES as readonly string[]).includes(value)
}


/**
 * Walk dropped OS entries into files (with their directory path) and every directory, empty ones included.
 * `readEntries` returns children in batches, so it's called until it comes back empty.
 */
async function scanDroppedEntries(
  entries: FileSystemEntry[]
): Promise<{ files: { file: File; dir: string[] }[]; dirs: string[][] }> {
  const files: { file: File; dir: string[] }[] = []
  const dirs: string[][] = []

  const walk = async (entry: FileSystemEntry, dir: string[]) => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))
      files.push({ file, dir })
    } else if (entry.isDirectory) {
      const path = [...dir, entry.name]
      dirs.push(path)
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
        if (batch.length === 0) break
        for (const child of batch) await walk(child, path)
      }
    }
  }

  for (const entry of entries) await walk(entry, [])
  return { files, dirs }
}

const railId = (folderId: string) => `${FOLDER_PREFIX}${folderId}`

/** Grid density, persisted per browser. */
function useFilesViewSize() {
  const [viewSize, setViewSizeState] = useState<ViewSize>("medium")

  useEffect(() => {
    // Deferred to an effect (rather than a lazy useState initializer) so the stored value doesn't fight the
    // server-rendered default during hydration — same tradeoff as useBoardWidgetPreferences.
    let stored: string | null = null
    try {
      stored = window.localStorage.getItem(VIEW_SIZE_STORAGE_KEY)
    } catch {
      // Storage blocked — keep the default.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isViewSize(stored)) setViewSizeState(stored)
  }, [])

  const setViewSize = useCallback((next: ViewSize) => {
    setViewSizeState(next)
    try {
      window.localStorage.setItem(VIEW_SIZE_STORAGE_KEY, next)
    } catch {
      // Private browsing / storage disabled — the choice just won't survive a reload.
    }
  }, [])

  return { viewSize, setViewSize }
}

/**
 * `initialFolderId` opens straight into a folder (the project page's "Raw files & assets" links here with `?folder=`);
 * `initialTrash` opens "Recently deleted" (the Trash page's Files tab, `?section=trash`).
 */
/** A task folder's name: the task's id, maybe with a " (2)" after it. */
const TASK_ID_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

export default function FilesView({
  initialFolderId,
  initialAssetId,
  initialTrash = false,
}: { initialFolderId?: string; initialAssetId?: string; initialTrash?: boolean } = {}) {
  const router = useRouter()
  const { workspaceId, workspaceRole, profile, loading: workspaceLoading } = useActiveWorkspace()
  // Editors browse read-only: the backend scopes the tree to their projects/tasks and rejects every write, share
  // link, trash and storage-overview call, so none of those controls (or fetches) exist for them here.
  const readOnly = !canManageWorkspace(workspaceRole)
  const { user: currentUser } = useCurrentUser()
  const { viewSize, setViewSize } = useFilesViewSize()
  // Velox Storage: any filter set turns the listing into a flat, workspace-wide finder (an admin-only search).
  const [storageFilters, setStorageFilters] = useState<StorageFilters>(EMPTY_STORAGE_FILTERS)
  const finding = !readOnly && storageFiltersActive(storageFilters)

  // Section is remembered per workspace, so switching workspaces never shows a folder id from the old one.
  const [sectionState, setSectionState] = useState<{ workspaceId: string | null; section: Section }>({
    workspaceId,
    section: initialFolderId ? { folderId: initialFolderId } : initialTrash ? "recently-deleted" : "assets",
  })
  const storedSection: Section = sectionState.workspaceId === workspaceId ? sectionState.section : "assets"
  // Derived rather than reset, so `?section=trash` still opens the trash once an admin's role has loaded.
  const section: Section =
    readOnly && (storedSection === "recently-deleted" || storedSection === "share-links") ? "assets" : storedSection

  const [treeState, setTreeState] = useState<{ workspaceId: string; folders: ReviewTreeNode[] } | null>(null)
  const [listing, setListing] = useState<Listing | null>(null)
  const [listingError, setListingError] = useState<{ key: string; message: string } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [trash, setTrash] = useState<TrashListing | null>(null)
  const [trashError, setTrashError] = useState<{ key: string; message: string } | null>(null)
  const [loadingMoreTrash, setLoadingMoreTrash] = useState(false)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [uploads, setUploads] = useState<UploadItem[]>([])
  // Live /r/ links (revoked ones drop out). Keyed by workspace, like the tree, so a switch never shows the old list.
  const [shareLinksState, setShareLinksState] = useState<{
    workspaceId: string
    links: ReviewShareLinkResponse[]
    nextCursor: string | null
  } | null>(null)
  const [shareLinksError, setShareLinksError] = useState<string | null>(null)
  const [shareLinksToken, setShareLinksToken] = useState(0)
  const [loadingMoreLinks, setLoadingMoreLinks] = useState(false)
  const [confirmRevokeLinkId, setConfirmRevokeLinkId] = useState<string | null>(null)
  const [revokingLinkId, setRevokingLinkId] = useState<string | null>(null)
  const shareLinks = shareLinksState?.workspaceId === workspaceId ? shareLinksState.links : null

  const [listingToken, setListingToken] = useState(0)
  const [treeToken, setTreeToken] = useState(0)
  const [trashToken, setTrashToken] = useState(0)

  const [query, setQuery] = useState("")
  const [creatingCollection, setCreatingCollection] = useState(false)
  const [newCollectionName, setNewCollectionName] = useState("")
  const [dragDepth, setDragDepth] = useState(0)
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null)

  useEffect(() => {
    if (!workspaceId || readOnly) return
    const id = workspaceId
    let cancelled = false

    async function loadShareLinks() {
      try {
        const { data } = await listReviewShares({ workspaceId: id, state: "LIVE" })
        if (cancelled) return
        setShareLinksState({ workspaceId: id, links: data.items, nextCursor: data.nextCursor })
        setShareLinksError(null)
      } catch (err) {
        if (!cancelled) setShareLinksError(describeError(err))
      }
    }

    loadShareLinks()
    return () => {
      cancelled = true
    }
  }, [workspaceId, readOnly, shareLinksToken])
  const [nameDialog, setNameDialog] = useState<NameDialogState | null>(null)
  const [moveRequest, setMoveRequest] = useState<MovableItem | null>(null)
  const [copyRequest, setCopyRequest] = useState<MovableItem | null>(null)
  const [versionsAsset, setVersionsAsset] = useState<ReviewExplorerAssetResponse | null>(null)
  const [stackSource, setStackSource] = useState<ReviewExplorerAssetResponse | null>(null)
  // Children key ("root" or a folder id) of the folder being downloaded.
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null)
  const [contextTarget, setContextTarget] = useState<ContextTarget>(null)
  // Files picked for "Group", tied to the listing they were picked in so opening another folder starts fresh.
  const [selection, setSelection] = useState<{ key: string | null; ids: ReadonlySet<string> }>({
    key: null,
    ids: EMPTY_SELECTION,
  })

  // In-page drag. Drop zones read this during dragover, since dataTransfer payloads stay hidden until drop.
  const [dragging, setDragging] = useState<MovableItem | null>(null)
  const draggingKey = dragging ? `${dragging.type}:${dragging.id}` : null
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  // Enter + the input's blur can both fire for one rail "new folder" — only the first may hit the API.
  const creatingRootFolderRef = useRef(false)

  const refreshListing = useCallback(() => setListingToken((t) => t + 1), [])
  const refreshAll = useCallback(() => {
    setListingToken((t) => t + 1)
    setTreeToken((t) => t + 1)
  }, [])

  // ─── Folder tree ───

  const folders = treeState && treeState.workspaceId === workspaceId ? treeState.folders : EMPTY_FOLDERS

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getReviewTree(workspaceId)
      .then(({ data }) => {
        if (!cancelled) setTreeState({ workspaceId, folders: data.folders })
      })
      .catch((err) => {
        if (!cancelled) toast.add({ type: "error", title: "Couldn't load folders", description: describeError(err) })
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, treeToken])

  const { rootFolder, folderById, childIds } = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]))
    const children = new Map<string, string[]>()
    for (const f of folders) {
      if (f.parentId === null) continue
      const list = children.get(f.parentId)
      if (list) list.push(f.id)
      else children.set(f.parentId, [f.id])
    }
    return { rootFolder: folders.find((f) => f.parentId === null) ?? null, folderById: byId, childIds: children }
  }, [folders])

  /** Every non-root folder in tree order, with depth below the root — for the "Move to" picker. */
  const folderOrder = useMemo(() => {
    const out: { id: string; name: string; depth: number }[] = []
    if (!rootFolder) return out
    const walk = (parentId: string, depth: number) => {
      for (const id of childIds.get(parentId) ?? []) {
        out.push({ id, name: folderById.get(id)?.name ?? "", depth })
        walk(id, depth + 1)
      }
    }
    walk(rootFolder.id, 0)
    return out
  }, [rootFolder, childIds, folderById])

  function setSection(next: Section) {
    const normalized = isFolderSection(next) && next.folderId === rootFolder?.id ? "assets" : next
    setSectionState({ workspaceId, section: normalized })
    setQuery("")
  }

  const folderKey = isFolderSection(section) ? section.folderId : section === "assets" ? ROOT_ALIAS : null
  const currentFolderId = isFolderSection(section) ? section.folderId : null
  const listingKey = workspaceId && folderKey ? `${workspaceId}:${folderKey}` : null

  function toggleAssetSelected(assetId: string) {
    setSelection((prev) => {
      const ids = new Set(prev.key === listingKey ? prev.ids : [])
      if (ids.has(assetId)) ids.delete(assetId)
      else ids.add(assetId)
      return { key: listingKey, ids }
    })
  }

  function clearSelection() {
    setSelection({ key: null, ids: EMPTY_SELECTION })
  }

  // ─── Folder contents ───

  useEffect(() => {
    if (!workspaceId || !folderKey || !listingKey) return
    let cancelled = false
    getReviewFolderChildren(folderKey, { workspaceId, limit: PAGE_SIZE })
      .then(({ data }) => {
        if (cancelled) return
        setListing({ key: listingKey, folders: data.folders, assets: data.assets, nextCursor: data.nextCursor })
        setListingError(null)
      })
      .catch((err) => {
        if (!cancelled) setListingError({ key: listingKey, message: describeError(err, "Couldn't load files.") })
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, folderKey, listingKey, listingToken])

  const currentListing = listing && listing.key === listingKey ? listing : null
  // A file linked from a task arrives as `?asset=`: it starts selected, until the first click of your own.
  const deepLinked =
    initialAssetId && currentListing?.assets.some((a) => a.id === initialAssetId) ? initialAssetId : null
  const selectedIds =
    selection.key === listingKey ? selection.ids : deepLinked ? new Set([deepLinked]) : EMPTY_SELECTION
  const currentListingError = listingError && listingError.key === listingKey ? listingError.message : null

  const hasProcessingAssets = currentListing?.assets.some((a) => isProcessing(a.currentVersion?.pipelineStatus)) ?? false
  useEffect(() => {
    if (!hasProcessingAssets) return
    const timer = setInterval(refreshListing, PROCESSING_POLL_MS)
    return () => clearInterval(timer)
  }, [hasProcessingAssets, refreshListing])

  async function loadMore() {
    if (!workspaceId || !folderKey || !currentListing?.nextCursor || loadingMore) return
    const key = currentListing.key
    setLoadingMore(true)
    try {
      const { data } = await getReviewFolderChildren(folderKey, {
        workspaceId,
        cursor: currentListing.nextCursor,
        limit: PAGE_SIZE,
      })
      setListing((prev) =>
        prev && prev.key === key
          ? { ...prev, assets: [...prev.assets, ...data.assets], nextCursor: data.nextCursor }
          : prev
      )
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't load more files", description: describeError(err) })
    } finally {
      setLoadingMore(false)
    }
  }

  // ─── Trash ───

  const trashKey = workspaceId && section === "recently-deleted" ? workspaceId : null

  useEffect(() => {
    if (!trashKey) return
    let cancelled = false
    listReviewTrash(trashKey, undefined, TRASH_PAGE_SIZE)
      .then(({ data }) => {
        if (cancelled) return
        setTrash({ key: trashKey, items: data.items, nextCursor: data.nextCursor })
        setTrashError(null)
      })
      .catch((err) => {
        if (!cancelled) setTrashError({ key: trashKey, message: describeError(err, "Couldn't load deleted items.") })
      })
    return () => {
      cancelled = true
    }
  }, [trashKey, trashToken])

  const currentTrash = trash && trash.key === trashKey ? trash : null
  const currentTrashError = trashError && trashError.key === trashKey ? trashError.message : null

  async function loadMoreTrash() {
    if (!trashKey || !currentTrash?.nextCursor || loadingMoreTrash) return
    setLoadingMoreTrash(true)
    try {
      const { data } = await listReviewTrash(trashKey, currentTrash.nextCursor, TRASH_PAGE_SIZE)
      setTrash((prev) =>
        prev && prev.key === trashKey
          ? { ...prev, items: [...prev.items, ...data.items], nextCursor: data.nextCursor }
          : prev
      )
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't load more deleted items", description: describeError(err) })
    } finally {
      setLoadingMoreTrash(false)
    }
  }

  async function restore(item: ReviewTrashItemResponse) {
    if (!workspaceId) return
    setRestoringId(item.id)
    try {
      const { data } = await restoreReviewItems({ workspaceId, items: [{ type: item.type, id: item.id }] })
      const count = data.restored.length
      toast.add({
        type: "success",
        title: count > 1 ? `Restored ${count} items` : `Restored “${item.name}”`,
        description: data.movedToRoot.length
          ? `${data.movedToRoot.length} item(s) went back to Assets because their folder is still deleted.`
          : undefined,
      })
      setTrashToken((t) => t + 1)
      refreshAll()
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't restore", description: describeError(err) })
    } finally {
      setRestoringId(null)
    }
  }

  // ─── Rail tree ───

  // A task's folder is named after the task's id (so renaming the task never breaks it) — show the task's title instead.
  const taskTitles = useTaskTitles([
    ...folders.map((f) => f.name.match(TASK_ID_PREFIX)?.[0]).filter((id): id is string => !!id),
    ...(currentListing?.folders ?? []).map((f) => f.taskId).filter((id): id is string => !!id),
  ])
  const folderName = (f: { name: string; taskId?: string | null }) =>
    folderDisplayName({ name: f.name, taskId: f.taskId ?? f.name.match(TASK_ID_PREFIX)?.[0] ?? null }, taskTitles)

  const railItems = useMemo<Record<string, RailItem>>(() => {
    const folderItems: Record<string, RailItem> = Object.fromEntries(
      folders
        .filter((f) => f.parentId !== null)
        .map((f) => [
          railId(f.id),
          {
            name: folderName(f),
            icon: Folder,
            children: f.hasChildren ? (childIds.get(f.id) ?? []).map(railId) : undefined,
          },
        ])
    )
    return {
      [ROOT_ID]: {
        name: "Files",
        children: readOnly ? ["assets", COLLECTIONS_ID] : ["assets", COLLECTIONS_ID, "recently-deleted", SHARE_LINKS_ID],
      },
      assets: { name: "Assets", icon: FolderOpen },
      [COLLECTIONS_ID]: {
        name: "Collections",
        children: rootFolder ? (childIds.get(rootFolder.id) ?? []).map(railId) : [],
      },
      ...folderItems,
      "recently-deleted": { name: "Recently Deleted", icon: Trash2 },
      [SHARE_LINKS_ID]: { name: "Share Links", children: ["all-share-links"] },
      "all-share-links": { name: "All Share Links", icon: List, count: shareLinks?.length },
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- folderName reads taskTitles, listed here
  }, [folders, childIds, rootFolder, shareLinks, taskTitles, readOnly])

  const tree = useTree<RailItem>({
    initialState: { expandedItems: [COLLECTIONS_ID, SHARE_LINKS_ID] },
    indent: TREE_INDENT,
    rootItemId: ROOT_ID,
    getItemName: (item) => item.getItemData().name,
    isItemFolder: (item) => item.getItemData()?.children !== undefined,
    dataLoader: {
      // Never undefined — the sync loader throws on a missing item.
      getItem: (itemId) => railItems[itemId] ?? { name: "" },
      getChildren: (itemId) => railItems[itemId]?.children ?? [],
    },
    onPrimaryAction: (item) => {
      const id = item.getId()
      if (id.startsWith(FOLDER_PREFIX)) {
        setSection({ folderId: id.slice(FOLDER_PREFIX.length) })
      } else if (id === "assets" || id === "recently-deleted") {
        setSection(id)
      } else if (id === "all-share-links") {
        setSection("share-links")
      }
    },
    features: [syncDataLoaderFeature, hotkeysCoreFeature],
  })

  // Names are read live, but the tree only re-reads children lists on rebuildTree()
  // (or an expand/collapse) — without this a new or moved folder wouldn't show up.
  const folderStructureKey = folders.map((f) => `${f.id}:${f.parentId}:${f.name}`).join("|")
  useEffect(() => {
    tree.rebuildTree()
  }, [tree, folderStructureKey])

  /** Ancestors below the root, top-down, for the breadcrumb and rail reveal. */
  function ancestorsOf(folderId: string): ReviewTreeNode[] {
    const chain: ReviewTreeNode[] = []
    let current = folderById.get(folderId)?.parentId ?? null
    while (current && current !== rootFolder?.id) {
      const node = folderById.get(current)
      if (!node) break
      chain.unshift(node)
      current = node.parentId
    }
    return chain
  }

  function openFolder(folderId: string) {
    setSection({ folderId })
    // Reveal the row in the rail: Collections plus every ancestor must be expanded.
    for (const id of [COLLECTIONS_ID, ...ancestorsOf(folderId).map((a) => railId(a.id))]) {
      const instance = tree.getItemInstance(id)
      if (!instance.isExpanded()) instance.expand()
    }
  }

  const activeRailId = isFolderSection(section)
    ? railId(section.folderId)
    : section === "share-links"
      ? "all-share-links"
      : section

  const railRows = tree.getItems()
  // The inline "new collection" input / empty hint sit after the last visible row under Collections.
  const collectionsIndex = railRows.findIndex((row) => row.getId() === COLLECTIONS_ID)
  let collectionsTailIndex = collectionsIndex
  if (collectionsIndex >= 0) {
    const level = railRows[collectionsIndex].getItemMeta().level
    while (
      collectionsTailIndex + 1 < railRows.length &&
      railRows[collectionsTailIndex + 1].getItemMeta().level > level
    ) {
      collectionsTailIndex++
    }
  }
  const collectionsTailId = collectionsIndex >= 0 ? railRows[collectionsTailIndex].getId() : null
  const hasCollections = rootFolder ? (childIds.get(rootFolder.id)?.length ?? 0) > 0 : false

  function startCreatingCollection() {
    const collectionsItem = tree.getItemInstance(COLLECTIONS_ID)
    if (!collectionsItem.isExpanded()) collectionsItem.expand()
    setCreatingCollection(true)
  }

  async function createCollection() {
    const name = newCollectionName.trim()
    setCreatingCollection(false)
    setNewCollectionName("")
    if (!name || !workspaceId || creatingRootFolderRef.current) return
    creatingRootFolderRef.current = true
    try {
      const { data } = await createReviewFolder({ workspaceId, name })
      refreshAll()
      setSection({ folderId: data.id })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't create collection", description: describeError(err) })
    } finally {
      creatingRootFolderRef.current = false
    }
  }

  // ─── Mutations ───

  async function submitFolderName(state: NameDialogState, name: string) {
    if (!workspaceId) return
    if (state.mode === "create") {
      const { data } = await createReviewFolder({ workspaceId, parentId: state.parentId, name })
      toast.add({ type: "success", title: `Created “${data.name}”` })
    } else if (state.mode === "group") {
      const { data } = await groupReviewItems({ workspaceId, assetIds: state.assetIds, name })
      toast.add({ type: "success", title: `Grouped ${state.assetIds.length} files into “${data.folder.name}”` })
      clearSelection()
    } else {
      await renameReviewFolder(state.folder.id, { name, expectedRowVersion: state.folder.rowVersion })
    }
    refreshAll()
  }

  /** Moves the folder's files up to its parent and deletes the (then empty) folder. */
  async function ungroupFolder(folder: ReviewFolderResponse) {
    try {
      const { data } = await ungroupReviewFolder(folder.id)
      const moved = data.movedAssetIds.length
      toast.add({
        type: "success",
        title: `Ungrouped “${folder.name}”`,
        description: `${moved} ${moved === 1 ? "file" : "files"} moved up a level.`,
      })
      refreshAll()
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't ungroup folder", description: describeError(err) })
    }
  }

  /** Throws on failure — callers decide how to surface it. */
  async function moveItem(item: MovableItem, targetFolderId: string | null) {
    if (!workspaceId) return
    await moveReviewItems({
      workspaceId,
      targetFolderId: targetFolderId ?? undefined,
      items: [{ type: item.type, id: item.id, expectedRowVersion: item.rowVersion }],
    })
    const destination = targetFolderId ? (folderById.get(targetFolderId)?.name ?? "folder") : "Assets"
    toast.add({ type: "success", title: `Moved “${item.name}” to “${destination}”` })
    refreshAll()
  }

  /** Throws on failure — the dialog shows it. Copies share the original media, so nothing is re-uploaded. */
  async function copyItem(item: MovableItem, targetFolderId: string | null) {
    if (!workspaceId) return
    const { data } = await copyReviewItems({
      workspaceId,
      targetFolderId: targetFolderId ?? undefined,
      items: [{ type: item.type, id: item.id }],
    })
    if (data.copied.length === 0) {
      throw new Error("It hasn't finished processing, so there's nothing to copy yet.")
    }
    const destination = targetFolderId ? (folderById.get(targetFolderId)?.name ?? "folder") : "Assets"
    const skipped = data.skippedAssetIds.length
    toast.add({
      type: "success",
      title: `Copied “${item.name}” to “${destination}”`,
      description: skipped
        ? `${skipped} ${skipped === 1 ? "file was" : "files were"} left out because ${skipped === 1 ? "it hasn't" : "they haven't"} finished processing.`
        : undefined,
    })
    refreshAll()
  }

  /** Called straight from a click — the folder picker in `downloadReviewFolder` needs that. */
  async function downloadFolder(key: string, name: string) {
    if (!workspaceId || downloadingKey) return
    setDownloadingKey(key)
    try {
      const result = await downloadReviewFolder(workspaceId, key)
      if (result.cancelled) return
      if (result.total === 0) {
        toast.add({ type: "info", title: `“${name}” has no finished files to download` })
      } else if (result.mode === "browser") {
        toast.add({
          type: "success",
          title: `Started ${result.total} ${result.total === 1 ? "download" : "downloads"} from “${name}”`,
          description:
            result.total > 1
              ? "Your browser may ask to allow multiple downloads. Files land in your downloads folder without their subfolders."
              : undefined,
        })
      } else if (result.failed > 0) {
        toast.add({
          type: "error",
          title: `Saved ${result.saved} of ${result.total} files from “${name}”`,
          description: "Some files couldn't be saved. Download the folder again to retry.",
        })
      } else {
        toast.add({ type: "success", title: `Saved ${result.total} ${result.total === 1 ? "file" : "files"} from “${name}”` })
      }
    } catch (err) {
      toast.add({ type: "error", title: `Couldn't download “${name}”`, description: describeError(err) })
    } finally {
      setDownloadingKey(null)
    }
  }

  /** Files `source` can be stacked onto: same kind, finished, in the folder being viewed, not from another task. */
  function stackCandidates(source: ReviewExplorerAssetResponse): ReviewExplorerAssetResponse[] {
    return (currentListing?.assets ?? []).filter(
      (a) =>
        a.id !== source.id &&
        a.mediaKind === source.mediaKind &&
        !isProcessing(a.currentVersion?.pipelineStatus) &&
        !(source.taskId && a.taskId && a.taskId !== source.taskId)
    )
  }

  async function trashItem(type: ReviewItemType, id: string, name: string) {
    if (!workspaceId) return
    try {
      await deleteReviewItems({ workspaceId, items: [{ type, id }] })
      toast.add({ type: "success", title: `Moved “${name}” to Recently Deleted` })
      // Links may point at the trashed asset — re-list rather than guess what the backend did with them.
      setShareLinksToken((t) => t + 1)
      refreshAll()
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't delete", description: describeError(err) })
    }
  }

  async function openAsset(asset: ReviewExplorerAssetResponse) {
    if (asset.mediaKind === "VIDEO" && asset.taskId) {
      router.push(`/dashboard/tasks/${asset.taskId}/review`)
      return
    }
    if (asset.mediaKind === "IMAGE" && asset.currentVersionId) {
      // Open the tab synchronously (inside the click) so popup blockers allow it, then point it at the signed URL.
      const tab = window.open("", "_blank")
      try {
        const { data } = await getReviewImageViewUrl(asset.currentVersionId)
        if (tab) {
          tab.opener = null
          tab.location.href = data.url
        } else {
          window.open(data.url, "_blank", "noopener")
        }
      } catch (err) {
        tab?.close()
        toast.add({ type: "error", title: "Couldn't open image", description: describeError(err) })
      }
    }
  }

  // ─── Upload ───

  async function startUploads(jobs: UploadJob[]) {
    if (!workspaceId || jobs.length === 0) return
    const rejected = jobs.filter((job) => !isReviewUploadable(job.file))
    if (rejected.length) {
      toast.add({
        type: "error",
        title:
          rejected.length === 1 ? `Can't upload “${rejected[0].displayName}”` : `Skipped ${rejected.length} files`,
        description: "Only image and video files can be uploaded.",
      })
    }
    const accepted = jobs.filter((job) => isReviewUploadable(job.file))
    if (accepted.length === 0) return

    const targetWorkspaceId = workspaceId
    const viewKey = folderKey ?? ROOT_ALIAS
    const queued = accepted.map((job) => ({ ...job, id: crypto.randomUUID() }))
    setUploads((prev) => [
      ...prev,
      ...queued.map((job) => ({
        id: job.id,
        name: job.displayName,
        loadedBytes: 0,
        totalBytes: job.file.size,
        folderKey: viewKey,
        error: null,
      })),
    ])

    const runJob = async (job: (typeof queued)[number]) => {
      try {
        // Library uploads always land in the workspace root; file them into their target folder afterwards.
        const initiated = await uploadFileToReviewLibrary(job.file, { workspaceId: targetWorkspaceId }, (progress) => {
          setUploads((prev) => prev.map((u) => (u.id === job.id ? { ...u, loadedBytes: progress.loadedBytes } : u)))
        })
        if (initiated.versionNumber > 1) {
          // Same name already existed in the root — the backend stacked a new version onto that asset, so leave it there.
          toast.add({
            type: "info",
            title: `Added version ${initiated.versionNumber} of “${job.file.name}”`,
            description: job.targetFolderId
              ? "A file with this name already exists in Assets, so the new version stays there."
              : undefined,
          })
        } else if (job.targetFolderId) {
          try {
            await moveReviewItems({
              workspaceId: targetWorkspaceId,
              targetFolderId: job.targetFolderId,
              items: [{ type: "ASSET", id: initiated.assetId }],
            })
          } catch (err) {
            const targetName = folderById.get(job.targetFolderId)?.name ?? "its folder"
            toast.add({
              type: "error",
              title: `“${job.file.name}” was uploaded to Assets`,
              description: `Couldn't move it into “${targetName}”: ${describeError(err)}`,
            })
          }
        }
        setUploads((prev) => prev.filter((u) => u.id !== job.id))
        refreshListing()
      } catch (err) {
        const message = describeError(err, "Upload failed.")
        setUploads((prev) => prev.map((u) => (u.id === job.id ? { ...u, error: message } : u)))
      }
    }

    // Every upload passes through the root, so two files with the same name must never sit there at once: run
    // same-named files one after another (each is moved out before the next arrives), different names in parallel.
    const groups = new Map<string, (typeof queued)[number][]>()
    for (const job of queued) {
      const key = job.file.name.toLowerCase()
      groups.set(key, [...(groups.get(key) ?? []), job])
    }
    const queue = [...groups.values()]
    await Promise.all(
      Array.from({ length: Math.min(MAX_PARALLEL_UPLOADS, queue.length) }, async () => {
        for (let group = queue.shift(); group; group = queue.shift()) {
          for (const job of group) await runJob(job)
        }
      })
    )
    refreshAll()
  }

  function uploadFiles(files: FileList | File[] | null, targetFolderId: string | null) {
    if (!files || files.length === 0) return
    void startUploads(Array.from(files).map((file) => ({ file, displayName: file.name, targetFolderId })))
  }

  /** OS drop: plain files upload directly; dropped folders are recreated (structure first) and their files filed inside. */
  async function uploadDropped(dataTransfer: DataTransfer, targetFolderId: string | null) {
    // Both lists must be read synchronously — the DataTransfer is emptied once the drop event returns.
    const entries = Array.from(dataTransfer.items)
      .filter((item) => item.kind === "file")
      .map((item) => item.webkitGetAsEntry())
      .filter((entry): entry is FileSystemEntry => entry !== null)
    const looseFiles = Array.from(dataTransfer.files)

    if (!entries.some((entry) => entry.isDirectory)) {
      uploadFiles(looseFiles, targetFolderId)
      return
    }
    if (!workspaceId) return
    const targetWorkspaceId = workspaceId

    let scanned: Awaited<ReturnType<typeof scanDroppedEntries>>
    try {
      scanned = await scanDroppedEntries(entries)
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't read the dropped folder", description: describeError(err) })
      return
    }

    // The whole tree in as few requests as possible (prefixes are created for us). A folder that already exists
    // under the same name is reused, so dropping "Shoot" again adds to the existing "Shoot".
    const pathKey = (dir: string[]) =>
      dir
        .map((segment) => segment.trim())
        .filter(Boolean)
        .join("/")
    const folderIdByPath = new Map<string, string>()
    const paths = [...new Set(scanned.dirs.map(pathKey).filter(Boolean))]
    try {
      for (let i = 0; i < paths.length; i += FOLDER_BATCH_SIZE) {
        const { data } = await createReviewFolderBatch({
          workspaceId: targetWorkspaceId,
          parentId: targetFolderId ?? undefined,
          paths: paths.slice(i, i + FOLDER_BATCH_SIZE),
        })
        for (const [path, id] of Object.entries(data.map)) folderIdByPath.set(path, id)
      }
    } catch (err) {
      // Files whose folder wasn't created are skipped below.
      toast.add({ type: "error", title: "Couldn't create the dropped folders", description: describeError(err) })
    }
    if (scanned.dirs.length) refreshAll()

    void startUploads(
      scanned.files.flatMap(({ file, dir }) => {
        if (dir.length === 0) return [{ file, displayName: file.name, targetFolderId }]
        const folderId = folderIdByPath.get(pathKey(dir))
        return folderId ? [{ file, displayName: [...dir, file.name].join("/"), targetFolderId: folderId }] : []
      })
    )
  }

  function dismissUpload(id: string) {
    setUploads((prev) => prev.filter((u) => u.id !== id))
  }

  // ─── Drag and drop ───

  function canMoveInto(item: MovableItem, targetFolderId: string | null): boolean {
    const isRoot = (id: string | null) => id === null || id === rootFolder?.id
    if (isRoot(targetFolderId) ? isRoot(item.containerId) : targetFolderId === item.containerId) return false
    if (item.type === "FOLDER" && targetFolderId !== null) {
      return !collectSubtree([item.id], childIds).has(targetFolderId)
    }
    return true
  }

  const isInPageDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(DRAG_MIME)
  const isOsFileDrag = (e: React.DragEvent) => !isInPageDrag(e) && e.dataTransfer.types.includes("Files")

  function endDrag() {
    setDragging(null)
    setDropTargetKey(null)
  }

  function dragSourceProps(item: MovableItem): DragSourceHandlers {
    if (readOnly) return {}
    return {
      draggable: true,
      onDragStart: (e) => {
        e.stopPropagation()
        e.dataTransfer.effectAllowed = "move"
        e.dataTransfer.setData(DRAG_MIME, item.id)
        e.dataTransfer.setData("text/plain", item.name)
        // Next frame: Chrome can abort a drag whose source element re-renders inside dragstart.
        requestAnimationFrame(() => setDragging(item))
      },
      onDragEnd: endDrag,
    }
  }

  /**
   * A folder that accepts drops: an in-page item is moved into it, files/folders from the OS are uploaded into it.
   * `targetFolderId` null = workspace root.
   */
  function dropZoneProps(targetFolderId: string | null, key: string): DropZoneHandlers {
    // No handlers = the browser refuses the drop: no moves, no OS uploads. Editors only upload into their own folders.
    if (!canWriteInto(targetFolderId)) return {}
    const accepts = (e: React.DragEvent) => {
      if (isInPageDrag(e)) return dragging !== null && canMoveInto(dragging, targetFolderId)
      return Boolean(workspaceId) && e.dataTransfer.types.includes("Files")
    }
    return {
      onDragOver: (e) => {
        if (!accepts(e)) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = isInPageDrag(e) ? "move" : "copy"
        setDropTargetKey(key)
      },
      onDragLeave: (e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setDropTargetKey((current) => (current === key ? null : current))
      },
      onDrop: (e) => {
        if (!accepts(e)) return
        e.preventDefault()
        e.stopPropagation()
        setDropTargetKey(null)
        setDragDepth(0)
        const dragged = isInPageDrag(e) ? dragging : null
        if (dragged) {
          endDrag()
          moveItem(dragged, targetFolderId).catch((err) => {
            toast.add({ type: "error", title: `Couldn't move “${dragged.name}”`, description: describeError(err) })
          })
        } else {
          void uploadDropped(e.dataTransfer, targetFolderId)
        }
      },
    }
  }

  // ─── Share links (/api/v1/review/shares) ───

  async function createShareLink(asset: ReviewExplorerAssetResponse) {
    if (!workspaceId) return
    const id = workspaceId
    try {
      const { data } = await createReviewShare({
        workspaceId: id,
        assetIds: [asset.id],
        name: asset.name.slice(0, 120),
      })
      setShareLinksState((prev) =>
        prev && prev.workspaceId === id ? { ...prev, links: [data, ...prev.links] } : prev
      )
      let copied = false
      try {
        await navigator.clipboard.writeText(data.url)
        copied = true
      } catch {
        // Clipboard permission denied — the link is still in the Share Links list.
      }
      toast.add({
        type: "success",
        title: copied ? "Share link created and copied" : "Share link created",
        description: data.url,
      })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't create a share link", description: describeError(err) })
    }
  }

  async function loadMoreShareLinks() {
    if (!workspaceId || readOnly || shareLinksState?.workspaceId !== workspaceId || !shareLinksState.nextCursor) return
    const id = workspaceId
    setLoadingMoreLinks(true)
    try {
      const { data } = await listReviewShares({ workspaceId: id, state: "LIVE", cursor: shareLinksState.nextCursor })
      setShareLinksState((prev) =>
        prev && prev.workspaceId === id
          ? { workspaceId: id, links: [...prev.links, ...data.items], nextCursor: data.nextCursor }
          : prev
      )
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't load more share links", description: describeError(err) })
    } finally {
      setLoadingMoreLinks(false)
    }
  }

  async function copyShareLink(link: ReviewShareLinkResponse) {
    try {
      await navigator.clipboard.writeText(link.url)
      setCopiedLinkId(link.id)
      setTimeout(() => setCopiedLinkId((current) => (current === link.id ? null : current)), 1500)
    } catch {
      // Clipboard permission denied — nothing to recover from here.
    }
  }

  async function revokeShareLink(linkId: string) {
    setRevokingLinkId(linkId)
    try {
      await revokeReviewShare(linkId)
      setShareLinksState((prev) =>
        prev ? { ...prev, links: prev.links.filter((link) => link.id !== linkId) } : prev
      )
      toast.add({ type: "success", title: "Share link revoked", description: "It stops working right away." })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't revoke the share link", description: describeError(err) })
    } finally {
      setRevokingLinkId(null)
      setConfirmRevokeLinkId(null)
    }
  }

  // ─── Render ───

  const inFolderListing = Boolean(workspaceId && folderKey)
  const canUploadHere = inFolderListing && canWriteInto(currentFolderId)

  const sectionTitle = isFolderSection(section)
    ? folderById.get(section.folderId)?.name ?? "Folder"
    : section === "assets"
      ? "Storage Management"
      : section === "recently-deleted"
        ? "Recently Deleted"
        : "Share Links"

  const breadcrumb = isFolderSection(section) ? ancestorsOf(section.folderId) : []

  const q = query.trim().toLowerCase()
  const visibleFolders = (currentListing?.folders ?? []).filter((f) => !q || f.name.toLowerCase().includes(q))
  const visibleAssets = (currentListing?.assets ?? []).filter((a) => !q || a.name.toLowerCase().includes(q))
  const visibleUploads = uploads.filter((u) => u.folderKey === folderKey)
  const containerId = currentFolderId ?? rootFolder?.id ?? null
  const selectedAssets = (currentListing?.assets ?? []).filter((a) => selectedIds.has(a.id))
  const isWorkspaceAdmin = !readOnly

  // Mirrors the backend: only user-made folders, and only by their creator or a workspace admin — never by an
  // editor, whose explorer is read-only even for a folder they once made.
  function canUngroup(folder: ReviewFolderResponse): boolean {
    return !readOnly && folder.origin === "MANUAL" && (isWorkspaceAdmin || folder.createdById === currentUser?.id)
  }

  /** An editor's way to one file: the versions dialog that admins download from can also split versions off. */
  async function downloadAsset(asset: ReviewExplorerAssetResponse) {
    const versionId = asset.currentVersion?.id
    if (!versionId) return
    try {
      const { data } = await getReviewVersionDownloadUrl(versionId)
      startBrowserDownload(data.url)
    } catch (err) {
      toast.add({ type: "error", title: `Couldn't download “${asset.name}”`, description: describeError(err) })
    }
  }

  /** Admins add files and folders anywhere; an editor only inside their tasks' and projects' folders (never the root). */
  function canWriteInto(folderId: string | null): boolean {
    if (!readOnly) return true
    return folderId !== null && folderById.get(folderId)?.writable === true
  }

  function openCreateFolderDialog() {
    setNameDialog({ mode: "create", parentId: currentFolderId ?? undefined })
  }

  return (
    // Title bar sits directly above the bordered management area; the rail starts on the row beneath it. Below md
    // the three stack (title, a height-capped rail, then the files) — a 14rem rail beside the files left ~100px.
    <div className="flex flex-col gap-4 md:grid md:h-[calc(100dvh-8rem)] md:min-h-[520px] md:grid-cols-[14rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)] md:gap-x-5">
      <div className="flex flex-wrap items-end justify-between gap-3 md:col-start-2 md:row-start-1">
        <div className="flex min-w-0 flex-col gap-1">
          {isFolderSection(section) && (
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => setSection("assets")}
                data-drop-target={dropTargetKey === "crumb:root" || undefined}
                className="rounded px-0.5 hover:text-foreground data-[drop-target=true]:bg-primary/15 data-[drop-target=true]:text-primary-ink"
                {...dropZoneProps(null, "crumb:root")}
              >
                All files
              </button>
              {breadcrumb.map((crumb) => (
                <Fragment key={crumb.id}>
                  <ChevronRight className="size-3 shrink-0" />
                  <button
                    type="button"
                    onClick={() => openFolder(crumb.id)}
                    data-drop-target={dropTargetKey === `crumb:${crumb.id}` || undefined}
                    className="truncate rounded px-0.5 hover:text-foreground data-[drop-target=true]:bg-primary/15 data-[drop-target=true]:text-primary-ink"
                    {...dropZoneProps(crumb.id, `crumb:${crumb.id}`)}
                  >
                    {crumb.name}
                  </button>
                </Fragment>
              ))}
            </nav>
          )}
          {section === "assets" && (
            <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">Workspace</p>
          )}
          <h1 className="truncate font-heading text-2xl font-semibold text-foreground">{sectionTitle}</h1>
          {section === "assets" && (
            <p className="text-xs text-muted-foreground">
              {readOnly
                ? "Files of your projects and tasks. Open one of your folders to upload into it."
                : "Everything you clean goes to Trash first — restore it from there before it's deleted for good."}
            </p>
          )}
        </div>
        {section !== "recently-deleted" && (
          <div className="flex flex-wrap items-center gap-2.5">
            {!readOnly && selectedAssets.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-sm text-muted-foreground tabular-nums">{selectedAssets.length} selected</span>
                <Button variant="ghost" size="icon-sm" aria-label="Clear selection" onClick={clearSelection}>
                  <X className="size-4" />
                </Button>
                <Button
                  variant="outline"
                  className="gap-1.5"
                  disabled={selectedAssets.length < 2 || selectedAssets.length > MAX_GROUP_ASSETS}
                  title={
                    selectedAssets.length < 2
                      ? "Select at least 2 files"
                      : selectedAssets.length > MAX_GROUP_ASSETS
                        ? `Group at most ${MAX_GROUP_ASSETS} files at once`
                        : undefined
                  }
                  onClick={() => setNameDialog({ mode: "group", assetIds: selectedAssets.map((a) => a.id) })}
                >
                  <GroupIcon className="size-4" />
                  Group
                </Button>
              </div>
            )}
            <div className="relative w-full min-w-0 sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search files..."
                className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>
            {inFolderListing && (
              <>
                {/* The root holds every project's files, so the server refuses an editor's whole-root download — they
                    download their own folders instead. */}
                {!(readOnly && section === "assets") && (
                  <Button
                    variant="outline"
                    className="gap-1.5"
                    disabled={downloadingKey !== null}
                    title="Download every finished file in this folder"
                    onClick={() => folderKey && void downloadFolder(folderKey, sectionTitle)}
                  >
                    {downloadingKey === folderKey ? <Spinner className="size-4" /> : <Download className="size-4" />}
                    Download
                  </Button>
                )}
                {canUploadHere && (
                  <>
                    <Button variant="outline" className="gap-1.5" onClick={openCreateFolderDialog}>
                      <FolderPlus className="size-4" />
                      New folder
                    </Button>
                    <Button onClick={() => fileInputRef.current?.click()} className="gap-1.5">
                      <CloudUpload className="size-4" />
                      Upload
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {(!readOnly || canUploadHere) && (
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => {
            uploadFiles(e.target.files, currentFolderId)
            e.target.value = ""
          }}
        />
      )}

      {/* Left rail */}
      <div className="flex max-h-56 min-h-0 flex-col overflow-y-auto md:col-start-1 md:row-start-2 md:max-h-none">
        <Tree
          indent={TREE_INDENT}
          tree={tree}
          toggleIconType="plus-minus"
        >
          {railRows.map((item) => {
            const id = item.getId()
            const data = item.getItemData()
            const LeafIcon = data.icon ?? FileIcon
            const hasActions = !readOnly && (id === COLLECTIONS_ID || id === SHARE_LINKS_ID)
            const folderId = id.startsWith(FOLDER_PREFIX) ? id.slice(FOLDER_PREFIX.length) : null
            const dropKey = `rail:${id}`
            // "Assets" (root) and every folder row take drops; folder rows can also be dragged.
            const isDropRow = id === "assets" || folderId !== null
            const railNode = folderId ? folderById.get(folderId) : undefined

            return (
              <Fragment key={id}>
                {/*
                  Wrapper so the row's action buttons can sit beside the item — a button can't nest in its
                  <button>. A flex column, so the row stretches and counts sit at the right edge; row spacing
                  lives here because TreeItem's own `not-last:pb-0.5` no longer sees the other rows.

                  Indent guide lines are drawn per row, only across that row's indent (`--tree-padding`). The
                  ReUI pattern instead paints them over the WHOLE tree and hides them behind each label with a
                  solid `bg-background` mask — which (a) needs TreeItem to be a stacking context, lost inside
                  this wrapper, so the lines showed through every row, and (b) only works on a `--background`
                  page, while the dashboard shell is `bg-muted/30`, so every row would read as a block.
                */}
                <div
                  style={{ "--tree-padding": `${item.getItemMeta().level * TREE_INDENT}px` } as React.CSSProperties}
                  data-drop-target={dropTargetKey === dropKey || undefined}
                  className={cn(
                    "relative flex flex-col not-last:pb-0.5 before:pointer-events-none before:absolute before:inset-y-0 before:-start-1.25 before:w-(--tree-padding) before:bg-[repeating-linear-gradient(to_right,transparent_0,transparent_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)))]",
                    railNode && draggingKey === `FOLDER:${railNode.id}` && "opacity-50"
                  )}
                  {...(isDropRow ? dropZoneProps(folderId, dropKey) : {})}
                  {...(railNode
                    ? dragSourceProps({
                        type: "FOLDER",
                        id: railNode.id,
                        name: railNode.name,
                        containerId: railNode.parentId,
                      })
                    : {})}
                >
                  <TreeItem item={item} data-selected={id === activeRailId} className="not-last:pb-0">
                    <TreeItemLabel
                      className={cn(
                        // bg-transparent: no mask needed (see wrapper comment) — rows sit on the page's own tint.
                        "w-full bg-transparent in-data-[selected=true]:bg-primary/10 in-data-[selected=true]:text-primary-ink",
                        "in-data-[drop-target=true]:bg-primary/15 in-data-[drop-target=true]:text-primary-ink in-data-[drop-target=true]:ring-1 in-data-[drop-target=true]:ring-primary/40",
                        hasActions && id === COLLECTIONS_ID && "pe-8",
                        hasActions && id === SHARE_LINKS_ID && "pe-14"
                      )}
                    >
                      <span className="ms-1 flex min-w-0 flex-1 items-center gap-2">
                        {item.isFolder() ? (
                          item.isExpanded() ? (
                            <FolderOpen className="pointer-events-none size-4 text-muted-foreground" />
                          ) : (
                            <Folder className="pointer-events-none size-4 text-muted-foreground" />
                          )
                        ) : (
                          <LeafIcon className="pointer-events-none size-4 text-muted-foreground" />
                        )}
                        <span className="min-w-0 flex-1 truncate text-left">{item.getItemName()}</span>
                        {typeof data.count === "number" && (
                          <span className="text-xs text-muted-foreground">{data.count}</span>
                        )}
                      </span>
                    </TreeItemLabel>
                  </TreeItem>

                  {hasActions && (
                    <div className="absolute top-1/2 right-1.5 z-20 flex -translate-y-1/2 items-center gap-0.5">
                      {id === SHARE_LINKS_ID && (
                        <button
                          type="button"
                          title="Sort"
                          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <ListFilter className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title={id === COLLECTIONS_ID ? "New collection" : "New share link"}
                        aria-label={id === COLLECTIONS_ID ? "New collection" : "New share link"}
                        disabled={id === COLLECTIONS_ID && !workspaceId}
                        onClick={() =>
                          id === COLLECTIONS_ID ? startCreatingCollection() : setSection("share-links")
                        }
                        className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {id === collectionsTailId &&
                  tree.getItemInstance(COLLECTIONS_ID).isExpanded() &&
                  (creatingCollection || !hasCollections) && (
                    <div className="relative ps-[calc(var(--tree-indent)+2.5rem)] pe-1.5 pb-0.5 before:pointer-events-none before:absolute before:inset-y-0 before:-start-1.25 before:w-(--tree-indent) before:bg-[repeating-linear-gradient(to_right,transparent_0,transparent_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)))]">
                      {creatingCollection ? (
                        <input
                          autoFocus
                          value={newCollectionName}
                          onChange={(e) => setNewCollectionName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void createCollection()
                            if (e.key === "Escape") {
                              setCreatingCollection(false)
                              setNewCollectionName("")
                            }
                          }}
                          onBlur={() => void createCollection()}
                          placeholder="Collection name"
                          maxLength={255}
                          className="h-7 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                        />
                      ) : (
                        <p className="py-1.5 text-xs text-muted-foreground">
                          {readOnly ? "Nothing assigned to you yet." : "No collections yet."}
                        </p>
                      )}
                    </div>
                  )}
              </Fragment>
            )
          })}
        </Tree>
      </div>

      {/* Main content */}
      <div
        className="relative flex min-h-[360px] min-w-0 flex-col rounded-xl border border-border p-4 md:col-start-2 md:row-start-2 md:min-h-0"
        onDragEnter={(e) => {
          if (!canUploadHere || !isOsFileDrag(e)) return
          e.preventDefault()
          setDragDepth((d) => d + 1)
        }}
        onDragOver={(e) => {
          if (!canUploadHere || !isOsFileDrag(e)) return
          e.preventDefault()
          // Hovering the open folder's background, not a folder card.
          setDropTargetKey(null)
        }}
        onDragLeave={(e) => {
          if (!canUploadHere || !isOsFileDrag(e)) return
          e.preventDefault()
          setDragDepth((d) => Math.max(0, d - 1))
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragDepth(0)
          if (!canUploadHere || !isOsFileDrag(e)) return
          void uploadDropped(e.dataTransfer, currentFolderId)
        }}
      >
        {dragDepth > 0 && canUploadHere && !dropTargetKey && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/5">
            <p className="text-sm font-semibold text-primary-ink">Drop to upload to “{sectionTitle}”</p>
          </div>
        )}

        {!workspaceId ? (
          workspaceLoading ? (
            <CenteredSpinner />
          ) : (
            <div className="flex flex-1 items-center justify-center px-6 py-12 text-center">
              <p className="text-sm text-muted-foreground">Select a workspace to see its files.</p>
            </div>
          )
        ) : section === "recently-deleted" ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            {/* VX-STORAGE-TRASH-001 — the same usage strip as the top level: what is in the trash, and for how long
                it stays restorable, are the two questions this screen is opened with. */}
            <StorageUsage workspaceId={workspaceId} profileId={profile?.id ?? null} />
            <RecentlyDeletedList
            items={currentTrash?.items ?? null}
            error={currentTrashError}
            hasMore={Boolean(currentTrash?.nextCursor)}
            loadingMore={loadingMoreTrash}
            restoringId={restoringId}
            onRestore={restore}
            onLoadMore={loadMoreTrash}
            onRetry={() => setTrashToken((t) => t + 1)}
            />
          </div>
        ) : section === "share-links" ? (
          <ShareLinksList
            links={shareLinks}
            error={shareLinksError}
            hasMore={Boolean(shareLinksState?.workspaceId === workspaceId && shareLinksState?.nextCursor)}
            loadingMore={loadingMoreLinks}
            copiedLinkId={copiedLinkId}
            confirmRevokeId={confirmRevokeLinkId}
            revokingId={revokingLinkId}
            onCopy={copyShareLink}
            onAskRevoke={setConfirmRevokeLinkId}
            onRevoke={revokeShareLink}
            onLoadMore={loadMoreShareLinks}
            onRetry={() => setShareLinksToken((t) => t + 1)}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            {/* The agency's usage on the top level; filters everywhere a listing is. */}
            {/* Usage and the filtered finder both hit admin-only endpoints, so editors get the plain listing. */}
            {!readOnly && section === "assets" && !finding && (
              <StorageUsage workspaceId={workspaceId} profileId={profile?.id ?? null} />
            )}
            {!readOnly && <StorageFilterBar filters={storageFilters} onChange={setStorageFilters} />}
            {finding ? (
              <StorageFinder
                workspaceId={workspaceId}
                filters={storageFilters}
                query={q}
                onOpenFolder={(folderId) => {
                  setStorageFilters(EMPTY_STORAGE_FILTERS)
                  openFolder(folderId)
                }}
              />
            ) : (
          <ContextMenu>
            <ContextMenuTrigger
              className="flex min-h-0 flex-1 flex-col"
              // Capture runs before a card's own onContextMenu, so a right-click on empty space clears the target.
              onContextMenuCapture={() => setContextTarget(null)}
            >
              {currentListingError && !currentListing ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
                  <AlertCircle className="size-6 text-destructive" strokeWidth={1.75} />
                  <p className="text-sm text-muted-foreground">{currentListingError}</p>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={refreshListing}>
                      Try again
                    </Button>
                    {isFolderSection(section) && (
                      <Button variant="ghost" size="sm" onClick={() => setSection("assets")}>
                        Back to Assets
                      </Button>
                    )}
                  </div>
                </div>
              ) : !currentListing ? (
                <CenteredSpinner />
              ) : visibleFolders.length === 0 && visibleAssets.length === 0 && visibleUploads.length === 0 ? (
                <EmptyState
                  hasQuery={q.length > 0}
                  onUploadClick={canUploadHere ? () => fileInputRef.current?.click() : undefined}
                />
              ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
                  <div className={cn("grid", GRID_CLASSES[viewSize])}>
                    {visibleUploads.map((upload) => (
                      <UploadCard key={upload.id} upload={upload} onDismiss={() => dismissUpload(upload.id)} />
                    ))}
                    {visibleFolders.map((folder) => {
                      const movable: MovableItem = {
                        type: "FOLDER",
                        id: folder.id,
                        name: folder.name,
                        rowVersion: folder.rowVersion,
                        containerId,
                      }
                      return (
                        <FolderCard
                          key={folder.id}
                          folder={folder}
                          displayName={folderName(folder)}
                          isDragging={draggingKey === `FOLDER:${folder.id}`}
                          isDropTarget={dropTargetKey === `card:${folder.id}`}
                          dndProps={{ ...dragSourceProps(movable), ...dropZoneProps(folder.id, `card:${folder.id}`) }}
                          onContextMenu={() => setContextTarget({ type: "FOLDER", folder })}
                          onOpen={() => openFolder(folder.id)}
                          onRename={readOnly ? undefined : () => setNameDialog({ mode: "rename", folder })}
                          onMove={readOnly ? undefined : () => setMoveRequest(movable)}
                          onCopy={readOnly ? undefined : () => setCopyRequest(movable)}
                          onDownload={() => void downloadFolder(folder.id, folder.name)}
                          downloading={downloadingKey === folder.id}
                          onDelete={readOnly ? undefined : () => void trashItem("FOLDER", folder.id, folder.name)}
                          onUngroup={canUngroup(folder) ? () => void ungroupFolder(folder) : undefined}
                        />
                      )
                    })}
                    {visibleAssets.map((asset) => {
                      const canOpen =
                        (asset.mediaKind === "VIDEO" && Boolean(asset.taskId)) ||
                        (asset.mediaKind === "IMAGE" && asset.currentVersion?.pipelineStatus === "READY")
                      const movable: MovableItem = {
                        type: "ASSET",
                        id: asset.id,
                        name: asset.name,
                        rowVersion: asset.rowVersion,
                        containerId,
                      }
                      return (
                        <FileCard
                          key={asset.id}
                          asset={asset}
                          isDragging={draggingKey === `ASSET:${asset.id}`}
                          dndProps={dragSourceProps(movable)}
                          onContextMenu={() => setContextTarget({ type: "ASSET", asset })}
                          onOpen={canOpen ? () => void openAsset(asset) : undefined}
                          onDownload={
                            readOnly && asset.currentVersion?.pipelineStatus === "READY"
                              ? () => void downloadAsset(asset)
                              : undefined
                          }
                          onMove={readOnly ? undefined : () => setMoveRequest(movable)}
                          onCopy={readOnly ? undefined : () => setCopyRequest(movable)}
                          onVersions={readOnly ? undefined : () => setVersionsAsset(asset)}
                          onStack={
                            readOnly || isProcessing(asset.currentVersion?.pipelineStatus)
                              ? undefined
                              : () => setStackSource(asset)
                          }
                          onDelete={readOnly ? undefined : () => void trashItem("ASSET", asset.id, asset.name)}
                          onCreateShareLink={readOnly ? undefined : () => createShareLink(asset)}
                          selected={selectedIds.has(asset.id)}
                          selectionActive={selectedAssets.length > 0}
                          onToggleSelect={readOnly ? undefined : () => toggleAssetSelected(asset.id)}
                        />
                      )
                    })}
                  </div>
                  {currentListing.nextCursor && (
                    <div className="flex justify-center pb-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void loadMore()}
                        disabled={loadingMore}
                        className="gap-1.5"
                      >
                        {loadingMore && <Spinner className="size-3.5" />}
                        Load more
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </ContextMenuTrigger>
            <ContextMenuContent className="w-52">
              <ContextMenuGroup>
                <ContextMenuLabel>View</ContextMenuLabel>
                <ContextMenuRadioGroup
                  value={viewSize}
                  onValueChange={(value) => {
                    if (isViewSize(value)) setViewSize(value)
                  }}
                >
                  <ContextMenuRadioItem value="small">Small</ContextMenuRadioItem>
                  <ContextMenuRadioItem value="medium">Medium</ContextMenuRadioItem>
                  <ContextMenuRadioItem value="large">Large</ContextMenuRadioItem>
                </ContextMenuRadioGroup>
              </ContextMenuGroup>
              <ContextMenuSeparator />
              {(!readOnly || canUploadHere) && (
                <ContextMenuItem onClick={openCreateFolderDialog}>
                  <FolderPlus aria-hidden="true" />
                  Create folder
                </ContextMenuItem>
              )}
              {!readOnly && (
                <>
                  <ContextMenuItem
                    disabled={!(contextTarget?.type === "FOLDER" && canUngroup(contextTarget.folder))}
                    onClick={() => {
                      if (contextTarget?.type === "FOLDER" && canUngroup(contextTarget.folder)) {
                        void ungroupFolder(contextTarget.folder)
                      }
                    }}
                  >
                    <Ungroup aria-hidden="true" />
                    Ungroup folder
                  </ContextMenuItem>
                </>
              )}
              <ContextMenuItem
                disabled={contextTarget?.type !== "FOLDER" || downloadingKey !== null}
                onClick={() => {
                  if (contextTarget?.type === "FOLDER") {
                    void downloadFolder(contextTarget.folder.id, contextTarget.folder.name)
                  }
                }}
              >
                <Download aria-hidden="true" />
                Download folder
              </ContextMenuItem>
              {readOnly ? (
                <ContextMenuItem
                  disabled={
                    !(contextTarget?.type === "ASSET" && contextTarget.asset.currentVersion?.pipelineStatus === "READY")
                  }
                  onClick={() => {
                    if (contextTarget?.type === "ASSET") void downloadAsset(contextTarget.asset)
                  }}
                >
                  <Download aria-hidden="true" />
                  Download file
                </ContextMenuItem>
              ) : (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    variant="destructive"
                    disabled={contextTarget?.type !== "FOLDER"}
                    onClick={() => {
                      if (contextTarget?.type === "FOLDER") {
                        void trashItem("FOLDER", contextTarget.folder.id, contextTarget.folder.name)
                      }
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete folder
                  </ContextMenuItem>
                  <ContextMenuItem
                    variant="destructive"
                    disabled={contextTarget?.type !== "ASSET"}
                    onClick={() => {
                      if (contextTarget?.type === "ASSET") {
                        void trashItem("ASSET", contextTarget.asset.id, contextTarget.asset.name)
                      }
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete file
                  </ContextMenuItem>
                </>
              )}
            </ContextMenuContent>
          </ContextMenu>
            )}
          </div>
        )}
      </div>

      {nameDialog?.mode === "group" ? (
        <FolderNameDialog
          key="group"
          title="Group into a new folder"
          description={`Moves the ${nameDialog.assetIds.length} selected files into a new folder inside “${sectionTitle}”.`}
          initialName=""
          submitLabel="Group"
          onClose={() => setNameDialog(null)}
          onSubmit={(name) => submitFolderName(nameDialog, name)}
        />
      ) : (
        nameDialog && (
          <FolderNameDialog
            key={nameDialog.mode === "rename" ? `rename-${nameDialog.folder.id}` : `create-${nameDialog.parentId ?? ROOT_ALIAS}`}
            title={nameDialog.mode === "rename" ? "Rename folder" : "New folder"}
            description={
              nameDialog.mode === "rename"
                ? undefined
                : `Creates a folder inside “${nameDialog.parentId ? (folderById.get(nameDialog.parentId)?.name ?? "this folder") : "Assets"}”.`
            }
            initialName={nameDialog.mode === "rename" ? nameDialog.folder.name : ""}
            submitLabel={nameDialog.mode === "rename" ? "Rename" : "Create"}
            onClose={() => setNameDialog(null)}
            onSubmit={(name) => submitFolderName(nameDialog, name)}
          />
        )
      )}

      {moveRequest && (
        <MoveDialog
          item={moveRequest}
          rootFolderId={rootFolder?.id ?? null}
          folderOrder={folderOrder}
          childIds={childIds}
          onClose={() => setMoveRequest(null)}
          onMove={(targetFolderId) => moveItem(moveRequest, targetFolderId)}
        />
      )}

      {copyRequest && (
        <MoveDialog
          mode="copy"
          item={copyRequest}
          rootFolderId={rootFolder?.id ?? null}
          folderOrder={folderOrder}
          childIds={childIds}
          onClose={() => setCopyRequest(null)}
          onMove={(targetFolderId) => copyItem(copyRequest, targetFolderId)}
        />
      )}

      {versionsAsset && (
        <AssetVersionsDialog
          asset={versionsAsset}
          currentUserId={currentUser?.id}
          describeError={describeError}
          onClose={() => setVersionsAsset(null)}
          onChanged={refreshAll}
        />
      )}

      {stackSource && (
        <StackAssetDialog
          source={stackSource}
          candidates={stackCandidates(stackSource)}
          describeError={describeError}
          onClose={() => setStackSource(null)}
          onStacked={refreshAll}
        />
      )}
    </div>
  )
}
