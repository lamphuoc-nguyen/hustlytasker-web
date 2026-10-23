"use client"

import { useEffect, useState } from "react"
import { Ban, RotateCcw } from "lucide-react"

import { formatUsd } from "@/lib/format-money"
import { formatDateLabel } from "@/lib/format-invitation"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { REMOVED_MARKER, removedPerson } from "@/lib/removed-member"
import { getCancelledTasks, restoreCancelledTask } from "@/lib/api"
import type { TaskListItemResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import NewDeadlineDialog, { type DeadlineTask } from "@/components/dashboard/task-view/new-deadline-dialog"
import { needsNewDeadline } from "@/components/dashboard/task-view/task-flow-rules"

const PAGE_SIZE = 20
/** The backend's page size cap. */
const MAX_PAGE_SIZE = 2000
/** Without a sort the backend's order is undefined — most recently changed (i.e. cancelled) first. */
const SORT = "updatedAt,desc"

interface CancelledTasksPanelProps {
  workspaceId: string
  members: WorkspaceMemberRow[]
  onOpenTask: (taskId: string) => void
  /** A task came back — the active list should refetch. */
  onRestored: () => void
}

/**
 * Cancelling a task also archives it, so it drops out of the main task list —
 * this is the only place to find it again. Workspace ADMIN+. Render with
 * `key={workspaceId}` so switching workspaces starts from a fresh load.
 */
export default function CancelledTasksPanel({ workspaceId, members, onOpenTask, onRestored }: CancelledTasksPanelProps) {
  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  // AC26 — a restored task whose deadline has passed: offer to set a new one before the hourly check marks it Overdue.
  const [deadlinePrompt, setDeadlinePrompt] = useState<DeadlineTask | null>(null)

  useEffect(() => {
    let cancelled = false
    getCancelledTasks(workspaceId, { page: 0, size: PAGE_SIZE, sort: SORT })
      .then(({ data }) => {
        if (cancelled) return
        setTasks(data.content)
        setTotal(data.totalElements)
        setHasMore(!data.last)
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, "Couldn't load cancelled tasks."))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, reloadKey])

  function reload() {
    setLoading(true)
    setReloadKey((k) => k + 1)
  }

  // Re-reads from the top with a bigger page instead of asking for page N+1:
  // restoring rows shifts the pages, and the next page would skip tasks.
  async function loadMore() {
    setLoadingMore(true)
    try {
      const size = Math.min(tasks.length + PAGE_SIZE, MAX_PAGE_SIZE)
      const { data } = await getCancelledTasks(workspaceId, { page: 0, size, sort: SORT })
      setTasks(data.content)
      setTotal(data.totalElements)
      setHasMore(!data.last)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't load more",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setLoadingMore(false)
    }
  }

  async function restore(task: TaskListItemResponse) {
    setRestoringId(task.id)
    try {
      const { data } = await restoreCancelledTask(task.id, task.version)
      setTasks((prev) => prev.filter((t) => t.id !== task.id))
      setTotal((prev) => Math.max(0, prev - 1))
      const statusLabel = isKnownTaskStatus(data.status) ? TASK_STATUS_LABELS[data.status] : data.status
      toast.add({
        type: "success",
        title: "Task restored",
        description: `"${task.title}" is back as ${statusLabel}.`,
      })
      onRestored()
      if (needsNewDeadline(data.deadlinePassed, data.status)) {
        setDeadlinePrompt({ id: data.id, title: data.title, deadline: data.deadline, version: data.version })
      }
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't restore task",
        description: apiErrorMessage(err, "Please try again."),
      })
      // Usually a stale version or a task restored elsewhere — resync.
      reload()
    } finally {
      setRestoringId(null)
    }
  }

  if (error) {
    return (
      <FormAlert variant="error">
        {error}{" "}
        <button type="button" onClick={reload} className="font-medium underline underline-offset-2">
          Try again
        </button>
      </FormAlert>
    )
  }

  const deadlineDialog = (
    <NewDeadlineDialog
      key={deadlinePrompt ? `${deadlinePrompt.id}#${deadlinePrompt.version}` : "closed"}
      task={deadlinePrompt}
      onClose={(saved) => {
        setDeadlinePrompt(null)
        if (saved) onRestored()
      }}
    />
  )

  return (
    <>
      {deadlineDialog}
      <Card className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-foreground">Cancelled tasks</h2>
            <HelpTip
              topic="Cancelled tasks"
              content="Restoring puts a task back with its assignee, or on the marketplace if it had none."
            />
          </div>
          {!loading && <Badge variant="secondary">{total}</Badge>}
        </div>

        {loading ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : tasks.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <Ban className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No cancelled tasks.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col divide-y divide-border">
              {tasks.map((task) => {
                // D13: a removed assignee keeps the name the server sent, with the marker (never "Unassigned").
                const removed = removedPerson(task, "assignee")
                const assignee = removed ? undefined : members.find((m) => m.userId === task.assigneeId)
                const restoring = restoringId === task.id
                return (
                  <div key={task.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenTask(task.id)}
                        className="block max-w-full truncate text-left text-sm font-medium text-foreground hover:underline"
                      >
                        {task.title}
                      </button>
                      <p className="truncate text-xs text-muted-foreground">
                        {removed
                          ? `${removed.name} (${REMOVED_MARKER[removed.from]})`
                          : assignee
                            ? memberDisplayName(assignee)
                            : "Unassigned"}{" "}
                        · {task.type} · Cancelled{" "}
                        {formatDateLabel(task.updatedAt)}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-foreground tabular-nums">
                      {task.jobPriceUSD != null && task.jobPriceUSD > 0 ? formatUsd(task.jobPriceUSD) : "—"}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 gap-1.5"
                      disabled={restoring}
                      onClick={() => restore(task)}
                    >
                      {restoring ? <Spinner className="size-3.5" /> : <RotateCcw className="size-3.5" />}
                      Restore
                    </Button>
                  </div>
                )
              })}
            </div>
            {hasMore && (
              <div className="flex justify-center border-t border-border px-5 py-3">
                <Button variant="ghost" size="sm" disabled={loadingMore} onClick={loadMore}>
                  {loadingMore && <Spinner className="size-3.5" />}
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  )
}
