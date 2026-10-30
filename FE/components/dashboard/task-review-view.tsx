"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"

import { getMyAccess, getTask } from "@/lib/api"
import type { MyAccessResponse, TaskResponse } from "@/lib/api"
import { ACCESS_DENIED_EVENT, TASK_START_REQUIRED_EVENT } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { ActiveFolderProvider, useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { ClientTreeProvider } from "@/lib/hooks/use-client-tree"
import { canManageWorkspace } from "@/lib/access"
import { Button } from "@/components/ui/button"
import VideoReviewView from "@/components/dashboard/video-review-view"
import DocumentReviewView from "@/components/dashboard/review/document-review-view"
import LockedTaskView from "@/components/dashboard/task-view/locked-task-view"

/**
 * The review screen for any task: a Document task (VX-E04) is reviewed as text, everything else as a cut. The video view
 * uses the source folder's access and roster, including when opened from Global. As a page it stands alone;
 * as the full-screen task view (`variant="overlay"`) it brings its own top bar with a close button.
 *
 * Start gate: a task the server sent locked (`contentLocked`) opens as {@link LockedTaskView} — the Start panel — and the
 * review screens aren't mounted. The lock wins whenever it shows up: on this view's own reads, on a review screen's
 * re-read (`onContentLocked`), and on any content request refused with 1550 (TASK_START_REQUIRED_EVENT), which re-reads
 * the task here. Nothing from before is shown meanwhile.
 */
export default function TaskReviewView({
  taskId,
  assetId = null,
  variant = "page",
  onClose,
  onOpenChat,
}: {
  taskId: string
  /** VX-OUTPUTS-001 — the output picked from the task's list; null opens the task's most recent upload. */
  assetId?: string | null
  variant?: "page" | "overlay"
  onClose?: () => void
  /** Opens the task's chat panel (the header menu's "Chat"). */
  onOpenChat?: () => void
}) {
  const { workspaces, loading } = useActiveWorkspace()
  const [result, setResult] = useState<{ taskId: string; task: TaskResponse; access: MyAccessResponse } | null>(null)
  const [error, setError] = useState<{ taskId: string; message: string } | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)

  useEffect(() => {
    let cancelled = false
    let sequence = 0
    async function load() {
      const request = ++sequence
      try {
        const { data: task } = await getTask(taskId)
        const { data: access } = await getMyAccess(task.workspaceId)
        if (!cancelled && request === sequence) { setResult({ taskId, task, access }); setError(null) }
      } catch (err) {
        if (!cancelled && request === sequence) { setResult(null); setError({ taskId, message: apiErrorMessage(err, "This task is unavailable or you no longer have access.") }) }
      }
    }
    const refresh = () => { if (!document.hidden) void load() }
    // Any refused request can indicate revoked access. Clear the open record before re-reading.
    const denied = () => {
      sequence++
      setResult(null)
      setError({ taskId, message: "Your access changed. Reopen this task to check your access." })
    }
    // A content request on this task was refused until Start: read the task again, which comes back locked.
    const startRequired = (event: Event) => {
      const named = (event as CustomEvent<{ taskId: string | null }>).detail?.taskId ?? null
      if (named === null || named === taskId) void load()
    }
    void load()
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener("focus", refresh)
    window.addEventListener(ACCESS_DENIED_EVENT, denied)
    window.addEventListener(TASK_START_REQUIRED_EVENT, startRequired)
    return () => {
      cancelled = true
      sequence++
      window.clearInterval(timer)
      window.removeEventListener("focus", refresh)
      window.removeEventListener(ACCESS_DENIED_EVENT, denied)
      window.removeEventListener(TASK_START_REQUIRED_EVENT, startRequired)
    }
  }, [taskId, refreshToken])

  if (error?.taskId === taskId) return <div className="p-4"><p role="alert" className="mb-3 text-sm text-destructive">{error.message}</p>{onClose && <Button variant="outline" onClick={onClose}>Close</Button>}</div>
  if (loading || result?.taskId !== taskId) {
    return (
      <p className="flex items-center gap-1.5 p-4 text-sm text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Loading…
      </p>
    )
  }
  const folder = workspaces.find(item => item.id === result.task.workspaceId)
  if (!folder) return <div className="p-4"><p role="alert" className="mb-3 text-sm">This task&apos;s folder is unavailable. Refresh the page to check your access.</p>{onClose && <Button variant="outline" onClick={onClose}>Close</Button>}</div>
  const reread = () => setRefreshToken(value => value + 1)
  // A review screen re-read the task and it came back locked: the Start panel replaces it at once.
  const lockedNow = (locked: TaskResponse) => setResult(current => current?.taskId === taskId ? { ...current, task: locked } : current)
  return <ActiveFolderProvider folder={{ ...folder, myRole: result.access.role }} access={result.access} refreshAccess={reread}>
    <ClientTreeProvider workspaceId={folder.id} enabled canManage={canManageWorkspace(result.access.role)} accessKey={JSON.stringify(result.access)}>
    {result.task.contentLocked ? (
      <LockedTaskView
        task={result.task}
        variant={variant}
        onClose={onClose}
        // Start answers with the whole task: open it straight away, then read it (and access) again.
        onStarted={started => {
          if (!started.contentLocked) setResult(current => current?.taskId === taskId ? { ...current, task: started } : current)
          reread()
        }}
        onRefresh={reread}
      />
    ) : result.task.kind === "DOCUMENT" ? (
      <DocumentReviewView
        key={`${taskId}:${JSON.stringify(result.access)}`}
        taskId={taskId}
        initialTask={result.task}
        variant={variant}
        onClose={onClose}
        onOpenChat={onOpenChat}
        onContentLocked={lockedNow}
      />
    ) : (
    <VideoReviewView
      key={`${taskId}:${JSON.stringify(result.access)}`}
      taskId={taskId}
      assetId={assetId}
      variant={variant}
      onClose={onClose}
      onOpenChat={onOpenChat}
      onContentLocked={lockedNow}
    />
  )}</ClientTreeProvider></ActiveFolderProvider>
}
