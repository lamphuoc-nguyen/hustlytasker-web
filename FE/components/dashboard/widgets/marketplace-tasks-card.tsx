"use client"

import { useEffect, useState, type DragEvent } from "react"
import Link from "next/link"
import { Check, X } from "lucide-react"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { ApiError, claimTask, getMarketplaceTasks } from "@/lib/api"
import type { TaskListItemResponse } from "@/lib/api"
import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { EXTERNAL_TASK_DRAG_TYPE, type ExternalTaskDragPayload } from "@/lib/kanban-drop"
import { mockMarketplaceTasks } from "@/lib/mock/dashboard"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"

const dueDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
const WIDGET_TASK_COUNT = 5
// "Expanded" (board-widgets-panel.tsx) already reveals COMPACT..WIDGET rows
// via `@sm:` below once the widget is wide enough — but unlike the other
// widgets this one's cap is a fetch `size`, not a client-side `.slice()`, so
// raising it means actually asking the backend for more tasks (see the
// effect below), not just showing more of what was already fetched.
const WIDGET_TASK_COUNT_EXPANDED = 10
// See MembersCard for why this is a CSS-visibility split rather than a
// smaller fetch `size` — the extra rows are still rendered, just `hidden`
// until the card's own `@container` box is wide enough.
const COMPACT_TASK_COUNT = 3

export default function MarketplaceTasksCard({
  preset = "comfortable",
}: {
  preset?: BoardWidgetSizePreset
}) {
  const { workspaceId } = useActiveWorkspace()
  const { user: currentUser } = useCurrentUser()
  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [claimingId, setClaimingId] = useState<string | null>(null)
  // Declining just hides a task from this widget for the session — there's
  // no "reject" endpoint for the marketplace (only claim/return, see
  // lib/api/tasks.ts), so unlike Accept this never calls the API.
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set())

  const taskFetchSize = preset === "expanded" ? WIDGET_TASK_COUNT_EXPANDED : WIDGET_TASK_COUNT

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getMarketplaceTasks(workspaceId, { size: taskFetchSize })
      .then((res) => {
        if (!cancelled) setTasks(res.data.content)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load marketplace tasks.")
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, taskFetchSize])

  // Falls back to sample tasks only once the real fetch has actually
  // settled empty — never while still loading, so the widget doesn't flash
  // placeholder content before the real (possibly non-empty) list arrives.
  const displayTasks = (!error && loaded && tasks.length === 0 ? mockMarketplaceTasks : tasks).filter(
    (task) => !dismissedIds.has(task.id)
  )

  async function handleAccept(task: TaskListItemResponse) {
    if (task.id.startsWith("mock-")) {
      toast.add({
        type: "info",
        title: "This is sample data",
        description: "Nothing to claim yet.",
      })
      return
    }
    setClaimingId(task.id)
    try {
      await claimTask(task.id, task.version)
      setTasks((prev) => prev.filter((t) => t.id !== task.id))
      toast.add({
        type: "success",
        title: "Task claimed",
        description: `You claimed "${task.title}".`,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't claim task",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setClaimingId(null)
    }
  }

  function handleDecline(taskId: string) {
    setDismissedIds((prev) => new Set(prev).add(taskId))
  }

  // Drag-to-claim: the task board (task-board-view.tsx) is the drop target,
  // in a separate DndContext this widget knows nothing about — see
  // lib/kanban-drop.ts for why native HTML5 DnD carries the payload instead
  // of dnd-kit. Accepting the drop is the board's job; this side only finds
  // out the outcome via `dropEffect` on dragend, then reuses the exact same
  // handleAccept a click on the checkmark triggers, so claiming and toasts
  // stay in one place.
  function handleDragStart(e: DragEvent, task: TaskListItemResponse) {
    const payload: ExternalTaskDragPayload = {
      source: "marketplace",
      id: task.id,
      title: task.title,
      deadline: task.deadline,
      assignee: currentUser?.displayName || currentUser?.username,
      assigneeAvatar: currentUser?.avatarUrl,
    }
    e.dataTransfer.setData(EXTERNAL_TASK_DRAG_TYPE, JSON.stringify(payload))
    e.dataTransfer.effectAllowed = "move"
  }

  function handleDragEnd(e: DragEvent, task: TaskListItemResponse) {
    if (e.dataTransfer.dropEffect === "move") handleAccept(task)
  }

  return (
    <Card className="@container flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <Link
          href="/dashboard/tasks"
          className="text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline"
        >
          Marketplace Tasks
        </Link>
        <Badge variant="secondary">{displayTasks.length}</Badge>
      </div>

      <div className="flex flex-col gap-0.5">
        {error && <p className="px-1.5 py-2 text-sm text-destructive">{error}</p>}

        {!error && loaded && displayTasks.length === 0 && (
          <p className="px-1.5 py-2 text-sm text-muted-foreground">Marketplace is empty.</p>
        )}

        {!error &&
          displayTasks.map((task, index) => {
            const isClaiming = claimingId === task.id
            return (
              <div
                key={task.id}
                draggable={!isClaiming}
                onDragStart={(e) => handleDragStart(e, task)}
                onDragEnd={(e) => handleDragEnd(e, task)}
                title="Drag onto the board to claim and add it as a card"
                className={cn(
                  "items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60",
                  // select-none: without it, a drag gesture starting over the
                  // title text triggers the browser's text-selection drag
                  // instead of the native element drag (draggable="true"
                  // above), so the card silently refuses to budge.
                  !isClaiming && "cursor-grab select-none active:cursor-grabbing",
                  index < COMPACT_TASK_COUNT ? "flex" : "hidden @sm:flex"
                )}
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-foreground">{task.title}</span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {task.type}
                    {task.deadline
                      ? ` · Due ${dueDateFormatter.format(new Date(task.deadline))}`
                      : ""}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label="Claim task"
                    disabled={isClaiming}
                    onClick={() => handleAccept(task)}
                    className="border-emerald-500/40 text-emerald-600 hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-emerald-600 dark:border-emerald-400/40 dark:bg-transparent dark:text-emerald-400 dark:hover:border-emerald-400/60 dark:hover:bg-emerald-400/10 dark:hover:text-emerald-400"
                  >
                    <Check className="size-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label="Decline task"
                    disabled={isClaiming}
                    onClick={() => handleDecline(task.id)}
                    className="border-destructive/40 text-destructive hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive dark:bg-transparent dark:hover:border-destructive/60 dark:hover:bg-destructive/10"
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </div>
            )
          })}
      </div>
    </Card>
  )
}
