"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { ExternalLink, History, Info, Moon, MoreVertical, Pencil, Sun, Trash2, X } from "lucide-react"

import { ApiError, updateTask, updateTaskStatus } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useTheme } from "@/lib/hooks/use-theme"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "@/components/ui/toast"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"

/**
 * The full-screen task view's top bar, Timeliner-style: close, a thumbnail, the task's name (renamed in place), its
 * version, a ⋮ menu, the project it belongs to and the upload action on the left; its stage, download, sharing and the
 * light/dark switch on the right. The review screen passes the pieces it already owns in as slots.
 */
export default function TaskViewHeader({
  task,
  projectName,
  canRename,
  onClose,
  onRenamed,
  onOpenDetails,
  onVersionHistory,
  thumbnail,
  version,
  leftActions,
  status,
  rightActions,
}: {
  task: TaskResponse | null
  projectName: string | null
  canRename: boolean
  onClose: () => void
  onRenamed: (task: TaskResponse) => void
  /** Velox's own details — assignee, deadline, finance, resources — in their panel. */
  onOpenDetails?: () => void
  /** Opens the cut's workflow history (the review panel's History tab). */
  onVersionHistory?: () => void
  thumbnail?: React.ReactNode
  version?: React.ReactNode
  leftActions?: React.ReactNode
  status?: React.ReactNode
  rightActions?: React.ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const discarding = useRef(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function deleteTask() {
    if (!task) return
    setDeleting(true)
    try {
      await updateTaskStatus(task.id, { status: "Đã huỷ", version: task.version })
      toast.add({ type: "success", title: "Task moved to Trash", description: task.title })
      setConfirmDelete(false)
      onClose()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the task",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setDeleting(false)
    }
  }

  function startRename() {
    if (!task || !canRename) return
    discarding.current = false
    setDraft(task.title)
    setEditing(true)
  }

  async function commit() {
    if (!task || saving) return
    const title = draft.trim()
    if (!title || title === task.title) {
      setEditing(false)
      return
    }
    setSaving(true)
    try {
      const { data } = await updateTask(task.id, { title, version: task.version })
      onRenamed(data)
      setEditing(false)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't rename the task",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
        <X className="size-4" />
      </Button>

      <div className="flex min-w-0 items-center gap-2">
        {thumbnail}
        {editing ? (
          <input
            autoFocus
            value={draft}
            maxLength={500}
            readOnly={saving}
            aria-label="Task name"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (discarding.current) discarding.current = false
              else void commit()
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void commit()
              if (e.key === "Escape") {
                e.stopPropagation()
                discarding.current = true
                setEditing(false)
              }
            }}
            className="h-8 w-72 min-w-0 rounded-md border border-ring bg-background px-2 text-base font-semibold outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={startRename}
            disabled={!canRename}
            title={canRename ? "Rename" : undefined}
            className={cn(
              "min-w-0 truncate rounded-md px-1 text-left font-heading text-base font-semibold",
              canRename && "hover:bg-muted"
            )}
          >
            {task?.title ?? "Loading…"}
          </button>
        )}
        {version}
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label="Task actions" disabled={!task} />}
        >
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          {canRename && (
            <DropdownMenuItem onClick={startRename}>
              <Pencil />
              Rename
            </DropdownMenuItem>
          )}
          {onOpenDetails && (
            <DropdownMenuItem onClick={onOpenDetails}>
              <Info />
              Task details
            </DropdownMenuItem>
          )}
          {onVersionHistory && (
            <DropdownMenuItem onClick={onVersionHistory}>
              <History />
              Version history
            </DropdownMenuItem>
          )}
          {task && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href={`/dashboard/tasks/${task.id}/review`} />}>
                <ExternalLink />
                Open as a page
              </DropdownMenuItem>
            </>
          )}
          {task && canRename && task.status !== "Đã huỷ" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 />
                Delete task
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Velox's delete is a cancel: the task goes to Trash, where it can be restored. */}
      <Dialog open={confirmDelete} onOpenChange={(open) => !deleting && setConfirmDelete(open)}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Delete “{task?.title}”?</DialogTitle>
          <DialogDescription>It moves to Trash with the other cancelled tasks — restore it from there.</DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" disabled={deleting} onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void deleteTask()}>
              {deleting ? "Deleting..." : "Delete task"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {task?.clientId != null && projectName && (
        <Link
          href={`/dashboard/projects/${task.clientId}`}
          className="flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LetterAvatar label={projectName} className="size-4 text-[9px]" />
          <span className="truncate">{projectName}</span>
        </Link>
      )}

      {leftActions}

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {status}
        {rightActions}
        <span aria-hidden className="mx-1 h-5 w-px bg-border" />
        <ThemeToggle />
      </div>
    </header>
  )
}

/** Light and dark side by side, the one in use highlighted — the pair Timeliner keeps at the end of the bar. */
function ThemeToggle() {
  const { setTheme } = useTheme()
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-border p-0.5">
      <button
        type="button"
        aria-label="Switch to light mode"
        onClick={() => setTheme("light")}
        className="inline-flex size-6 items-center justify-center rounded-md bg-muted text-foreground transition-colors dark:bg-transparent dark:text-muted-foreground dark:hover:text-foreground"
      >
        <Sun className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label="Switch to dark mode"
        onClick={() => setTheme("dark")}
        className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground dark:bg-muted dark:text-foreground"
      >
        <Moon className="size-3.5" />
      </button>
    </div>
  )
}
