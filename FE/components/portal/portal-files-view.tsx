"use client"

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  FileText,
  AlertCircle,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  File as FileIcon,
  FileArchive,
  Files,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  MoreHorizontal,
  Search,
} from "lucide-react"
import { hotkeysCoreFeature, syncDataLoaderFeature } from "@headless-tree/core"
import { useTree } from "@headless-tree/react"

import { cn } from "@/lib/utils"
import {
  ApiError,
  downloadPortalFile,
  getPortalDocuments,
  getPortalDownloadLinks,
  getPortalRequests,
  portalZipUrl,
} from "@/lib/api"
import { portalErrorMessage } from "@/lib/portal-errors"
import type {
  PortalDocumentResponse,
  PortalRequestSummary,
  PortalTask,
  PortalTaskStatus,
  ReviewMediaKind,
} from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import { formatFileSize, formatPortalDate } from "@/lib/portal-format"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { HelpTip } from "@/components/ui/help-tip"
import { Checkbox } from "@/components/ui/checkbox"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { Tree, TreeItem, TreeItemLabel } from "@/components/reui/tree"

// "tasks" lists every requested task as a folder; `taskId` is one task's files; "all" is every file, flat.
type Section = "tasks" | "all" | { taskId: string }

// Left rail — same ReUI Tree as the dashboard Files page. Task rows are prefixed so a task id can never collide with a
// fixed row.
const TREE_INDENT = 20
const ROOT_ID = "files-root"
const TASKS_ID = "requested-tasks"
const ALL_ID = "all-files"
const TASK_PREFIX = "task:"

/** On `/documents`, with the snapshot already loaded, this is the link having downloads switched off. */
const PORTAL_LINK_UNAVAILABLE = 1171
/** Server cap on asset ids in one zip (`PortalDocumentServiceImpl.MAX_IDS_PER_REQUEST`). */
const MAX_ZIP_ASSETS = 100

type ViewSize = "small" | "medium" | "large"
const VIEW_SIZE_STORAGE_KEY = "portal-files-view-size"
const VIEW_SIZES: readonly ViewSize[] = ["small", "medium", "large"]
const GRID_CLASSES: Record<ViewSize, string> = {
  small: "grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6",
  medium: "grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4",
  large: "grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3",
}

// Hover-revealed controls stay visible on touch screens, which have no hover to reveal them.
const HOVER_REVEAL =
  "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"

const kindIcon: Record<ReviewMediaKind, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  IMAGE: ImageIcon,
  VIDEO: Film,
  PDF: FileText,
}

const TASK_STATUS_LABEL: Record<PortalTaskStatus, string> = {
  IN_PROGRESS: "In production",
  CHANGES_REQUESTED: "Changes requested",
  AWAITING_REVIEW: "Ready for review",
  APPROVED: "Approved",
  CLOSED: "Closed",
}

interface RailItem {
  name: string
  /** Leaf icon; folders use Folder / FolderOpen. */
  icon?: React.ComponentType<{ className?: string }>
  count?: number
  /** Present (even empty) = folder, so "Requested tasks" stays expandable with no tasks yet. */
  children?: string[]
}

/** One asset: every READY version the link shows, collapsed into a single card. */
interface PortalFile {
  assetId: string
  taskId: string | null
  /** The current version, or the newest READY one when the current version is still processing. */
  head: PortalDocumentResponse
  /** Newest first. */
  versions: PortalDocumentResponse[]
}

interface TaskFolder {
  taskId: string
  name: string
  status: PortalTaskStatus | null
  /** Review page for the deliverable, once the team has sent one. */
  productLink: string | null
  files: PortalFile[]
  totalBytes: number
}

interface Loaded {
  requests: PortalRequestSummary[]
  /** null = downloads are switched off for this link. */
  documents: PortalDocumentResponse[] | null
}

const railId = (taskId: string) => `${TASK_PREFIX}${taskId}`

function isViewSize(value: unknown): value is ViewSize {
  return typeof value === "string" && (VIEW_SIZES as readonly string[]).includes(value)
}

function groupFiles(documents: PortalDocumentResponse[]): PortalFile[] {
  const byAsset = new Map<string, PortalDocumentResponse[]>()
  for (const document of documents) {
    const versions = byAsset.get(document.assetId)
    if (versions) versions.push(document)
    else byAsset.set(document.assetId, [document])
  }
  const files = [...byAsset.entries()].map(([assetId, versions]) => {
    versions.sort((a, b) => b.versionNumber - a.versionNumber)
    const head = versions.find((v) => v.currentVersion) ?? versions[0]
    return { assetId, taskId: head.taskId, head, versions }
  })
  return files.sort((a, b) => (b.head.uploadedAt ?? "").localeCompare(a.head.uploadedAt ?? ""))
}

/**
 * One folder per task that came out of one of this client's requests — newest request first, like the Requests page —
 * whether or not it has files yet.
 */
function buildFolders(requests: PortalRequestSummary[], tasks: PortalTask[], files: PortalFile[]): TaskFolder[] {
  const filesByTask = new Map<string, PortalFile[]>()
  for (const file of files) {
    if (!file.taskId) continue
    const list = filesByTask.get(file.taskId)
    if (list) list.push(file)
    else filesByTask.set(file.taskId, [file])
  }

  const folders: TaskFolder[] = []
  const seen = new Set<string>()
  const add = (taskId: string, fallbackName: string) => {
    if (seen.has(taskId)) return
    seen.add(taskId)
    const task = tasks.find((t) => t.id === taskId)
    const taskFiles = filesByTask.get(taskId) ?? []
    folders.push({
      taskId,
      name: task?.title ?? fallbackName,
      status: task?.status ?? null,
      productLink: task?.productLink ?? null,
      files: taskFiles,
      totalBytes: taskFiles.reduce((sum, file) => sum + (file.head.sizeBytes ?? 0), 0),
    })
  }

  for (const request of requests) {
    if (request.status === "ACCEPTED" && request.taskId) add(request.taskId, request.title)
  }
  // The Requests list stops at 100; files from an older request still get their folder.
  for (const taskId of filesByTask.keys()) add(taskId, "Requested task")
  return folders
}

function zipFileName(label: string): string {
  return `${label.replace(/[\\/:*?"<>|]+/g, "-").trim() || "files"}.zip`
}

/** Grid density, persisted per browser. */
function usePortalFilesViewSize() {
  const [viewSize, setViewSizeState] = useState<ViewSize>("medium")

  useEffect(() => {
    // An effect rather than a lazy initializer, so the stored value doesn't fight the server-rendered default during
    // hydration — same tradeoff as the dashboard Files page.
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
 * The client's Files page, laid out like the team's dashboard Files page — title bar, left rail, bordered card grid —
 * but read-only, and holding only the files of tasks this client asked for through "New request". The scoping happens
 * server-side (`/documents` only returns files of accepted requests' tasks); the requests list is fetched here too so a
 * requested task shows up as a folder before anything has been delivered to it.
 *
 * Download URLs are presigned and short-lived, so they're requested at click time rather than handed out with the list.
 */
export default function PortalFilesView() {
  const { token, tasks } = usePortal()
  const { viewSize, setViewSize } = usePortalFilesViewSize()

  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const [section, setSectionState] = useState<Section>("tasks")
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busyVersionId, setBusyVersionId] = useState<string | null>(null)
  const [zipping, setZipping] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      getPortalRequests(token),
      getPortalDocuments(token)
        .then(({ data }) => data)
        .catch((err) => {
          if (err instanceof ApiError && err.code === PORTAL_LINK_UNAVAILABLE) return null
          throw err
        }),
    ])
      .then(([{ data: requests }, documents]) => {
        if (cancelled) return
        setLoaded({ requests, documents })
        setError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setError(
          err instanceof ApiError && err.status === 429
            ? "Too many refreshes. Wait a minute and try again."
            : "Couldn't load your files. Please try again."
        )
      })
    return () => {
      cancelled = true
    }
  }, [token, reloadToken])

  const downloadsEnabled = loaded !== null && loaded.documents !== null
  const allFiles = useMemo(() => groupFiles(loaded?.documents ?? []), [loaded])
  const folders = useMemo(
    () => (loaded ? buildFolders(loaded.requests, tasks, allFiles) : []),
    [loaded, tasks, allFiles]
  )
  const folderByTaskId = useMemo(() => new Map(folders.map((f) => [f.taskId, f])), [folders])

  // A task section whose folder is gone (or not loaded yet) falls back to the task list.
  const activeFolder = typeof section === "object" ? (folderByTaskId.get(section.taskId) ?? null) : null
  const view: "tasks" | "all" | "task" = typeof section === "object" ? (activeFolder ? "task" : "tasks") : section

  const setSection = useCallback((next: Section) => {
    setSectionState(next)
    setSelected(new Set())
  }, [])

  // ─── Rail tree ───

  const railItems = useMemo<Record<string, RailItem>>(
    () => ({
      [ROOT_ID]: { name: "Files", children: [TASKS_ID, ALL_ID] },
      [TASKS_ID]: { name: "Requested tasks", children: folders.map((f) => railId(f.taskId)) },
      ...Object.fromEntries(
        folders.map((f) => [
          railId(f.taskId),
          { name: f.name, icon: Folder, count: downloadsEnabled ? f.files.length : undefined },
        ])
      ),
      [ALL_ID]: { name: "All files", icon: Files, count: downloadsEnabled ? allFiles.length : undefined },
    }),
    [folders, allFiles.length, downloadsEnabled]
  )

  const tree = useTree<RailItem>({
    initialState: { expandedItems: [TASKS_ID] },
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
      if (id.startsWith(TASK_PREFIX)) setSection({ taskId: id.slice(TASK_PREFIX.length) })
      else if (id === TASKS_ID) setSection("tasks")
      else if (id === ALL_ID) setSection("all")
    },
    features: [syncDataLoaderFeature, hotkeysCoreFeature],
  })

  // Names are read live, but the tree only re-reads children lists on rebuildTree().
  const folderStructureKey = folders.map((f) => f.taskId).join("|")
  useEffect(() => {
    tree.rebuildTree()
  }, [tree, folderStructureKey])

  function openTask(taskId: string) {
    setSection({ taskId })
    const tasksRow = tree.getItemInstance(TASKS_ID)
    if (!tasksRow.isExpanded()) tasksRow.expand()
  }

  const activeRailId = view === "task" && activeFolder ? railId(activeFolder.taskId) : view === "all" ? ALL_ID : TASKS_ID

  // ─── Actions ───

  function toggleSelected(assetId: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(assetId)) next.delete(assetId)
      else next.add(assetId)
      return next
    })
  }

  async function downloadVersion(version: PortalDocumentResponse) {
    setBusyVersionId(version.versionId)
    try {
      const { data } = await getPortalDownloadLinks(token, [version.versionId])
      const url = data[0]?.url
      if (!url) throw new ApiError(404, "No download link came back for this file.")
      // Presigned with `Content-Disposition: attachment`, so following it saves the file without leaving the page —
      // and a same-tab navigation isn't swallowed by popup blockers the way window.open after an await is.
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.rel = "noopener"
      anchor.click()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't start that download",
        description: portalErrorMessage(err, "Please try again."),
      })
    } finally {
      setBusyVersionId(null)
    }
  }

  async function downloadZip(assetIds: string[], label: string) {
    if (assetIds.length === 0) return
    if (assetIds.length > MAX_ZIP_ASSETS) {
      toast.add({
        type: "error",
        title: "Too many files for one zip",
        description: `Choose up to ${MAX_ZIP_ASSETS} files at a time.`,
      })
      return
    }
    setZipping(true)
    try {
      await downloadPortalFile(token, portalZipUrl(token, assetIds), zipFileName(label))
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't build that zip",
        description: portalErrorMessage(err, "Please try again."),
      })
    } finally {
      setZipping(false)
    }
  }

  function openFile(file: PortalFile, productLink: string | null) {
    // Synchronous opens only — these run inside the click, so popup blockers leave them alone.
    if (file.head.previewUrl) {
      window.open(file.head.previewUrl, "_blank", "noopener")
    } else if (file.head.mediaKind === "VIDEO" && productLink) {
      window.open(productLink, "_blank", "noopener")
    } else {
      void downloadVersion(file.head)
    }
  }

  // ─── Derived view ───

  const q = query.trim().toLowerCase()
  const scopeFiles = view === "task" && activeFolder ? activeFolder.files : allFiles
  const visibleFiles = scopeFiles.filter((f) => !q || f.head.fileName.toLowerCase().includes(q))
  const visibleFolders = folders.filter((f) => !q || f.name.toLowerCase().includes(q))
  const selectedIds = scopeFiles.filter((f) => selected.has(f.assetId)).map((f) => f.assetId)

  const sectionTitle = view === "task" && activeFolder ? activeFolder.name : view === "all" ? "All files" : "Requested tasks"
  const base = `/share/${encodeURIComponent(token)}`

  function renderBody() {
    if (error && !loaded) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <AlertCircle className="size-6 text-destructive" strokeWidth={1.75} />
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError(null)
              setReloadToken((t) => t + 1)
            }}
          >
            Try again
          </Button>
        </div>
      )
    }
    if (!loaded) return <CenteredSpinner />
    if (!downloadsEnabled) {
      return (
        <EmptyState
          icon={FolderOpen}
          title="Files aren't available on this link"
          tip={{ label: "About file access", content: "This link doesn't include file downloads." }}
          // What to do about it stays printed.
          description="Ask the team if you need access."
        />
      )
    }
    if (folders.length === 0) {
      return (
        <EmptyState
          icon={ClipboardList}
          title="No requested tasks yet"
          tip={{
            label: "About requested tasks",
            content: "Files for the work you request show up here once the team accepts the request.",
          }}
          action={
            <Link href={`${base}/requests`} className="text-sm font-medium text-primary-ink hover:underline">
              Go to Requests
            </Link>
          }
        />
      )
    }

    if (view === "tasks") {
      if (visibleFolders.length === 0) return <EmptyState icon={Search} title="No tasks match your search." />
      return (
        <div className={cn("grid", GRID_CLASSES[viewSize])}>
          {visibleFolders.map((folder) => (
            <TaskFolderCard
              key={folder.taskId}
              folder={folder}
              zipping={zipping}
              onOpen={() => openTask(folder.taskId)}
              onDownloadAll={() => void downloadZip(folder.files.map((f) => f.assetId), folder.name)}
            />
          ))}
        </div>
      )
    }

    if (visibleFiles.length === 0) {
      return q ? (
        <EmptyState icon={Search} title="No files match your search." />
      ) : (
        <EmptyState
          icon={FolderOpen}
          title="No files yet"
          tip={{
            label: "About files",
            content:
              // VX-R02: an agency may only release files once you approve them, so "nothing here" can also mean
              // "nothing approved yet" — say both rather than promising an upload is all it takes.
              view === "task"
                ? "Deliverables appear here once the team uploads them and they're cleared for download."
                : "Deliverables for your requested tasks appear here once they're cleared for download.",
          }}
        />
      )
    }

    return (
      <div className={cn("grid", GRID_CLASSES[viewSize])}>
        {visibleFiles.map((file) => {
          const folder = file.taskId ? folderByTaskId.get(file.taskId) : undefined
          return (
            <PortalFileCard
              key={file.assetId}
              file={file}
              taskName={view === "all" ? folder?.name : undefined}
              productLink={folder?.productLink ?? null}
              selected={selected.has(file.assetId)}
              busy={file.versions.some((v) => v.versionId === busyVersionId)}
              onToggleSelected={() => toggleSelected(file.assetId)}
              onOpen={() => openFile(file, folder?.productLink ?? null)}
              onDownload={(version) => void downloadVersion(version)}
            />
          )
        })}
      </div>
    )
  }

  return (
    // Title bar sits directly above the bordered area; the rail starts on the row beneath it. Below md the rail is
    // replaced by the section switch in the title bar.
    <div className="flex flex-col gap-4 md:grid md:h-[calc(100dvh-8rem)] md:min-h-[520px] md:grid-cols-[14rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)] md:gap-x-5">
      <div className="flex flex-wrap items-end justify-between gap-3 md:col-start-2 md:row-start-1">
        <div className="flex min-w-0 flex-col gap-1">
          {view === "task" && (
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <button type="button" onClick={() => setSection("tasks")} className="rounded px-0.5 hover:text-foreground">
                Requested tasks
              </button>
              <ChevronRight className="size-3 shrink-0" />
              <span className="truncate px-0.5">{sectionTitle}</span>
            </nav>
          )}
          <h1 className="truncate font-heading text-2xl font-semibold text-foreground">{sectionTitle}</h1>
          <div className="mt-1 flex gap-1.5 md:hidden">
            <Button
              size="sm"
              variant={view === "all" ? "outline" : "secondary"}
              onClick={() => setSection("tasks")}
            >
              Requested tasks
            </Button>
            <Button size="sm" variant={view === "all" ? "secondary" : "outline"} onClick={() => setSection("all")}>
              All files
            </Button>
          </div>
        </div>
        {downloadsEnabled && folders.length > 0 && (
          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={view === "tasks" ? "Search tasks..." : "Search files..."}
                className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>
            {selectedIds.length > 0 ? (
              <>
                <Button variant="ghost" onClick={() => setSelected(new Set())}>
                  Clear
                </Button>
                <Button
                  className="gap-1.5"
                  disabled={zipping}
                  onClick={() => void downloadZip(selectedIds, activeFolder?.name ?? "files")}
                >
                  {zipping ? <Spinner className="size-4" /> : <FileArchive className="size-4" />}
                  Download {selectedIds.length} as zip
                </Button>
              </>
            ) : (
              view === "task" &&
              activeFolder &&
              activeFolder.files.length > 0 && (
                <Button
                  className="gap-1.5"
                  disabled={zipping}
                  onClick={() => void downloadZip(activeFolder.files.map((f) => f.assetId), activeFolder.name)}
                >
                  {zipping ? <Spinner className="size-4" /> : <FileArchive className="size-4" />}
                  Download all
                </Button>
              )
            )}
          </div>
        )}
      </div>

      {/* Left rail */}
      <div className="hidden min-h-0 flex-col overflow-y-auto md:col-start-1 md:row-start-2 md:flex">
        <Tree indent={TREE_INDENT} tree={tree} toggleIconType="plus-minus">
          {tree.getItems().map((item) => {
            const id = item.getId()
            const data = item.getItemData()
            const isActive = id === activeRailId
            const LeafIcon = id.startsWith(TASK_PREFIX) && isActive ? FolderOpen : (data.icon ?? FileIcon)

            return (
              <Fragment key={id}>
                {/*
                  Per-row indent guides, as on the dashboard Files page (see the wrapper comment there): painted only
                  across this row's indent so they never show through the labels on the shell's tinted background.
                */}
                <div
                  style={{ "--tree-padding": `${item.getItemMeta().level * TREE_INDENT}px` } as React.CSSProperties}
                  className="relative flex flex-col not-last:pb-0.5 before:pointer-events-none before:absolute before:inset-y-0 before:-start-1.25 before:w-(--tree-padding) before:bg-[repeating-linear-gradient(to_right,transparent_0,transparent_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)))]"
                >
                  <TreeItem item={item} data-selected={isActive} className="not-last:pb-0">
                    <TreeItemLabel className="w-full bg-transparent in-data-[selected=true]:bg-primary/10 in-data-[selected=true]:text-primary-ink">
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
                        <span className="min-w-0 flex-1 truncate text-left" title={item.getItemName()}>
                          {item.getItemName()}
                        </span>
                        {typeof data.count === "number" && (
                          <span className="text-xs text-muted-foreground">{data.count}</span>
                        )}
                      </span>
                    </TreeItemLabel>
                  </TreeItem>
                </div>

                {id === TASKS_ID && item.isExpanded() && loaded && folders.length === 0 && (
                  <div className="relative ps-[calc(var(--tree-indent)+2.5rem)] pe-1.5 pb-0.5 before:pointer-events-none before:absolute before:inset-y-0 before:-start-1.25 before:w-(--tree-indent) before:bg-[repeating-linear-gradient(to_right,transparent_0,transparent_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)-1px),var(--border)_calc(var(--tree-indent)))]">
                    <p className="py-1.5 text-xs text-muted-foreground">No requested tasks yet.</p>
                  </div>
                )}
              </Fragment>
            )
          })}
        </Tree>
      </div>

      {/* Main content */}
      <div className="relative flex min-h-[360px] min-w-0 flex-col rounded-xl border border-border p-4 md:col-start-2 md:row-start-2 md:min-h-0">
        <ContextMenu>
          <ContextMenuTrigger className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{renderBody()}</div>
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
          </ContextMenuContent>
        </ContextMenu>
      </div>
    </div>
  )
}

function CenteredSpinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-12">
      <Spinner className="size-5 text-muted-foreground" />
    </div>
  )
}

function EmptyState({
  icon: Icon,
  title,
  tip,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  title: string
  /** Why it's empty and when that changes — behind a (?) after the title. */
  tip?: { label: string; content: string }
  /** Only what the client can do about it; the explanation goes in `tip`. */
  description?: string
  action?: React.ReactNode
}) {
  // WP3.D: built on the design system's Empty (title, one line, one action); the props stay as they were.
  return (
    <Empty className="gap-3 px-6 py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <div className="flex items-center gap-1.5">
          <EmptyTitle>{title}</EmptyTitle>
          {tip && <HelpTip label={tip.label} content={tip.content} />}
        </div>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

function TaskFolderCard({
  folder,
  zipping,
  onOpen,
  onDownloadAll,
}: {
  folder: TaskFolder
  zipping: boolean
  onOpen: () => void
  onDownloadAll: () => void
}) {
  const poster = folder.files.find((file) => file.head.previewUrl)?.head.previewUrl ?? null
  const [posterBroken, setPosterBroken] = useState(false)
  const count = folder.files.length

  return (
    <div className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onOpen()
          }
        }}
        className="relative flex aspect-video cursor-pointer items-center justify-center overflow-hidden bg-muted/60"
      >
        {poster && !posterBroken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poster}
            alt=""
            draggable={false}
            className="size-full object-cover opacity-80"
            onError={() => setPosterBroken(true)}
          />
        ) : (
          <Folder className="size-9 text-muted-foreground" strokeWidth={1.5} />
        )}
        {folder.status && (
          <span className="absolute bottom-1.5 left-1.5 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm">
            {TASK_STATUS_LABEL[folder.status]}
          </span>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="secondary"
                size="icon-sm"
                onClick={(e: React.MouseEvent) => e.stopPropagation()}
                className={cn("absolute top-1.5 right-1.5 shadow-sm transition-opacity", HOVER_REVEAL)}
                aria-label="Task actions"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={onOpen}>
              <FolderOpen aria-hidden="true" />
              Open
            </DropdownMenuItem>
            <DropdownMenuItem disabled={count === 0 || zipping} onClick={onDownloadAll}>
              <FileArchive aria-hidden="true" />
              Download all as zip
            </DropdownMenuItem>
            {folder.productLink && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => window.open(folder.productLink!, "_blank", "noopener")}>
                  <ExternalLink aria-hidden="true" />
                  Open review page
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground" title={folder.name}>
          <Folder className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{folder.name}</span>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {count === 0 ? (
            "No files yet"
          ) : (
            <>
              {count} {count === 1 ? "file" : "files"} &bull; {formatFileSize(folder.totalBytes)}
            </>
          )}
        </p>
      </div>
    </div>
  )
}

function FilePreview({ file }: { file: PortalFile }) {
  const [broken, setBroken] = useState(false)
  const src = file.head.previewUrl

  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={file.head.fileName}
        draggable={false}
        className="size-full object-cover"
        onError={() => setBroken(true)}
      />
    )
  }
  const Icon = (file.head.mediaKind && kindIcon[file.head.mediaKind]) || FileIcon
  return <Icon className="size-8 text-muted-foreground" strokeWidth={1.5} />
}

function PortalFileCard({
  file,
  taskName,
  productLink,
  selected,
  busy,
  onToggleSelected,
  onOpen,
  onDownload,
}: {
  file: PortalFile
  /** Shown in the meta line on "All files", where cards from different tasks sit side by side. */
  taskName?: string
  productLink: string | null
  selected: boolean
  busy: boolean
  onToggleSelected: () => void
  onOpen: () => void
  onDownload: (version: PortalDocumentResponse) => void
}) {
  const { head } = file
  const olderVersions = file.versions.filter((v) => v.versionId !== head.versionId)
  const meta = [taskName, formatFileSize(head.sizeBytes), formatPortalDate(head.uploadedAt)].filter(Boolean)

  return (
    <div
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow",
        selected && "border-primary ring-2 ring-primary/40"
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onOpen()
          }
        }}
        className="relative flex aspect-video cursor-pointer items-center justify-center overflow-hidden bg-muted/60"
      >
        {/* Keyed so a refreshed presigned URL gets a fresh "broken" state. */}
        <FilePreview key={head.previewUrl ?? head.versionId} file={file} />

        <div
          className={cn(
            "absolute top-1.5 left-1.5 flex rounded-md bg-background/90 p-1 shadow-sm transition-opacity",
            !selected && HOVER_REVEAL
          )}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Checkbox checked={selected} onCheckedChange={onToggleSelected} aria-label={`Select ${head.fileName}`} />
        </div>

        {(head.versionNumber > 1 || busy) && (
          <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1">
            {busy && (
              <span className="flex items-center gap-1 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm">
                <Spinner className="size-3" />
                Preparing
              </span>
            )}
            {head.versionNumber > 1 && (
              <span className="rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm">
                v{head.versionNumber}
              </span>
            )}
          </div>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="secondary"
                size="icon-sm"
                onClick={(e: React.MouseEvent) => e.stopPropagation()}
                className={cn("absolute top-1.5 right-1.5 shadow-sm transition-opacity", HOVER_REVEAL)}
                aria-label="File actions"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem disabled={busy} onClick={() => onDownload(head)}>
              <Download aria-hidden="true" />
              Download
            </DropdownMenuItem>
            {olderVersions.length > 0 && (
              <>
                <DropdownMenuSeparator />
                {olderVersions.map((version) => (
                  <DropdownMenuItem key={version.versionId} disabled={busy} onClick={() => onDownload(version)}>
                    <Download aria-hidden="true" />
                    Download v{version.versionNumber}
                  </DropdownMenuItem>
                ))}
              </>
            )}
            {productLink && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => window.open(productLink, "_blank", "noopener")}>
                  <ExternalLink aria-hidden="true" />
                  Open review page
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <p className="truncate text-sm font-medium text-foreground" title={head.fileName}>
          {head.fileName}
        </p>
        <p className="truncate text-xs text-muted-foreground">{meta.join(" • ")}</p>
      </div>
    </div>
  )
}
