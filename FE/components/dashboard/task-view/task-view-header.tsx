"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ExternalLink,
  History,
  Info,
  MessageSquare,
  Moon,
  MoreVertical,
  Pencil,
  RotateCcw,
  ScrollText,
  Sun,
  Trash2,
  X,
} from "lucide-react"

import { restoreCancelledTask, updateTask, updateTaskStatus } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { canManageWorkspace } from "@/lib/access"
import { cn } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useTheme } from "@/lib/hooks/use-theme"
import { reviewPageHref } from "@/lib/review-origin"
import { withFolderScope } from "@/lib/folder-navigation"
import { notifyTasksChanged } from "@/lib/task-events"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { toast } from "@/components/ui/toast"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import TaskOverdueBadge from "@/components/dashboard/task-overdue-badge"
import TaskGuidedActions from "@/components/dashboard/task-view/task-guided-actions"
import TaskStatusHistory from "@/components/dashboard/task-view/task-status-history"
import NewDeadlineDialog, { type DeadlineTask } from "@/components/dashboard/task-view/new-deadline-dialog"
import { statusLabel } from "@/components/dashboard/task-view/status-history-format"
import { needsNewDeadline, showsPendingPayNote } from "@/components/dashboard/task-view/task-flow-rules"

/** Both spellings the API can return for a cancelled task (the old one survives on legacy rows). */
const CANCELLED = new Set(["Đã huỷ", "Đã hủy"])

/**
 * The full-screen task view's top bar, Timeliner-style: close, a thumbnail, the task's name (renamed in place), its
 * version, a ⋮ menu, the project it belongs to and the upload action on the left; its stage, download, sharing and the
 * light/dark switch on the right. The review screen passes the pieces it already owns in as slots.
 *
 * Status automation v2 adds, on its own: the overdue flag (the server's `overdue`), the guided Start / Submit for review
 * buttons (spec §10), the ⋮ menu's "Status history" (§14, staff only) and, on an Overdue task, the note that it isn't
 * counted in pending pay (§4/Q4) for its editor and the admins.
 */
export default function TaskViewHeader({
  task,
  projectName,
  canRename,
  onClose,
  onRenamed,
  onTaskChanged,
  onOpenChat,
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
  /** The task after a guided Start / Submit for review. Defaults to `onRenamed`, which already takes the new task. */
  onTaskChanged?: (task: TaskResponse) => void
  /** The task's chat, slid in from the right. */
  onOpenChat?: () => void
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
  const [historyOpen, setHistoryOpen] = useState(false)
  const { user: currentUser } = useCurrentUser()
  const { workspaceRole } = useActiveWorkspace()
  const router = useRouter()
  const viewer = { userId: currentUser?.id ?? null, isAdmin: canManageWorkspace(workspaceRole) }
  const pendingPayNote = showsPendingPayNote(task, viewer)
  const taskChanged = onTaskChanged ?? onRenamed
  const isCancelled = !!task && CANCELLED.has(task.status)
  const [restoring, setRestoring] = useState(false)
  // AC26 — restored with its deadline already gone: offer a new one before the hourly check marks it Overdue.
  const [deadlinePrompt, setDeadlinePrompt] = useState<DeadlineTask | null>(null)

  async function restoreTask() {
    if (!task) return
    setRestoring(true)
    try {
      const { data } = await restoreCancelledTask(task.id, task.version)
      taskChanged(data)
      toast.add({ type: "success", title: "Task restored", description: `It's back as ${statusLabel(data.status)}.` })
      if (needsNewDeadline(data.deadlinePassed, data.status)) {
        setDeadlinePrompt({ id: data.id, title: data.title, deadline: data.deadline, version: data.version })
      }
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't restore the task", description: apiErrorMessage(err, "Please try again.") })
    } finally {
      setRestoring(false)
    }
  }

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
        description: apiErrorMessage(err, "Please try again."),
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
      // The overlay can close while this write is in flight. Refresh after persistence as well as on close, so the
      // board cannot keep a response fetched before the rename committed.
      notifyTasksChanged()
      onRenamed(data)
      setEditing(false)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't rename the task",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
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
          {task && <TaskOverdueBadge overdue={task.overdue} status={task.status} focusable />}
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
            {onOpenChat && (
              <DropdownMenuItem onClick={onOpenChat}>
                <MessageSquare />
                Chat
              </DropdownMenuItem>
            )}
            {onVersionHistory && (
              <DropdownMenuItem onClick={onVersionHistory}>
                <History />
                Version history
              </DropdownMenuItem>
            )}
            {task && (
              <DropdownMenuItem onClick={() => setHistoryOpen(true)}>
                <ScrollText />
                Status history
              </DropdownMenuItem>
            )}
            {task && (
              <>
                <DropdownMenuSeparator />
                {/* Video review R1 (V11): from Storage, the page keeps that origin (breadcrumb, sidebar) — read at click time. */}
                <DropdownMenuItem onClick={() => router.push(reviewPageHref(task.id, window.location.href))}>
                  <ExternalLink />
                  Open as a page
                </DropdownMenuItem>
              </>
            )}
            {task && canRename && isCancelled && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={restoring} onClick={() => void restoreTask()}>
                  <RotateCcw />
                  {restoring ? "Restoring..." : "Restore task"}
                </DropdownMenuItem>
              </>
            )}
            {task && canRename && !isCancelled && (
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
            href={withFolderScope(`/dashboard/projects/${task.clientId}`, task.workspaceId)}
            className="flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <LetterAvatar label={projectName} className="size-4 text-[9px]" />
            <span className="truncate">{projectName}</span>
          </Link>
        )}

        {leftActions}

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <TaskGuidedActions task={task} viewer={viewer} onChanged={taskChanged} />
          {status}
          {rightActions}
          <span aria-hidden className="mx-1 h-5 w-px bg-border" />
          <ThemeToggle />
        </div>
      </header>

      {pendingPayNote && (
        <p
          role="note"
          className="flex shrink-0 items-start gap-2 border-b border-border bg-destructive/5 px-4 py-2 text-xs text-foreground"
        >
          <Info className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
          Overdue tasks aren&apos;t counted in pending pay until a manager moves them back into the flow.
        </p>
      )}

      <NewDeadlineDialog
        key={deadlinePrompt ? `${deadlinePrompt.id}#${deadlinePrompt.version}` : "closed"}
        task={deadlinePrompt}
        onClose={(saved) => {
          setDeadlinePrompt(null)
          if (saved) taskChanged(saved)
        }}
      />

      {/* Spec §14 — staff only: this view is never shown to a client. */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent showCloseButton={false} className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md">
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <SheetTitle className="font-heading text-lg font-semibold">Status history</SheetTitle>
                <HelpTip
                  topic="Status history"
                  content="Every status change and every automation that was skipped, newest first. Times are Vietnam time. Only your team sees this."
                />
              </div>
              <SheetDescription className="truncate text-xs text-muted-foreground">{task?.title}</SheetDescription>
            </div>
            <SheetClose
              aria-label="Close"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </SheetClose>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
            {historyOpen && task && <TaskStatusHistory taskId={task.id} refreshKey={task.version} />}
          </div>
        </SheetContent>
      </Sheet>
    </>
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
