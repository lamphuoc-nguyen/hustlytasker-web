"use client"

import Link from "next/link"
import { ClipboardList, FolderOpen, Lock, MoreHorizontal, Plus } from "lucide-react"

import type { HqBoard, HqFolder } from "@/lib/api"
import { formatRelativeTime } from "@/lib/notification-meta"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { HelpTip } from "@/components/ui/help-tip"
import HqPersonAvatar from "@/components/dashboard/hq/hq-person-avatar"

/** A folder filter on the HQ page (VX-D21), with its own menu when the caller may edit it. */
export function FolderChip({
  label,
  count,
  active,
  onClick,
  menu,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
  menu?: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-lg border text-xs font-medium transition-colors",
        active ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"
      )}
    >
      <button type="button" aria-pressed={active} onClick={onClick} className="inline-flex items-center gap-1.5 py-1.5 pr-2 pl-2.5">
        <FolderOpen className="size-3.5" />
        {label}
        <span className="tabular-nums opacity-70">{count}</span>
      </button>
      {menu && (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`${label} options`} className="rounded-r-lg py-1.5 pr-2 pl-0.5 hover:text-foreground">
            <MoreHorizontal className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">{menu}</DropdownMenuContent>
        </DropdownMenu>
      )}
    </span>
  )
}

/**
 * VX-R13 — the same New board action as the header, where the boards are. Two entry points for one action: the header
 * for people who know the page, the grid for people reading it for the first time.
 */
export function NewBoardTile({ onClick, disabled, hint }: { onClick: () => void; disabled?: boolean; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={hint}
      className={cn(
        "flex h-full min-h-40 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground transition-colors",
        disabled ? "cursor-not-allowed opacity-60" : "hover:border-ring hover:text-foreground"
      )}
    >
      <Plus className="size-5" />
      New board
      {hint && <span className="text-xs">{hint}</span>}
    </button>
  )
}

/**
 * A board on the HQ page: opens it; its menu edits, files or deletes it. The face shows the name, its access and how
 * much is on it; the board's description waits behind a (?) after the name. The whole card opens the board: the name's
 * link stretches over it, and the (?) and the menu sit above the stretch.
 */
export function BoardTile({
  board,
  folders,
  onEdit,
  onDelete,
  onMove,
}: {
  board: HqBoard
  folders: HqFolder[]
  onEdit: () => void
  onDelete: () => void
  onMove: (folderId: string | null) => void
}) {
  const author = board.createdBy
  return (
    <div className="relative flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-ring has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50">
      <ClipboardList className="size-6 text-muted-foreground" />
      <div className="flex min-w-0 items-center gap-1.5">
        <h3 className="flex min-w-0 text-base font-semibold text-foreground">
          <Link
            href={`/dashboard/hq/${encodeURIComponent(board.id)}`}
            className="flex min-w-0 items-center gap-1.5 outline-none after:absolute after:inset-0 after:rounded-xl"
          >
            <span className="truncate">{board.name}</span>
            {board.visibility === "MEMBERS" && (
              // Above the stretch so its title still shows on hover; a click on it still opens the board.
              <span
                className="relative z-10 inline-flex shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground"
                title={`Open to ${board.memberCount} ${board.memberCount === 1 ? "person" : "people"}, plus agency Owners and Admins`}
              >
                <Lock className="size-3" />
                Members only
              </span>
            )}
          </Link>
        </h3>
        {board.description && <HelpTip topic={board.name} content={board.description} className="z-10" />}
      </div>
      {/* VX-R13: enough to choose a board without opening it — how much is on it, and when it last moved. */}
      <div className="mt-auto flex items-center gap-2 text-xs text-muted-foreground">
        {author && <HqPersonAvatar person={author} title={`Created by ${author.name}`} />}
        <span>
          {board.itemCount} {board.itemCount === 1 ? "item" : "items"} · Updated{" "}
          {formatRelativeTime(board.updatedAt)}
        </span>
      </div>
      {board.canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${board.name} options`}
            className="absolute top-3 right-3 z-10 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onEdit}>Edit details</DropdownMenuItem>
            {folders.length > 0 && <DropdownMenuSeparator />}
            {folders
              .filter((f) => f.id !== board.folderId)
              .map((f) => (
                <DropdownMenuItem key={f.id} onClick={() => onMove(f.id)}>
                  Move to {f.name}
                </DropdownMenuItem>
              ))}
            {board.folderId && <DropdownMenuItem onClick={() => onMove(null)}>Remove from folder</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive" onClick={onDelete}>
              Delete board
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
