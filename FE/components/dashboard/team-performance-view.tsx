"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react"

import { getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import {
  ApiError,
  BILLING_FEATURE_NOT_IN_PLAN,
  deleteErrorLog,
  getTeamAnalytics,
  getUserErrorDetails,
  getUserErrorLogs,
} from "@/lib/api"
import type { AnalyticsEntryResponse, StaffErrorTaskResponse, UserErrorDetailResponse } from "@/lib/api"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import {
  NoProfile,
  NoWorkspace,
  WorkspaceError,
  WorkspaceLoading,
} from "@/components/dashboard/workspace-gate"

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

/** One person's error log: totals per error code, then entries grouped by task with a two-step remove each. */
function ErrorLogPanel({
  tasks,
  codes,
  error,
  confirmDeleteId,
  deletingId,
  onRetry,
  onAskDelete,
  onDelete,
}: {
  tasks: StaffErrorTaskResponse[] | undefined
  /** Only codes with at least one violation. */
  codes: UserErrorDetailResponse[] | undefined
  error: string | undefined
  confirmDeleteId: string | null
  deletingId: string | null
  onRetry: () => void
  onAskDelete: (errorLogId: string | null) => void
  onDelete: (errorLogId: string) => void
}) {
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-3 pb-4 pl-7">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    )
  }

  if (!tasks) {
    return (
      <div className="flex items-center gap-2 pb-4 pl-7 text-sm text-muted-foreground">
        <Spinner className="size-4" />
        Loading errors...
      </div>
    )
  }

  if (tasks.length === 0) {
    return <p className="pb-4 pl-7 text-sm text-muted-foreground">No errors logged.</p>
  }

  return (
    <div className="flex flex-col gap-3 pb-4 pl-7">
      {codes && codes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">By error code</p>
          <div className="flex flex-wrap gap-1.5">
            {codes.map((code) => (
              <span
                key={code.errorId}
                title={code.description}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs"
              >
                <span className="font-semibold text-foreground">{code.code}</span>
                <span className="text-muted-foreground tabular-nums">
                  ×{code.totalFrequency} · {plural(code.totalPenalty, "point", "points")}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
      {tasks.map((task) => (
        <div key={task.taskId} className="rounded-lg border border-border">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{task.taskTitle}</p>
              <p className="text-xs text-muted-foreground">
                {[task.clientName, task.projectName].filter(Boolean).join(" · ") || "No client"} · Last error{" "}
                {formatDateLabel(task.latestErrorAt)}
              </p>
            </div>
            <span className="shrink-0 text-xs font-semibold text-destructive tabular-nums">
              {plural(task.totalPenalty, "point", "points")}
            </span>
          </div>
          <ul className="divide-y divide-border">
            {task.errors.map((entry) => {
              const confirming = confirmDeleteId === entry.id
              const deleting = deletingId === entry.id
              return (
                <li key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <Badge variant="secondary">{entry.errorCode}</Badge>
                  <span className="min-w-0 flex-1 text-foreground">{entry.errorDescription}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    ×{entry.frequency} · {plural(entry.penalty, "point", "points")} ·{" "}
                    {formatDateLabel(entry.createdAt)}
                  </span>
                  {confirming ? (
                    <span className="flex items-center gap-1.5">
                      <Button variant="ghost" size="sm" disabled={deleting} onClick={() => onAskDelete(null)}>
                        Cancel
                      </Button>
                      <Button variant="destructive" size="sm" disabled={deleting} onClick={() => onDelete(entry.id)}>
                        {deleting && <Spinner className="size-3.5" />}
                        Remove
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove error entry"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => onAskDelete(entry.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

/**
 * Team analytics for the active workspace (`GET .../analytics`): completed
 * tasks and penalty points per person, with each person's error log a click
 * away. The backend has no assigned-task count, on-time rate, trend or date
 * window, so none of those are shown.
 */
export default function TeamPerformanceView() {
  const {
    profile,
    workspaceId,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()

  const [data, setData] = useState<{ workspaceId: string; rows: AnalyticsEntryResponse[] } | null>(null)
  const [error, setError] = useState<{ message: string; notInPlan: boolean } | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const [expandedId, setExpandedId] = useState<string | null>(null)
  // Keyed by `${workspaceId}:${userId}` so a workspace switch never shows another workspace's log.
  const [logs, setLogs] = useState<Record<string, StaffErrorTaskResponse[]>>({})
  const [errorCodes, setErrorCodes] = useState<Record<string, UserErrorDetailResponse[]>>({})
  const [logsError, setLogsError] = useState<Record<string, string>>({})
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    if (!workspaceId) return
    const id = workspaceId
    let cancelled = false

    async function load() {
      try {
        const { data: rows } = await getTeamAnalytics(id)
        if (cancelled) return
        setData({ workspaceId: id, rows })
        setError(null)
      } catch (err) {
        if (cancelled) return
        setError({
          message: err instanceof ApiError ? err.message : "Couldn't load team performance.",
          notInPlan: err instanceof ApiError && err.code === BILLING_FEATURE_NOT_IN_PLAN,
        })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [workspaceId, reloadToken])

  async function loadLogs(userId: string) {
    if (!workspaceId) return
    const key = `${workspaceId}:${userId}`
    setLogsError((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    try {
      const [{ data: tasks }, { data: codes }] = await Promise.all([
        getUserErrorLogs(workspaceId, userId),
        getUserErrorDetails(workspaceId, userId),
      ])
      setLogs((prev) => ({ ...prev, [key]: tasks }))
      // The endpoint lists every active code, including ones never violated.
      setErrorCodes((prev) => ({ ...prev, [key]: codes.filter((code) => code.totalFrequency > 0) }))
    } catch (err) {
      setLogsError((prev) => ({
        ...prev,
        [key]: err instanceof ApiError ? err.message : "Couldn't load this person's errors.",
      }))
    }
  }

  function toggle(userId: string) {
    setConfirmDeleteId(null)
    if (expandedId === userId) {
      setExpandedId(null)
      return
    }
    setExpandedId(userId)
    if (workspaceId && !logs[`${workspaceId}:${userId}`]) loadLogs(userId)
  }

  async function removeErrorLog(userId: string, errorLogId: string) {
    if (!workspaceId) return
    setDeletingId(errorLogId)
    try {
      await deleteErrorLog(workspaceId, errorLogId)
      toast.add({ type: "success", title: "Error entry removed" })
      // Both the person's log and the team totals changed.
      await loadLogs(userId)
      setReloadToken((t) => t + 1)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't remove the entry",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setDeletingId(null)
      setConfirmDeleteId(null)
    }
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  const rows = data?.workspaceId === workspaceId ? data.rows : null
  const totalCompleted = rows?.reduce((sum, row) => sum + row.completedTasks, 0) ?? 0
  const totalPenalty = rows?.reduce((sum, row) => sum + row.totalPenalty, 0) ?? 0

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold text-foreground">Team Performance</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Completed tasks and penalty points for everyone who has finished a task or had an error logged in
          this workspace.
        </p>
      </div>

      <Card className="flex flex-col gap-5 p-5 sm:p-6">
        {error?.notInPlan ? (
          <p className="text-sm text-muted-foreground">
            Team analytics aren&apos;t included in your current plan.{" "}
            <Link
              href="/dashboard/settings/billing"
              className="font-medium text-foreground underline underline-offset-2"
            >
              See plans
            </Link>
          </p>
        ) : error && !rows ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{error.message}</p>
            <Button variant="outline" size="sm" onClick={() => setReloadToken((t) => t + 1)}>
              Try again
            </Button>
          </div>
        ) : !rows ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="size-4" />
            Loading team performance...
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No completed tasks or logged errors in this workspace yet.
          </p>
        ) : (
          <>
            <div>
              <h2 className="text-base font-semibold text-foreground">This workspace</h2>
              <p className="text-xs text-muted-foreground">
                {plural(totalCompleted, "completed task", "completed tasks")} ·{" "}
                {plural(totalPenalty, "penalty point", "penalty points")} across{" "}
                {plural(rows.length, "person", "people")}
              </p>
            </div>

            <div className="flex flex-col divide-y divide-border">
              {rows.map((row) => {
                const expanded = expandedId === row.id
                const key = `${workspaceId}:${row.id}`
                return (
                  <div key={row.id} className="flex flex-col">
                    <button
                      type="button"
                      onClick={() => toggle(row.id)}
                      aria-expanded={expanded}
                      className="flex w-full items-center gap-3 rounded-md py-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {expanded ? (
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <Avatar size="sm">
                        <AvatarFallback>{getInitials(row.username)}</AvatarFallback>
                      </Avatar>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-semibold text-foreground">{row.username}</span>
                        <span className="text-xs text-muted-foreground">
                          {plural(row.completedTasks, "completed task", "completed tasks")}
                        </span>
                      </div>
                      <Badge variant={row.totalPenalty > 0 ? "destructive" : "outline"}>
                        {row.totalPenalty > 0
                          ? plural(row.totalPenalty, "penalty point", "penalty points")
                          : "No penalties"}
                      </Badge>
                    </button>
                    {expanded && (
                      <ErrorLogPanel
                        tasks={logs[key]}
                        codes={errorCodes[key]}
                        error={logsError[key]}
                        confirmDeleteId={confirmDeleteId}
                        deletingId={deletingId}
                        onRetry={() => loadLogs(row.id)}
                        onAskDelete={setConfirmDeleteId}
                        onDelete={(errorLogId) => removeErrorLog(row.id, errorLogId)}
                      />
                    )}
                  </div>
                )
              })}
            </div>

            <p className="text-xs text-muted-foreground">
              Penalty points add up every error logged against a person. Removing an entry deletes it
              permanently; the removal is recorded in the audit log.
            </p>
          </>
        )}
      </Card>
    </div>
  )
}
