"use client"

import { useState } from "react"
import { Download, ExternalLink, FolderOpen, Link2, Pencil, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { toast } from "@/components/ui/toast"
import { readRawLink } from "@/components/dashboard/project/raw-files-picker"
import { getReviewFolderChildren } from "@/lib/api"
import { downloadReviewFolder } from "@/lib/review-folder-download"


/**
 * VX-RESOURCE-CONFLICT-001 / VX-RESOURCE-ERROR-001 — why a save didn't happen, because the two answers differ:
 * a rejected value is retried after fixing it, a task that moved underneath us has to be re-read first.
 */
export type CellSaveFailure = { message: string; conflict?: boolean }

/** The addresses a browser will follow. Our own raw-file links are absolute URLs too, so they pass here unchanged. */
function isFollowable(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

function hostOf(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "")
  } catch {
    return value
  }
}

/**
 * VX-TASK-FOOTAGE-MENU-001 → URL-001 → URL-SAVED-001 → LINK-ACTIONS-001. One cell, four states:
 *
 * <ol>
 *   <li>empty — the two places footage comes from: this project's raw files, or an address;</li>
 *   <li>"Footage URL" — the address form, with Cancel and Apply;</li>
 *   <li>linked — the host (or "Raw files"), which is what a list column has room for;</li>
 *   <li>its menu — Edit, Open, Clear.</li>
 * </ol>
 *
 * <p>The full address is never truncated in storage, only on screen: Edit reopens it whole, after a reload as well.
 */
export default function FootageCell({
  label,
  value,
  canManage,
  onSave,
  onPickRawFiles,
  workspaceId,
  onReload,
  editing,
  onEditingChange,
}: {
  /** What this cell holds, for screen readers: "Raw footage", or a custom column's name. */
  label: string
  value: string | null
  canManage: boolean
  /** Resolves to what went wrong, or null once saved. An empty string clears the cell. */
  onSave: (url: string) => Promise<CellSaveFailure | null>
  onPickRawFiles: (link?: { folderId: string; assetId: string | null; label: string }) => void
  /** For "Download all" on a linked folder. */
  workspaceId: string | null
  /** VX-RESOURCE-CONFLICT-001 — re-reads the list when this task turns out to have changed elsewhere. */
  onReload?: () => void
  /** Optional: let the row open the form from elsewhere (the task's context menu). */
  editing?: boolean
  onEditingChange?: (open: boolean) => void
}) {
  const [ownEditing, setOwnEditing] = useState(false)
  const open = editing ?? ownEditing
  const setOpen = onEditingChange ?? setOwnEditing

  // null = untouched, so the form always starts from what's stored — the whole address, not the host on screen —
  // however it was opened (the cell's own menu, or the task's context menu).
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<CellSaveFailure | null>(null)
  const [saving, setSaving] = useState(false)
  const [folderCount, setFolderCount] = useState<number | null>(null)
  const [downloading, setDownloading] = useState(false)
  const text = draft ?? value ?? ""

  function close() {
    setDraft(null)
    setError(null)
    setOpen(false)
  }

  async function apply(next: string) {
    // Checked here as well as by the cell's own menu: a link that isn't followable is a link nobody can open, and
    // finding that out after the save has replaced what was there is finding out too late. The draft is untouched.
    if (next && !isFollowable(next)) {
      setError({ message: "Enter a valid https:// link. Your draft is kept." })
      return
    }
    setSaving(true)
    const failure = await onSave(next)
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    close()
    if (next) {
      toast.add({ type: "success", title: "Resource linked", description: "Saved to this task only." })
    }
  }

  /** Clearing unlinks the task and touches nothing in storage — and it's one click, so it offers the way back. */
  async function clear() {
    const previous = value
    const failure = await onSave("")
    if (failure) {
      toast.add({ type: "error", title: "Couldn't clear the link", description: failure.message })
      return
    }
    toast.add({
      type: "success",
      title: "Link cleared",
      description: "The files themselves are untouched.",
      actionProps: {
        children: "Undo",
        onClick: async () => {
          const undoFailure = previous ? await onSave(previous) : null
          if (undoFailure) {
            toast.add({ type: "error", title: "Couldn't put the link back", description: undoFailure.message })
          }
        },
      },
    })
  }

  /** How much is in a linked folder, asked when its menu opens. */
  async function countFolder() {
    const link = value ? readRawLink(value) : null
    if (!link || link.assetId || folderCount !== null) return
    try {
      const { data } = await getReviewFolderChildren(link.folderId)
      setFolderCount(data.summary.folderCount + data.summary.assetCount)
    } catch {
      // The name alone is still a useful menu header.
    }
  }

  /** The same download the Storage page does — the files, not a link to them. */
  async function downloadAll(folderId: string) {
    if (!workspaceId) return
    setDownloading(true)
    try {
      const result = await downloadReviewFolder(workspaceId, folderId)
      if (result.cancelled) return
      if (result.total === 0) {
        toast.add({ type: "info", title: "Nothing finished to download in that folder" })
      } else if (result.failed > 0) {
        toast.add({
          type: "error",
          title: `Saved ${result.saved} of ${result.total} files`,
          description: "Some files couldn't be saved. Try the download again.",
        })
      } else {
        toast.add({ type: "success", title: `Saved ${result.total} ${result.total === 1 ? "file" : "files"}` })
      }
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't download the folder",
        description: err instanceof Error ? err.message : undefined,
      })
    } finally {
      setDownloading(false)
    }
  }

  /** Open only follows an address the browser should follow — a legacy cell can hold free text. */
  function openLink() {
    try {
      const url = new URL(value ?? "")
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("unsupported")
      window.open(url.toString(), "_blank", "noopener,noreferrer")
    } catch {
      toast.add({
        type: "error",
        title: "That isn't a web address",
        description: "Edit the cell to a full http(s) link before opening it.",
      })
    }
  }

  const form = (
    <PopoverContent align="start" className="w-72 p-3">
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Footage URL</span>
        <input
          autoFocus
          value={text}
          disabled={saving}
          onChange={(e) => {
            setDraft(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim()) void apply(text.trim())
            if (e.key === "Escape") close()
          }}
          placeholder="https://..."
          aria-label={`${label} address`}
          aria-invalid={error ? true : undefined}
          className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
        />
        {error && (
          <p className="text-xs text-destructive">
            {error.conflict ? "This task changed. Reload to review the latest value." : error.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {/* Cancel closes the editor and keeps what was saved: a changed draft only reaches the task on Apply. */}
          <Button type="button" variant="outline" size="sm" disabled={saving} onClick={close}>
            Cancel
          </Button>
          {error?.conflict ? (
            // Nothing was written, and overwriting blind is the one thing not to offer: re-read first, then decide.
            <Button
              type="button"
              size="sm"
              onClick={() => {
                close()
                onReload?.()
              }}
            >
              Reload
            </Button>
          ) : (
            <Button type="button" size="sm" disabled={saving || !text.trim()} onClick={() => void apply(text.trim())}>
              {saving ? "Saving…" : "Apply"}
            </Button>
          )}
        </div>
      </div>
    </PopoverContent>
  )

  if (!canManage) {
    return value ? (
      <a href={value} target="_blank" rel="noopener noreferrer" title={value} className="truncate text-xs hover:underline">
        {readRawLink(value)?.label ?? hostOf(value)}
      </a>
    ) : (
      <span className="text-xs text-muted-foreground">—</span>
    )
  }

  if (value === null) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <FolderOpen className="size-3.5" />
            Add source
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => onPickRawFiles()}>
              <FolderOpen aria-hidden="true" />
              Choose raw files
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setOpen(true)}>
              <Link2 aria-hidden="true" />
              Paste a link
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* The form opens where the cell is, whichever route asked for it. */}
        <PopoverTrigger className="sr-only" aria-hidden="true" tabIndex={-1} />
        {form}
      </Popover>
    )
  }

  const linked = readRawLink(value)
  const own = linked?.label ?? null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <DropdownMenu onOpenChange={(menuOpen) => menuOpen && void countFolder()}>
        <DropdownMenuTrigger
          title={value}
          aria-label={`${label}: ${value}`}
          className="flex min-w-0 items-center gap-1.5 text-xs hover:underline"
        >
          {own ? (
            <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <Link2 className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{own ?? hostOf(value)}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {/* A linked folder says how much is in it — asked when the menu opens, never stored, so it can't go stale. */}
          {linked && !linked.assetId && (
            <DropdownMenuItem disabled className="text-xs text-muted-foreground">
              {linked.label}
              {folderCount !== null ? ` · ${folderCount} ${folderCount === 1 ? "item" : "items"}` : ""}
            </DropdownMenuItem>
          )}
          {/* VX-TASK-FOOTAGE-FOLDER-EDIT-001 — Edit hands the picker what this cell holds, so it reopens with
              that folder (or that file) ticked where it lives rather than making you find it again. */}
          <DropdownMenuItem onClick={() => (linked ? onPickRawFiles(linked) : setOpen(true))}>
            <Pencil aria-hidden="true" />
            Edit
          </DropdownMenuItem>
          {linked && !linked.assetId ? (
            <DropdownMenuItem disabled={downloading || !workspaceId} onClick={() => void downloadAll(linked.folderId)}>
              <Download aria-hidden="true" />
              {downloading ? "Preparing…" : "Download all"}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={openLink}>
              <ExternalLink aria-hidden="true" />
              Open link
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="text-destructive" onClick={() => void clear()}>
            <Trash2 aria-hidden="true" />
            Clear link
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PopoverTrigger className="sr-only" aria-hidden="true" tabIndex={-1} />
      {form}
    </Popover>
  )
}
