"use client"

import { Suspense, useCallback, useEffect } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { notifyTasksChanged } from "@/lib/task-events"
import { TASK_ASSET_PARAM } from "@/lib/review-origin"
import TaskReviewView from "@/components/dashboard/task-review-view"
import { useTaskChat } from "@/components/dashboard/chat/chat-dock"

/** The search parameter that holds the open task — any dashboard page can carry it. */
export const TASK_PARAM = "task"
export { TASK_ASSET_PARAM }

/** The address of the current page with the task view open on `taskId` (and that output, when given). */
export function openTaskHref(currentHref: string, taskId: string, assetId?: string | null): string {
  const url = new URL(currentHref)
  url.searchParams.set(TASK_PARAM, taskId)
  if (assetId) url.searchParams.set(TASK_ASSET_PARAM, assetId)
  else url.searchParams.delete(TASK_ASSET_PARAM)
  return `${url.pathname}${url.search}`
}

/** The address with the task view closed: the page underneath exactly as it was (its own parameters kept). */
export function closeTaskHref(pathname: string, search: string): string {
  const params = new URLSearchParams(search)
  params.delete(TASK_PARAM)
  params.delete(TASK_ASSET_PARAM)
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname
}

/**
 * Opens a task in the full-screen task view on top of the current page: the page stays where it is underneath, and
 * the URL (`?task=<id>`) can be shared or reloaded. `assetId` opens one named output of the task (V11: the file that
 * was clicked in Storage), not its most recent upload.
 */
export function useOpenTask() {
  const router = useRouter()
  // Reads the query at click time rather than through useSearchParams, so a page using this needs no Suspense
  // boundary of its own.
  return useCallback(
    (taskId: string, options?: { assetId?: string | null }) => {
      router.push(openTaskHref(window.location.href, taskId, options?.assetId), { scroll: false })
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
  const assetId = searchParams.get(TASK_ASSET_PARAM)
  // The menu's "Chat" docks the task's chat in the corner, over the task view.
  const openChat = useTaskChat()

  const close = useCallback(() => {
    router.push(closeTaskHref(pathname, searchParams.toString()), { scroll: false })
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
          key={`${taskId}:${assetId ?? ""}`}
          taskId={taskId}
          assetId={assetId}
          variant="overlay"
          onClose={close}
          onOpenChat={() => openChat(taskId)}
        />
      </div>
    </>
  )
}
