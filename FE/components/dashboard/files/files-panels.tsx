"use client"

import { useMemo, useRef, useState } from "react"

/** The Files page's dialogs (rename/create/group, move) and the two sections that replace
 *  the grid entirely: Recently Deleted and Share links. */
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  File as FileIcon,
  Folder,
  FolderOpen,
  Link2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import type { ReviewShareLinkResponse, ReviewTrashItemResponse } from "@/lib/api"
import { CenteredSpinner } from "@/components/dashboard/files/files-grid"
import {
  ROOT_ALIAS,
  collectSubtree,
  describeError,
  type MovableItem,
} from "@/components/dashboard/files/files-shared"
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
import { Spinner } from "@/components/ui/spinner"

/** How a restore works — behind the (?) after the Recently Deleted title (files-view), not above the list. */
export const RECENTLY_DELETED_HELP =
  "Restoring an item also brings back everything deleted along with it, under its own id — so links and tasks that pointed at it still do."

/** Why copying is cheap — behind the (?) in the Copy dialog's title. */
const COPY_HELP = "It uses the same media, so nothing is uploaded again."

export function FolderNameDialog({
  title,
  description,
  initialName,
  submitLabel,
  onClose,
  onSubmit,
}: {
  title: string
  description?: string
  initialName: string
  submitLabel: string
  onClose: () => void
  onSubmit: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    const trimmed = name.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await onSubmit(trimmed)
      onClose()
    } catch (err) {
      setError(describeError(err))
      setSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
          className="flex flex-col gap-2"
        >
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Folder name"
            maxLength={255}
            aria-invalid={error ? true : undefined}
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || submitting} className="gap-1.5">
              {submitting && <Spinner className="size-3.5" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function MoveDialog({
  mode = "move",
  item,
  rootFolderId,
  folderOrder,
  childIds,
  onClose,
  onMove,
}: {
  /** "copy" allows the current folder too (the copy gets " (n)"). */
  mode?: "move" | "copy"
  item: MovableItem
  rootFolderId: string | null
  folderOrder: { id: string; name: string; depth: number }[]
  childIds: Map<string, string[]>
  onClose: () => void
  onMove: (targetFolderId: string | null) => Promise<void>
}) {
  const [selected, setSelected] = useState<string | null | undefined>(undefined)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The dialog opens on the first folder it can take, as it did before Copy's title got a (?).
  const optionsRef = useRef<HTMLDivElement>(null)

  // A folder can't go into itself or anything below it.
  const excluded = useMemo(
    () => (item.type === "FOLDER" ? collectSubtree([item.id], childIds) : new Set<string>()),
    [item, childIds]
  )

  const copying = mode === "copy"
  const inRoot = item.containerId === null || item.containerId === rootFolderId
  const options: { id: string | null; name: string; depth: number; disabled: boolean }[] = [
    { id: null, name: "Assets", depth: 0, disabled: !copying && inRoot },
    ...folderOrder.map((f) => ({
      id: f.id,
      name: f.name,
      depth: f.depth + 1,
      disabled: (!copying && f.id === item.containerId) || excluded.has(f.id),
    })),
  ]

  async function submit() {
    if (selected === undefined || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await onMove(selected)
      onClose()
    } catch (err) {
      setError(describeError(err))
      setSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-md"
        initialFocus={() => optionsRef.current?.querySelector<HTMLElement>("button:not(:disabled)") ?? true}
      >
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>
              {copying ? "Copy" : "Move"} “{item.name}”
            </DialogTitle>
            {copying && <HelpTip topic="copying" content={COPY_HELP} />}
          </div>
          <DialogDescription>
            {copying ? (
              <>
                Choose where the copy goes.{" "}<span className="sr-only">{COPY_HELP}</span>
              </>
            ) : (
              "Choose a destination folder."
            )}
          </DialogDescription>
        </DialogHeader>
        <div ref={optionsRef} className="flex max-h-72 flex-col overflow-y-auto rounded-lg border border-border p-1">
          {options.map((option) => (
            <button
              key={option.id ?? ROOT_ALIAS}
              type="button"
              disabled={option.disabled}
              onClick={() => setSelected(option.id)}
              style={{ paddingInlineStart: `${0.5 + option.depth * 1}rem` }}
              className={cn(
                "flex items-center gap-2 rounded-md py-1.5 pe-2 text-left text-sm text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40",
                selected === option.id && "bg-primary/10 text-primary-ink hover:bg-primary/10"
              )}
            >
              {option.id === null ? (
                <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
              ) : (
                <Folder className="size-4 shrink-0 text-muted-foreground" />
              )}
              <span className="truncate">{option.name}</span>
            </button>
          ))}
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={selected === undefined || submitting} className="gap-1.5">
            {submitting && <Spinner className="size-3.5" />}
            {copying ? "Copy here" : "Move here"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RecentlyDeletedList({
  items,
  error,
  hasMore,
  loadingMore,
  restoringId,
  onRestore,
  onLoadMore,
  onRetry,
}: {
  items: ReviewTrashItemResponse[] | null
  error: string | null
  hasMore: boolean
  loadingMore: boolean
  restoringId: string | null
  onRestore: (item: ReviewTrashItemResponse) => void
  onLoadMore: () => void
  onRetry: () => void
}) {
  if (error && !items) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <AlertCircle className="size-6 text-destructive" strokeWidth={1.75} />
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    )
  }

  if (!items) return <CenteredSpinner />

  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
        <Trash2 className="size-6 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">Nothing in the trash.</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-col divide-y divide-border overflow-y-auto">
        {items.map((item) => {
          const Icon = item.type === "FOLDER" ? Folder : FileIcon
          return (
            <div key={`${item.type}-${item.id}`} className="flex items-center gap-3 px-4 py-3">
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                  <Clock className="size-3 shrink-0" />
                  Deleted {formatDateLabel(item.deletedAt)}
                  {item.path && <span className="truncate">&nbsp;&bull; {item.path}</span>}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={restoringId !== null}
                onClick={() => onRestore(item)}
              >
                {restoringId === item.id ? <Spinner className="size-3.5" /> : <RotateCcw className="size-3.5" />}
                Restore
              </Button>
            </div>
          )
        })}
      </div>
      {hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={onLoadMore} disabled={loadingMore} className="gap-1.5">
            {loadingMore && <Spinner className="size-3.5" />}
            Load more
          </Button>
        </div>
      )}
    </div>
  )
}

export function ShareLinksList({
  links,
  error,
  hasMore,
  loadingMore,
  copiedLinkId,
  confirmRevokeId,
  revokingId,
  onCopy,
  onAskRevoke,
  onRevoke,
  onLoadMore,
  onRetry,
}: {
  links: ReviewShareLinkResponse[] | null
  error: string | null
  hasMore: boolean
  loadingMore: boolean
  copiedLinkId: string | null
  confirmRevokeId: string | null
  revokingId: string | null
  onCopy: (link: ReviewShareLinkResponse) => void
  onAskRevoke: (linkId: string | null) => void
  onRevoke: (linkId: string) => void
  onLoadMore: () => void
  onRetry: () => void
}) {
  if (!links && error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    )
  }

  if (!links) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 px-6 py-12 text-sm text-muted-foreground">
        <Spinner className="size-4" />
        Loading share links...
      </div>
    )
  }

  if (links.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
        <Link2 className="size-6 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">
          No share links yet. Create one from a file&apos;s menu in Assets.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col divide-y divide-border overflow-y-auto">
      {links.map((link) => {
        const confirming = confirmRevokeId === link.id
        const revoking = revokingId === link.id
        return (
          <div key={link.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{link.name || "Untitled link"}</p>
              <p className="truncate font-mono text-xs text-muted-foreground">{link.url}</p>
              <p className="truncate text-[11px] text-muted-foreground">
                Created {formatDateLabel(link.createdAt)} · {link.viewCount}{" "}
                {link.viewCount === 1 ? "view" : "views"}
                {link.hasPassword ? " · Password protected" : ""}
                {link.expiresAt ? ` · Expires ${formatDateLabel(link.expiresAt)}` : ""}
              </p>
            </div>
            {confirming ? (
              <>
                <Button variant="ghost" size="sm" disabled={revoking} onClick={() => onAskRevoke(null)}>
                  Cancel
                </Button>
                <Button variant="destructive" size="sm" disabled={revoking} onClick={() => onRevoke(link.id)}>
                  {revoking && <Spinner className="size-3.5" />}
                  Revoke
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onCopy(link)}>
                  {copiedLinkId === link.id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedLinkId === link.id ? "Copied" : "Copy"}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="Revoke share link"
                  onClick={() => onAskRevoke(link.id)}
                >
                  <X className="size-4" />
                </Button>
              </>
            )}
          </div>
        )
      })}
      {hasMore && (
        <div className="flex justify-center px-4 py-3">
          <Button variant="outline" size="sm" disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore && <Spinner className="size-3.5" />}
            Load more
          </Button>
        </div>
      )}
    </div>
  )
}
