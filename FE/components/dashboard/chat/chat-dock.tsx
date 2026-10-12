"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { Maximize2, Minus, X } from "lucide-react"

import { getTask, type TaskResponse } from "@/lib/api"
import { canManageWorkspace } from "@/lib/access"
import { isKnownTaskStatus, TASK_STATUS_LABELS } from "@/lib/constants/task"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useWorkspaceMembers, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { cn } from "@/lib/utils"
import TaskComments from "@/components/dashboard/task-comments"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { Button } from "@/components/ui/button"

/** Like Facebook on desktop: at most this many chats stay docked side by side; opening another drops the oldest. */
const MAX_WINDOWS = 3

interface ChatWindowState {
  taskId: string
  minimized: boolean
}

interface ChatDockContextValue {
  windows: ChatWindowState[]
  /** Opens a task's chat in the corner — or brings it back up if it is already docked. */
  openChat: (taskId: string) => void
  closeChat: (taskId: string) => void
  toggleMinimized: (taskId: string) => void
}

const ChatDockContext = createContext<ChatDockContextValue | null>(null)

/** Holds the docked chats for the whole dashboard, so any page — or the task view — can open one. */
export function ChatDockProvider({ children }: { children: React.ReactNode }) {
  const [windows, setWindows] = useState<ChatWindowState[]>([])

  const openChat = useCallback((taskId: string) => {
    setWindows((prev) => {
      const rest = prev.filter((w) => w.taskId !== taskId)
      // Newest first: it docks nearest the corner, as on Facebook.
      return [{ taskId, minimized: false }, ...rest].slice(0, MAX_WINDOWS)
    })
  }, [])

  const closeChat = useCallback((taskId: string) => {
    setWindows((prev) => prev.filter((w) => w.taskId !== taskId))
  }, [])

  const toggleMinimized = useCallback((taskId: string) => {
    setWindows((prev) => prev.map((w) => (w.taskId === taskId ? { ...w, minimized: !w.minimized } : w)))
  }, [])

  const value = useMemo(
    () => ({ windows, openChat, closeChat, toggleMinimized }),
    [windows, openChat, closeChat, toggleMinimized]
  )
  return <ChatDockContext.Provider value={value}>{children}</ChatDockContext.Provider>
}

/** `openChat(taskId)` — the task list's Chat button and the task view's menu. */
export function useTaskChat() {
  const context = useContext(ChatDockContext)
  if (!context) throw new Error("useTaskChat must be used inside ChatDockProvider")
  return context.openChat
}

/**
 * The docked chats, Messenger-style: small windows along the bottom-right edge, the page fully usable around them.
 * Above the full-screen task view, so a chat opened from it stays in its corner. On a phone only the newest shows,
 * above the bottom navigation.
 */
export function ChatDock() {
  const context = useContext(ChatDockContext)
  const { profile, workspaceId, workspaceRole } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const openTask = useOpenTask()

  if (!context || context.windows.length === 0) return null
  const { windows, closeChat, toggleMinimized } = context

  return (
    <div
      aria-label="Chats"
      className="pointer-events-none fixed right-4 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 flex flex-row-reverse items-end gap-3 md:right-6 md:bottom-0"
    >
      {windows.map((w, index) => (
        <ChatWindow
          key={w.taskId}
          taskId={w.taskId}
          minimized={w.minimized}
          members={members}
          isWorkspaceAdmin={canManageWorkspace(workspaceRole)}
          className={index > 0 ? "max-md:hidden" : undefined}
          onToggleMinimized={() => toggleMinimized(w.taskId)}
          onClose={() => closeChat(w.taskId)}
          onOpenTask={() => {
            closeChat(w.taskId)
            openTask(w.taskId)
          }}
        />
      ))}
    </div>
  )
}

function ChatWindow({
  taskId,
  minimized,
  members,
  isWorkspaceAdmin,
  className,
  onToggleMinimized,
  onClose,
  onOpenTask,
}: {
  taskId: string
  minimized: boolean
  members: WorkspaceMemberRow[]
  isWorkspaceAdmin: boolean
  className?: string
  onToggleMinimized: () => void
  onClose: () => void
  onOpenTask: () => void
}) {
  const [task, setTask] = useState<TaskResponse | null>(null)

  useEffect(() => {
    let cancelled = false
    getTask(taskId)
      .then(({ data }) => {
        if (!cancelled) setTask(data)
      })
      .catch(() => {
        // The thread loads on its own; the header just goes without the task's name.
      })
    return () => {
      cancelled = true
    }
  }, [taskId])

  const title = task?.title ?? "Task"
  const status = task && isKnownTaskStatus(task.status) ? TASK_STATUS_LABELS[task.status] : null

  return (
    <section
      aria-label={`Chat: ${title}`}
      className={cn(
        // Popover is the surface that lifts (menus, toasts); the hairline gives the edge, shadow-lg the lift.
        "pointer-events-auto flex flex-col overflow-hidden rounded-t-xl border border-b-0 border-border bg-popover text-popover-foreground shadow-lg",
        "w-[calc(100vw-2rem)] sm:w-[22rem]",
        minimized ? "h-auto" : "h-[28rem] max-h-[calc(100dvh-6rem)]",
        className
      )}
    >
      <header
        className={cn(
          "flex h-12 shrink-0 items-center gap-2.5 px-3",
          !minimized && "border-b border-border"
        )}
      >
        {/* The header itself folds the window, as on Facebook; the buttons stop that click. */}
        <button
          type="button"
          onClick={onToggleMinimized}
          aria-expanded={!minimized}
          aria-label={minimized ? `Expand chat: ${title}` : `Minimize chat: ${title}`}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
          >
            {title.charAt(0).toUpperCase()}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">{title}</span>
            {status && <span className="truncate text-[11px] text-muted-foreground">{status}</span>}
          </span>
        </button>
        <div className="flex shrink-0 items-center">
          <Button variant="ghost" size="icon-sm" onClick={onOpenTask} aria-label="Open task" title="Open task">
            <Maximize2 />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggleMinimized}
            aria-label={minimized ? "Expand" : "Minimize"}
            title={minimized ? "Expand" : "Minimize"}
          >
            <Minus />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close chat" title="Close">
            <X />
          </Button>
        </div>
      </header>
      {/* Kept mounted while minimized so a half-written message survives folding the window. */}
      <div className={cn("min-h-0 flex-1", minimized && "hidden")}>
        <TaskComments taskId={taskId} members={members} isWorkspaceAdmin={isWorkspaceAdmin} compact />
      </div>
    </section>
  )
}
