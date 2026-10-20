"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowDownUp, FileText, FolderOpen, Image as ImageIcon, Lock, Play, Upload } from "lucide-react"

import {
  ApiError,
  ensureProjectFolder,
  getReviewFolder,
  getReviewFolderChildren,
  moveReviewItems,
} from "@/lib/api"
import type { ReviewChildrenSort, ReviewExplorerAssetResponse, ReviewFolderResponse } from "@/lib/api"
import { uploadFileToReviewLibrary } from "@/lib/review-upload"
import { formatFileSize } from "@/lib/portal-format"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

/**
 * What a task points at. Both are addresses in this app's own Storage, and both carry the name they were picked
 * under — the same shape as a project link (a url plus its label), so the cell has something to show without
 * fetching. A later rename doesn't rewrite old links; the id still opens the right place.
 */
export function rawFolderUrl(folderId: string, name: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin
  return `${origin}/dashboard/files?folder=${encodeURIComponent(folderId)}&name=${encodeURIComponent(name)}`
}

export function rawAssetUrl(folderId: string, assetId: string, name: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin
  return (
    `${origin}/dashboard/files?folder=${encodeURIComponent(folderId)}` +
    `&asset=${encodeURIComponent(assetId)}&name=${encodeURIComponent(name)}`
  )
}

/** Reads back what {@link rawFolderUrl} / {@link rawAssetUrl} wrote: the label, and whether it is a whole folder. */
export function readRawLink(value: string): { label: string; folderId: string; assetId: string | null } | null {
  if (typeof window === "undefined") return null
  try {
    const url = new URL(value)
    if (url.origin !== window.location.origin || url.pathname !== "/dashboard/files") return null
    const folderId = url.searchParams.get("folder")
    if (!folderId) return null
    return {
      label: url.searchParams.get("name") || "Raw files",
      folderId,
      assetId: url.searchParams.get("asset"),
    }
  } catch {
    return null
  }
}

type Tab = "project" | "brand"
type SortKey = "name-asc" | "name-desc" | "newest" | "oldest" | "largest" | "smallest"
type KindFilter = "all" | "video" | "image" | "document"

/**
 * VX-TASK-FOOTAGE-PICKER-SORT-001 — six rules, each a (field, direction) pair the library already sorts by, so the
 * order on screen is the server's order and not a re-sort of one page.
 */
const SORT_RULES: Record<SortKey, { label: string; sort: ReviewChildrenSort; dir: "asc" | "desc" }> = {
  "name-asc": { label: "Name A–Z", sort: "name", dir: "asc" },
  "name-desc": { label: "Name Z–A", sort: "name", dir: "desc" },
  newest: { label: "Newest first", sort: "createdAt", dir: "desc" },
  oldest: { label: "Oldest first", sort: "createdAt", dir: "asc" },
  largest: { label: "Largest first", sort: "sizeBytes", dir: "desc" },
  smallest: { label: "Smallest first", sort: "sizeBytes", dir: "asc" },
}

/**
 * VX-TASK-FOOTAGE-PICKER-FILTER-001 — the drawn menu also lists Audio, which is left out: the library stores a file
 * as one of image, video or PDF/document, so an Audio filter could only ever come back empty.
 */
const FILTER_LABELS: Record<KindFilter, string> = {
  all: "All file types",
  video: "Video",
  image: "Image",
  document: "Document",
}

interface Crumb {
  id: string
  name: string
}

type Choice =
  | { kind: "folder"; id: string; name: string }
  | { kind: "asset"; id: string; folderId: string; name: string }

function kindOf(asset: ReviewExplorerAssetResponse): KindFilter {
  if (asset.mediaKind === "VIDEO") return "video"
  if (asset.mediaKind === "IMAGE") return "image"
  return "document"
}

function kindLabel(asset: ReviewExplorerAssetResponse) {
  const size = asset.currentVersion?.sizeBytes
  const kind = asset.mediaKind === "VIDEO" ? "Video" : asset.mediaKind === "IMAGE" ? "Image" : "Document"
  return size ? `${kind} · ${formatFileSize(size)}` : kind
}

/**
 * VX-TASK-FOOTAGE-PICKER-001 (and 80–83) — "Link raw files". Raw material lives in this agency's Storage and is
 * shared; a task points at one piece of it. Browsing a folder and choosing it are deliberately different clicks: the
 * name opens it, the checkbox (or "Select this folder") picks it.
 *
 * <p>One target per task, because that is what a task can hold: the footage cell is one address. To hand over a set
 * of files, pick the folder they are in.
 */
export default function RawFilesPicker({
  workspaceId,
  project,
  brand,
  taskTitle,
  initialLink,
  onClose,
  onChoose,
}: {
  workspaceId: string
  project: { id: number; name: string }
  /** The brand this project sits under — null when the project is itself the brand. */
  brand: { id: number; name: string } | null
  taskTitle: string
  /**
   * VX-TASK-FOOTAGE-FOLDER-EDIT-001 — what this cell already points at, as {@link readRawLink} reads it. Reopening
   * shows it ticked where it lives, so Apply without touching anything saves the same thing back.
   */
  initialLink?: { folderId: string; assetId: string | null; label: string } | null
  onClose: () => void
  /** Saves the link on the task; resolves to a message when the save failed. */
  onChoose: (url: string) => Promise<string | null>
}) {
  const [tab, setTab] = useState<Tab>("project")
  const [roots, setRoots] = useState<{ project: string | null; brand: string | null }>({ project: null, brand: null })
  const [path, setPath] = useState<Crumb[]>([])
  const [result, setResult] = useState<{
    key: string
    folders: ReviewFolderResponse[]
    assets: ReviewExplorerAssetResponse[]
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** VX-RESOURCE-PERMISSION-001 — set when the folder itself was refused, which is a state, not an error message. */
  const [denied, setDenied] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<SortKey>("name-asc")
  const [filter, setFilter] = useState<KindFilter>("all")
  // Reopening starts from what the cell holds: ticked, and unchanged if Apply is pressed straight away.
  const [choice, setChoice] = useState<Choice | null>(
    !initialLink
      ? null
      : initialLink.assetId
        ? { kind: "asset", id: initialLink.assetId, folderId: initialLink.folderId, name: initialLink.label }
        : { kind: "folder", id: initialLink.folderId, name: initialLink.label }
  )
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const brandAvailable = brand !== null
  const rootId = tab === "project" ? roots.project : roots.brand
  const currentId = path.length > 0 ? path[path.length - 1].id : rootId
  const currentName = path.length > 0 ? path[path.length - 1].name : tab === "project" ? project.name : brand?.name ?? ""

  // The two tabs' root folders, made on demand the same way the "Raw files & assets" card makes the project's.
  useEffect(() => {
    let cancelled = false
    ensureProjectFolder(workspaceId, project.id, project.name)
      .then((res) => {
        if (!cancelled) setRoots((current) => ({ ...current, project: res.data.id }))
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Couldn't open this project's files.")
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, project.id, project.name])

  useEffect(() => {
    if (!brand) return
    let cancelled = false
    ensureProjectFolder(workspaceId, brand.id, brand.name)
      .then((res) => {
        if (!cancelled) setRoots((current) => ({ ...current, brand: res.data.id }))
      })
      .catch(() => {
        // The brand tab simply stays empty; the project tab is what this dialog is for.
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, brand])

  // Each answer carries the question it answers, so a slow folder can never overwrite a newer one.
  const listingKey = currentId ? `${currentId}#${sort}#${reloadKey}` : null
  const listing = result && result.key === listingKey ? result : null

  useEffect(() => {
    if (!listingKey || !currentId) return
    let cancelled = false
    getReviewFolderChildren(currentId, { sort: SORT_RULES[sort].sort, dir: SORT_RULES[sort].dir })
      .then((res) => {
        if (!cancelled) setResult({ key: listingKey, folders: res.data.folders, assets: res.data.assets })
      })
      .catch((err) => {
        if (cancelled) return
        setResult({ key: listingKey, folders: [], assets: [] })
        // 403 is an answer about this person, not about the folder — it gets the locked state, not a red line.
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          setDenied(true)
          return
        }
        setError(err instanceof ApiError ? err.message : "Couldn't read this folder.")
      })
    return () => {
      cancelled = true
    }
  }, [listingKey, currentId, sort])

  // Reopening lands where the saved thing lives — a folder beside its siblings, a file inside its folder — so what
  // the cell holds is on screen and ticked, not something you have to find again.
  // A ref, not state: locating happens once and changes nothing on screen by itself.
  const located = useRef(false)
  useEffect(() => {
    if (!initialLink || !roots.project || located.current) return
    located.current = true
    getReviewFolder(initialLink.folderId)
      .then(({ data }) => {
        const trail = data.breadcrumb.filter((crumb) => !crumb.deleted)
        const rootIndex = trail.findIndex((crumb) => crumb.id === roots.project)
        // Below this project's own root only; a folder from somewhere else leaves the dialog at Root.
        if (rootIndex < 0) return
        const below = trail.slice(rootIndex + 1).map((crumb) => ({ id: crumb.id, name: crumb.name }))
        setPath(initialLink.assetId ? [...below, { id: data.folder.id, name: data.folder.name }] : below)
      })
      .catch(() => {
        // Gone, or not ours: the cell keeps its link, the dialog just opens at the root.
      })
  }, [initialLink, roots.project])

  const needle = query.trim().toLowerCase()
  const folders = (listing?.folders ?? []).filter((f) => !needle || f.name.toLowerCase().includes(needle))
  const assets = (listing?.assets ?? []).filter(
    (a) => (!needle || a.name.toLowerCase().includes(needle)) && (filter === "all" || kindOf(a) === filter)
  )

  function open(folder: ReviewFolderResponse) {
    setPath((current) => [...current, { id: folder.id, name: folder.name }])
    setQuery("")
    setDenied(false)
    setError(null)
  }

  function goTo(index: number) {
    setPath((current) => current.slice(0, index))
    setQuery("")
    setDenied(false)
    setError(null)
  }

  function switchTab(next: Tab) {
    setTab(next)
    setPath([])
    setChoice(null)
    setQuery("")
    setDenied(false)
    setError(null)
  }

  async function apply() {
    if (!choice) return
    setSaving(true)
    const url =
      choice.kind === "folder"
        ? rawFolderUrl(choice.id, choice.name)
        : rawAssetUrl(choice.folderId, choice.id, choice.name)
    const failure = await onChoose(url)
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    onClose()
  }

  /** Upload lands in the workspace root first (the library's own rule), then moves into the folder on screen. */
  async function upload(files: FileList | null) {
    if (!files || files.length === 0 || !currentId) return
    for (const file of Array.from(files)) {
      setUploading(file.name)
      try {
        const initiated = await uploadFileToReviewLibrary(file, { workspaceId })
        await moveReviewItems({
          workspaceId,
          items: [{ type: "ASSET", id: initiated.assetId }],
          targetFolderId: currentId,
        })
        toast.add({ type: "success", title: `Uploaded “${file.name}”` })
      } catch (err) {
        toast.add({
          type: "error",
          title: `Couldn't upload “${file.name}”`,
          description: err instanceof ApiError ? err.message : err instanceof Error ? err.message : undefined,
        })
      } finally {
        setUploading(null)
      }
    }
    setReloadKey((k) => k + 1)
  }

  const chosenHere = (item: Choice) =>
    choice !== null && choice.kind === item.kind && choice.id === item.id

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-3 sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Link raw files</DialogTitle>
            <HelpTip
              topic="Link raw files"
              content="One target per task, and nothing is copied or moved: the files stay where they are, and clearing the link later leaves them alone."
            />
          </div>
          <DialogDescription>
            {brand ? `${brand.name} / ${project.name}` : project.name} · for “{taskTitle}”
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          {(["project", "brand"] as const).map((key) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={tab === key ? "default" : "outline"}
              disabled={key === "brand" && !brandAvailable}
              title={
                key === "brand" && !brandAvailable
                  ? "This project is the brand — its files are under Project files."
                  : undefined
              }
              onClick={() => switchTab(key)}
            >
              {key === "project" ? "Project files" : "Brand files"}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files..."
            aria-label="Search files in this folder"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
          />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
              <ArrowDownUp className="size-3.5" />
              Sort
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(Object.keys(SORT_RULES) as SortKey[]).map((key) => (
                <DropdownMenuCheckboxItem key={key} checked={sort === key} onCheckedChange={() => setSort(key)}>
                  {SORT_RULES[key].label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              {filter === "all" ? "Filter" : FILTER_LABELS[filter]}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(Object.keys(FILTER_LABELS) as KindFilter[]).map((key) => (
                <DropdownMenuCheckboxItem key={key} checked={filter === key} onCheckedChange={() => setFilter(key)}>
                  {FILTER_LABELS[key]}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Folder path" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <button type="button" onClick={() => goTo(0)} className="hover:text-foreground">
              Root
            </button>
            {path.map((crumb, index) => (
              <span key={crumb.id} className="flex min-w-0 items-center gap-1">
                <span>/</span>
                <button
                  type="button"
                  onClick={() => goTo(index + 1)}
                  className="max-w-40 truncate hover:text-foreground"
                >
                  {crumb.name}
                </button>
              </span>
            ))}
          </nav>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={!currentId || uploading !== null}
            onClick={() => fileInput.current?.click()}
          >
            {uploading ? <Spinner className="size-3.5" /> : <Upload className="size-3.5" />}
            {uploading ? `Uploading ${uploading}` : "Upload here"}
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void upload(e.target.files)
              e.target.value = ""
            }}
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="min-h-48 flex-1 overflow-y-auto rounded-lg border border-border">
          {denied ? (
            /* VX-RESOURCE-PERMISSION-001 — storage is shared, so a folder can be real and still not yours. Say which
               of the two it is, and who can change it, rather than showing an empty shelf. */
            <div className="flex flex-col items-center gap-1.5 px-6 py-10 text-center">
              <Lock className="size-6 text-muted-foreground" />
              <p className="text-sm font-medium">You do not have access to these files</p>
              <p className="text-xs text-muted-foreground">Ask your project administrator for access.</p>
            </div>
          ) : !listing ? (
            /* VX-RESOURCE-LOADING-001 — a slow folder never costs you the pick you already made. */
            <div className="flex flex-col items-center gap-1.5 px-6 py-10 text-center">
              <Spinner className="size-5 text-muted-foreground" />
              <p className="text-sm font-medium">Loading files…</p>
              {choice && <p className="text-xs text-muted-foreground">Your existing selection is kept.</p>}
            </div>
          ) : folders.length === 0 && assets.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-6 py-10 text-center">
              <FolderOpen className="size-6 text-muted-foreground" />
              {/* VX-TASK-FOOTAGE-PICKER-NORESULTS-001 — an empty list is not an empty choice: what was already
                  picked stays picked (the footer still names it), so a search that finds nothing costs nothing. */}
              <p className="text-sm font-medium">
                {needle || filter !== "all"
                  ? "No files match your search"
                  : tab === "brand"
                    ? "No brand files yet"
                    : "Nothing here yet"}
              </p>
              <p className="text-xs text-muted-foreground">
                {needle || filter !== "all"
                  ? "Try another search or folder."
                  : tab === "brand"
                    ? "Add shared brand assets to reuse across projects."
                    : "Upload here, or pick another folder."}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {folders.map((folder) => {
                const item: Choice = { kind: "folder", id: folder.id, name: folder.name }
                return (
                  <li
                    key={folder.id}
                    className={cn("flex items-center gap-2.5 px-3 py-2", chosenHere(item) && "bg-muted")}
                  >
                    <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
                    {/* The name browses into it; only the checkbox chooses it. */}
                    <button type="button" onClick={() => open(folder)} className="flex min-w-0 flex-1 flex-col text-left">
                      <span className="truncate text-sm font-medium">{folder.name}</span>
                      <span className="text-xs text-muted-foreground">
                        Folder · {folder.itemCount} {folder.itemCount === 1 ? "item" : "items"}
                      </span>
                    </button>
                    <Checkbox
                      aria-label={`Link the folder ${folder.name}`}
                      checked={chosenHere(item)}
                      onCheckedChange={(on) => setChoice(on ? item : null)}
                    />
                  </li>
                )
              })}
              {assets.map((asset) => {
                const item: Choice = {
                  kind: "asset",
                  id: asset.id,
                  folderId: asset.folderId,
                  name: asset.name,
                }
                const Icon = asset.mediaKind === "VIDEO" ? Play : asset.mediaKind === "IMAGE" ? ImageIcon : FileText
                return (
                  <li
                    key={asset.id}
                    className={cn("flex items-center gap-2.5 px-3 py-2", chosenHere(item) && "bg-muted")}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <button
                      type="button"
                      onClick={() => setChoice(chosenHere(item) ? null : item)}
                      className="flex min-w-0 flex-1 flex-col text-left"
                    >
                      <span className="truncate text-sm font-medium">{asset.name}</span>
                      <span className="text-xs text-muted-foreground">{kindLabel(asset)}</span>
                    </button>
                    <Checkbox
                      aria-label={`Link ${asset.name}`}
                      checked={chosenHere(item)}
                      onCheckedChange={(on) => setChoice(on ? item : null)}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {currentId && (
          <button
            type="button"
            onClick={() => setChoice({ kind: "folder", id: currentId, name: currentName })}
            className="self-start text-sm font-medium text-foreground underline underline-offset-2"
          >
            Select this folder
          </button>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-xs text-muted-foreground">
            {choice ? `1 selected · ${choice.name}` : "No files selected"}
          </span>
          <span className="flex gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled={saving || !choice} onClick={() => void apply()} className="gap-2">
              {saving && <Spinner className="size-4" />}
              {saving ? "Saving…" : "Apply"}
            </Button>
          </span>
        </div>

      </DialogContent>
    </Dialog>
  )
}
