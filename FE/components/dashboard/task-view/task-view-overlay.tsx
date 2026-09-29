"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { notifyTasksChanged } from "@/lib/task-events"
import TaskReviewView from "@/components/dashboard/task-review-view"
import TaskDetailModal from "@/components/dashboard/task-detail-modal-lazy"

/** The search parameter that holds the open task — any dashboard page can carry it. */
export const TASK_PARAM = "task"

/**
 * Opens a task in the full-screen task view on top of the current page: the page stays where it is underneath, and
 * the URL (`?task=<id>`) can be shared or reloaded.
 */
export function useOpenTask() {
  const router = useRouter()
  // Reads the query at click time rather than through useSearchParams, so a page using this needs no Suspense
  // boundary of its own.
  return useCallback(
    (taskId: string) => {
      const url = new URL(window.location.href)
      url.searchParams.set(TASK_PARAM, taskId)
      router.push(`${url.pathname}${url.search}`, { scroll: false })
    },
    [router]
  )
}

/** Mounted once by the dashboard shell; shows the task view while the URL names a task. */
export default function TaskViewOverlay() {
  return (
    <Suspense fallback={null}>
      <TaskViewOverlayInner />
    </Suspense>
  )
}

function TaskViewOverlayInner() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const taskId = searchParams.get(TASK_PARAM)
  const [detailsFor, setDetailsFor] = useState<string | null>(null)
  const { profile, workspaceId, workspaceRole } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)

  const close = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString())
    params.delete(TASK_PARAM)
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false })
    // The list underneath may be stale now (renamed, a new version, a status moved) — let it re-read.
    notifyTasksChanged()
  }, [router, pathname, searchParams])

  // Esc closes the view — unless it's meant for something inside it (a field being edited, an open menu or dialog).
  useEffect(() => {
    if (!taskId) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return
      if (document.querySelector("[role=dialog]:not([data-task-view]), [role=menu], [role=listbox]")) return
      close()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [taskId, close])

  // The page underneath doesn't scroll while the view covers it.
  useEffect(() => {
    if (!taskId) return
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previous
    }
  }, [taskId])

  if (!taskId) return null
  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Task"
        data-task-view
        className="fixed inset-0 z-40 flex flex-col bg-background"
      >
        <TaskReviewView
          key={taskId}
          taskId={taskId}
          variant="overlay"
          onClose={close}
          onOpenDetails={() => setDetailsFor(taskId)}
        />
      </div>
      <TaskDetailModal
        taskId={detailsFor}
        onOpenChange={(open) => {
          if (!open) setDetailsFor(null)
        }}
        members={members}
        isWorkspaceAdmin={canManageWorkspace(workspaceRole)}
        onUpdated={() => notifyTasksChanged()}
      />
    </>
  )
}
