"use client"

/** The cells of the Files grid: a folder, a file, an upload in flight, and the two states
 *  the grid can be in instead (empty, loading). All leaf components — every decision is
 *  made by FilesView and arrives as a prop. */
import { useEffect, useState } from "react"
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  File as FileIcon,
  FileText,
  Film,
  Copy,
  Download,
  Folder,
  FolderInput,
  FolderOpen,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
  Ungroup,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatBytes } from "@/lib/format-bytes"
import { formatDateLabel } from "@/lib/format-invitation"
import { muxThumbnailUrl } from "@/lib/video-preview"
import { getReviewImageViewUrl } from "@/lib/api"
import type { ReviewExplorerAssetResponse, ReviewFolderResponse, ReviewMediaKind } from "@/lib/api"
import {
  isProcessing,
  type DragSourceHandlers,
  type DropZoneHandlers,
} from "@/components/dashboard/files/files-shared"
import { TERMINAL_PHASES, uploadStatusText, type UploadQueueItem } from "@/components/dashboard/files/upload-queue"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { HelpTip } from "@/components/ui/help-tip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"

const kindIcon: Record<ReviewMediaKind, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  IMAGE: ImageIcon,
  VIDEO: Film,
  PDF: FileText,
}

export function CenteredSpinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-12">
      <Spinner className="size-5 text-muted-foreground" />
    </div>
  )
}

/** No `onUploadClick` = read-only viewer (a workspace editor): nothing to upload, so no call to. */
export function EmptyState({ hasQuery, onUploadClick }: { hasQuery: boolean; onUploadClick?: () => void }) {
  const Icon = onUploadClick ? CloudUpload : FolderOpen
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-6" strokeWidth={1.75} />
      </span>
      {hasQuery ? (
        <p className="text-sm text-muted-foreground">No files match your search.</p>
      ) : !onUploadClick ? (
        <div className="flex items-center gap-1.5">
          <p className="text-sm text-muted-foreground">Nothing here yet.</p>
          <HelpTip
            topic="this folder"
            content="Files of your projects and tasks show up here — ask an Owner or Supervisor to add or reorganise files."
          />
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Drag images, videos, or folders here to upload.</p>
          <Button onClick={onUploadClick}>Upload</Button>
        </>
      )}
    </div>
  )
}

/**
 * One file of the upload queue (video-review R6, `upload-queue.ts`): waiting, uploading, processing, ready, or failed —
 * each with its own action. "Uploaded" and "ready to watch" are different steps, and say so.
 */
export function UploadCard({
  upload,
  onDismiss,
  onRetry,
  onCancel,
  onChoose,
}: {
  upload: UploadQueueItem
  onDismiss: () => void
  onRetry: () => void
  onCancel: () => void
  onChoose: (choice: "NEW_ASSET" | "NEW_VERSION") => void
}) {
  const percent = upload.totalBytes > 0 ? Math.round((upload.loadedBytes / upload.totalBytes) * 100) : 0
  const failed = upload.phase === "FAILED_UPLOAD" || upload.phase === "FAILED_PROCESSING"
  const working = upload.phase === "UPLOADED" || upload.phase === "PROCESSING"
  const status = uploadStatusText(upload)

  return (
    <div
      data-upload-phase={upload.phase}
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card",
        upload.phase === "NEEDS_CHOICE" ? "border-amber-500/60" : "border-border"
      )}
    >
      <div className="relative flex aspect-video flex-col items-center justify-center gap-2 bg-muted/60 px-4">
        {upload.phase === "NEEDS_CHOICE" ? (
          <div className="flex w-full flex-col gap-1.5">
            <p className="text-center text-xs text-muted-foreground">
              A file named &ldquo;{upload.conflictAssetName}&rdquo; is already here.
            </p>
            <Button size="xs" variant="secondary" onClick={() => onChoose("NEW_ASSET")}>
              Upload as new file
            </Button>
            <Button size="xs" variant="outline" onClick={() => onChoose("NEW_VERSION")} className="truncate">
              Add as new version of &ldquo;{upload.conflictAssetName}&rdquo;
            </Button>
          </div>
        ) : failed ? (
          <>
            <AlertCircle className="size-6 text-destructive" strokeWidth={1.75} />
            <p className="line-clamp-2 text-center text-xs text-destructive">{upload.error ?? status}</p>
            {upload.phase === "FAILED_UPLOAD" && (
              <Button size="xs" variant="secondary" className="gap-1" onClick={onRetry}>
                <RotateCcw className="size-3" />
                Retry
              </Button>
            )}
          </>
        ) : upload.phase === "READY" ? (
          <CheckCircle2 className="size-6 text-primary-ink" strokeWidth={1.75} />
        ) : working ? (
          <Spinner className="size-5 text-muted-foreground" />
        ) : (
          <>
            <CloudUpload className="size-6 text-muted-foreground" strokeWidth={1.5} />
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
            </div>
          </>
        )}
        {(TERMINAL_PHASES.has(upload.phase) || upload.phase === "FAILED_UPLOAD") && (
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={onDismiss}
            className="absolute top-1.5 right-1.5 shadow-sm"
            aria-label="Dismiss"
          >
            <X className="size-4" />
          </Button>
        )}
        {(upload.phase === "QUEUED" || upload.phase === "UPLOADING" || upload.phase === "NEEDS_CHOICE") && (
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={onCancel}
            className="absolute top-1.5 right-1.5 shadow-sm"
            aria-label="Cancel upload"
          >
            <X className="size-4" />
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <p className="truncate text-sm font-medium text-foreground" title={upload.name}>
          {upload.name}
        </p>
        <p className="truncate text-xs text-muted-foreground" title={status}>
          {upload.intent === "NEW_VERSION" && upload.targetAssetName && upload.phase !== "NEEDS_CHOICE"
            ? `New version of “${upload.targetAssetName}” · `
            : ""}
          {status}
          {upload.phase === "UPLOADING" ? ` of ${formatBytes(upload.totalBytes)}` : ""}
        </p>
      </div>
    </div>
  )
}

export function FolderCard({
  folder,
  displayName,
  isDragging,
  isDropTarget,
  dndProps,
  onContextMenu,
  onOpen,
  onRename,
  onMove,
  onCopy,
  onDownload,
  downloading,
  onDelete,
  onUngroup,
}: {
  folder: ReviewFolderResponse
  /** What to call it — a task folder shows its task's title rather than the id it's named after. */
  displayName?: string
  isDragging: boolean
  isDropTarget: boolean
  dndProps: DragSourceHandlers & DropZoneHandlers
  onContextMenu: () => void
  onOpen: () => void
  /** Rename / move / copy / delete are absent for a read-only viewer. */
  onRename?: () => void
  onMove?: () => void
  onCopy?: () => void
  onDownload: () => void
  downloading: boolean
  onDelete?: () => void
  /** Absent when the caller may not ungroup this folder. */
  onUngroup?: () => void
}) {
  const posterTile = folder.preview?.tiles.find((tile) => tile.playbackId && tile.thumbnailToken)
  const [posterBroken, setPosterBroken] = useState(false)

  return (
    <div
      {...dndProps}
      onContextMenu={onContextMenu}
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-[opacity,box-shadow]",
        isDragging && "opacity-50",
        isDropTarget && "border-primary ring-2 ring-primary/40"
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
        className={cn(
          "relative flex aspect-video cursor-pointer items-center justify-center bg-muted/60",
          isDropTarget && "bg-primary/10"
        )}
      >
        {posterTile?.playbackId && posterTile.thumbnailToken && !posterBroken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={muxThumbnailUrl(posterTile.playbackId, posterTile.thumbnailToken)}
            alt=""
            draggable={false}
            className="size-full object-cover opacity-80"
            onError={() => setPosterBroken(true)}
          />
        ) : isDropTarget ? (
          <FolderOpen className="size-9 text-primary-ink" strokeWidth={1.5} />
        ) : (
          <Folder className="size-9 text-muted-foreground" strokeWidth={1.5} />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="secondary"
                size="icon-sm"
                onClick={(e: React.MouseEvent) => e.stopPropagation()}
                className="absolute top-1.5 right-1.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                aria-label="Folder actions"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {onRename && (
              <DropdownMenuItem onClick={onRename}>
                <Pencil aria-hidden="true" />
                Rename
              </DropdownMenuItem>
            )}
            {onMove && (
              <DropdownMenuItem onClick={onMove}>
                <FolderInput aria-hidden="true" />
                Move to…
              </DropdownMenuItem>
            )}
            {onCopy && (
              <DropdownMenuItem onClick={onCopy}>
                <Copy aria-hidden="true" />
                Copy to…
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={onDownload} disabled={downloading}>
              <Download aria-hidden="true" />
              {downloading ? "Downloading…" : "Download"}
            </DropdownMenuItem>
            {onUngroup && (
              <DropdownMenuItem onClick={onUngroup}>
                <Ungroup aria-hidden="true" />
                Ungroup
              </DropdownMenuItem>
            )}
            {onDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={onDelete}>
                  <Trash2 aria-hidden="true" />
                  Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground" title={displayName ?? folder.name}>
          <Folder className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{displayName ?? folder.name}</span>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {folder.itemCount} {folder.itemCount === 1 ? "item" : "items"} &bull; {formatBytes(folder.totalBytes)}
        </p>
      </div>
    </div>
  )
}

export function AssetPreview({ asset }: { asset: ReviewExplorerAssetResponse }) {
  const version = asset.currentVersion
  const ready = version?.pipelineStatus === "READY"
  const versionId = version?.id
  const isImage = asset.mediaKind === "IMAGE"
  const [imageUrl, setImageUrl] = useState<{ versionId: string; url: string } | null>(null)
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    if (!isImage || !ready || !versionId) return
    let cancelled = false
    getReviewImageViewUrl(versionId)
      .then(({ data }) => {
        if (!cancelled) setImageUrl({ versionId, url: data.url })
      })
      .catch(() => {
        // No preview — the card falls back to the kind icon.
      })
    return () => {
      cancelled = true
    }
  }, [isImage, ready, versionId])

  const src = broken
    ? null
    : isImage
      ? imageUrl && imageUrl.versionId === versionId
        ? imageUrl.url
        : null
      : ready && version?.playbackId && version.thumbnailToken
        ? muxThumbnailUrl(version.playbackId, version.thumbnailToken)
        : null

  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={asset.name}
        draggable={false}
        className="size-full object-cover"
        onError={() => setBroken(true)}
      />
    )
  }
  const Icon = kindIcon[asset.mediaKind] ?? FileIcon
  return <Icon className="size-8 text-muted-foreground" strokeWidth={1.5} />
}

export function FileCard({
  asset,
  isDragging,
  dndProps,
  versionDrop,
  onContextMenu,
  onOpen,
  onDownload,
  onMove,
  onCopy,
  onVersions,
  onStack,
  onDelete,
  onCreateShareLink,
  selected,
  selectionActive,
  onToggleSelect,
}: {
  asset: ReviewExplorerAssetResponse
  isDragging: boolean
  dndProps: DragSourceHandlers
  /**
   * Video-review R6 (V14): files dropped from the computer onto this card become its next version. `active` while a
   * drop would land here — the card says so before the drop. Absent = this card takes no drops.
   */
  versionDrop?: { props: DropZoneHandlers; active: boolean }
  onContextMenu: () => void
  onOpen?: () => void
  /** Downloads the current version; only offered where the versions dialog isn't. */
  onDownload?: () => void
  /** Every write (and the versions dialog, which can split versions off) is absent for a read-only viewer. */
  onMove?: () => void
  onCopy?: () => void
  onVersions?: () => void
  /** Absent while the file is still processing. */
  onStack?: () => void
  onDelete?: () => void
  onCreateShareLink?: () => void
  selected: boolean
  /** Something is selected — keep every checkbox visible, not just on hover. */
  selectionActive: boolean
  /** Absent = no checkbox: selecting only feeds "Group". */
  onToggleSelect?: () => void
}) {
  const status = asset.currentVersion?.pipelineStatus
  const sizeBytes = asset.currentVersion?.sizeBytes
  const hasFileActions = Boolean(onDownload || onCreateShareLink || onMove || onCopy)
  const hasVersionActions = Boolean(onVersions || onStack)
  const hasMenu = hasFileActions || hasVersionActions || Boolean(onDelete)

  return (
    <div
      {...dndProps}
      {...versionDrop?.props}
      onContextMenu={onContextMenu}
      data-version-drop-target={versionDrop?.active || undefined}
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-[opacity,box-shadow]",
        isDragging && "opacity-50",
        selected && "border-primary ring-2 ring-primary/40",
        versionDrop?.active && "border-primary ring-2 ring-primary/50"
      )}
    >
      <div
        role={onOpen ? "button" : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (onOpen && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault()
            onOpen()
          }
        }}
        className={cn(
          "relative flex aspect-video items-center justify-center overflow-hidden bg-muted/60",
          onOpen && "cursor-pointer"
        )}
      >
        <AssetPreview asset={asset} />
        {versionDrop?.active && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-primary/80 p-3 text-center">
            <p className="text-sm font-semibold text-primary-foreground">Drop to add a version to &ldquo;{asset.name}&rdquo;</p>
          </div>
        )}
        {/* Its own click target — must not open the file underneath. */}
        {onToggleSelect && (
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            className={cn(
              "absolute top-1.5 left-1.5 flex rounded-md bg-background/90 p-1 shadow-sm transition-opacity",
              selected || selectionActive
                ? "opacity-100"
                : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
            )}
          >
            <Checkbox checked={selected} onCheckedChange={() => onToggleSelect()} aria-label={`Select ${asset.name}`} />
          </span>
        )}
        {(isProcessing(status) || status === "FAILED" || asset.versionCount > 1) && (
          <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1">
            {isProcessing(status) && (
              <span className="flex items-center gap-1 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm">
                <Spinner className="size-3" />
                Processing
              </span>
            )}
            {status === "FAILED" && (
              <span className="rounded-md bg-destructive px-1.5 py-0.5 text-xs font-medium text-white shadow-sm">
                Failed
              </span>
            )}
            {asset.versionCount > 1 && (
              <span className="rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm">
                v{asset.currentVersion?.versionNumber ?? asset.versionCount}
              </span>
            )}
          </div>
        )}
        {hasMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="secondary"
                  size="icon-sm"
                  onClick={(e: React.MouseEvent) => e.stopPropagation()}
                  className="absolute top-1.5 right-1.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                  aria-label="File actions"
                />
              }
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {onDownload && (
                <DropdownMenuItem onClick={onDownload}>
                  <Download aria-hidden="true" />
                  Download
                </DropdownMenuItem>
              )}
              {onCreateShareLink && (
                <DropdownMenuItem onClick={onCreateShareLink}>
                  <Link2 aria-hidden="true" />
                  Create share link
                </DropdownMenuItem>
              )}
              {onMove && (
                <DropdownMenuItem onClick={onMove}>
                  <FolderInput aria-hidden="true" />
                  Move to…
                </DropdownMenuItem>
              )}
              {onCopy && (
                <DropdownMenuItem onClick={onCopy}>
                  <Copy aria-hidden="true" />
                  Copy to…
                </DropdownMenuItem>
              )}
              {hasFileActions && hasVersionActions && <DropdownMenuSeparator />}
              {onVersions && (
                <DropdownMenuItem onClick={onVersions}>
                  <History aria-hidden="true" />
                  Versions{asset.versionCount > 1 ? ` (${asset.versionCount})` : ""}
                </DropdownMenuItem>
              )}
              {onStack && (
                <DropdownMenuItem onClick={onStack}>
                  <Layers aria-hidden="true" />
                  Stack onto another file…
                </DropdownMenuItem>
              )}
              {onDelete && (
                <>
                  {(hasFileActions || hasVersionActions) && <DropdownMenuSeparator />}
                  <DropdownMenuItem variant="destructive" onClick={onDelete}>
                    <Trash2 aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <p className="truncate text-sm font-medium text-foreground" title={asset.name}>
          {asset.name}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {typeof sizeBytes === "number" && <>{formatBytes(sizeBytes)} &bull; </>}
          {formatDateLabel(asset.createdAt)}
        </p>
      </div>
    </div>
  )
}
