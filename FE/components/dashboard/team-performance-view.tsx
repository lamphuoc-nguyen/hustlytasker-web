"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { getInitials } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import type { ViewLocation } from "@/lib/api/view-scope"
import { ApiError, BILLING_FEATURE_NOT_IN_PLAN, getTeamAnalytics } from "@/lib/api"
import type { AnalyticsEntryResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { ReportPeriodPicker, ReportScopeNote, useReportPeriod } from "@/components/dashboard/payroll/report-period"
import { ViewScopeLine } from "@/components/dashboard/profile/your-access-card"
import {
  NoProfile,
  NoWorkspace,
  WorkspaceError,
  WorkspaceLoading,
} from "@/components/dashboard/workspace-gate"

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * Team analytics for the active workspace (`GET .../analytics`): completed tasks per person, most first. Penalty
 * points, error logs and A–D grades were removed from Velox (round A2), so none of them are shown. The backend has no
 * assigned-task count, on-time rate, trend or date window either. Round C: one payroll period at a time (default: the
 * newest open one), or all periods.
 */
export default function TeamPerformanceView({ clientId, projectFolderId }: ViewLocation = {}) {
  const {
    profile,
    workspaceId,
    access,
    handleAccessError,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()

  const period = useReportPeriod(workspaceId)
  const periodQuery = period.query
  // The rows of which workspace and period — another period's rows are never shown as this one's.
  const requestKey = `${workspaceId ?? ""}|${periodQuery ?? ""}|${clientId ?? ""}|${projectFolderId ?? ""}|${JSON.stringify(access?.permissions.VIEW_WORKLOAD)}`
  const [data, setData] = useState<{ key: string; rows: AnalyticsEntryResponse[] } | null>(null)
  const [error, setError] = useState<{ key: string; message: string; notInPlan: boolean } | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    if (!workspaceId) return
    const id = workspaceId
    const key = requestKey
    let cancelled = false

    async function load() {
      try {
        // No period sent = the server's default (the newest open period, else the newest, else the whole workspace).
        const { data: rows } = await getTeamAnalytics(id, periodQuery, { clientId, projectFolderId })
        if (cancelled) return
        setData({ key, rows })
        setError(null)
      } catch (err) {
        if (cancelled) return
        handleAccessError?.(err)
        setData(null)
        setError({
          key,
          // English only (1603 for a period deleted meanwhile, plan codes…) — never the server's text.
          message: apiErrorMessage(err, "Couldn't load team performance."),
          notInPlan: err instanceof ApiError && err.code === BILLING_FEATURE_NOT_IN_PLAN,
        })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [workspaceId, periodQuery, reloadToken, clientId, projectFolderId, requestKey, handleAccessError])

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  const rows = data?.key === requestKey ? data.rows : null
  const failure = error?.key === requestKey ? error : null
  const totalCompleted = rows?.reduce((sum, row) => sum + row.completedTasks, 0) ?? 0

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="font-heading text-2xl font-semibold text-foreground">Workload</h1>
            <HelpTip
              topic="Workload"
              content="Completed tasks within your access and the selected project or subfolder."
            />
          </div>
          {/* WP3.E: whose tasks this view covers, from the caller's VIEW_WORKLOAD scope (AUDIT 2.9). */}
          <ViewScopeLine access={access} view="WORKLOAD" className="mt-1" />
          <ReportScopeNote scope={period.scope} className="mt-1 text-xs text-muted-foreground" />
        </div>
        <ReportPeriodPicker workspaceId={workspaceId} state={period} triggerClassName="h-9" />
      </div>

      <Card className="flex flex-col gap-5 p-5 sm:p-6">
        {failure?.notInPlan ? (
          <p className="text-sm text-muted-foreground">
            Team analytics aren&apos;t included in your current plan.{" "}
            <Link
              href="/dashboard/settings/billing"
              className="font-medium text-foreground underline underline-offset-2"
            >
              See plans
            </Link>
          </p>
        ) : failure && !rows ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{failure.message}</p>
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
            {period.picked === "all" || period.scope?.periodId == null
              ? "No completed tasks in this workspace yet."
              : "No completed tasks in this period yet."}
          </p>
        ) : (
          <>
            <div>
              <h2 className="text-base font-semibold text-foreground">
                {period.scope?.periodId ? (period.scope.periodName ?? "This period") : "This workspace"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {plural(totalCompleted, "completed task", "completed tasks")} across{" "}
                {plural(rows.length, "person", "people")}
              </p>
            </div>

            <ul className="flex flex-col divide-y divide-border">
              {rows.map((row) => (
                <li key={row.id} className="flex items-center gap-3 py-3">
                  <Avatar size="sm">
                    <AvatarFallback>{getInitials(row.username)}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                    {row.username}
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {plural(row.completedTasks, "completed task", "completed tasks")}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  )
}
