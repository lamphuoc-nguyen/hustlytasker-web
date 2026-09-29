"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { ExternalLink, Info, MoreVertical, Pencil, Trash2, X } from "lucide-react"

import { ApiError, updateTask, updateTaskStatus } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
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
 * The full-screen task view's top bar, Timeliner-style: close, the task's name (renamed in place), its version,
 * a ⋯ menu, the project it belongs to and the upload action on the left; its status and sharing on the right.
 * The review screen passes the pieces it already owns (version picker, status, buttons) in as slots.
 */
export default function TaskViewHeader({
  task,
  projectName,
  canRename,
  onClose,
  onRenamed,
  onOpenDetails,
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

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {status}
        {rightActions}
      </div>
    </header>
  )
}
