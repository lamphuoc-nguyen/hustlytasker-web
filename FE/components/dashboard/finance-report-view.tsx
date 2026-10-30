"use client"

import { useEffect, useMemo, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock3,
  DollarSign,
  LayoutGrid,
  Search,
  User,
  Users,
} from "lucide-react"
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts"

import { cn } from "@/lib/utils"
import { formatUsd } from "@/lib/format-money"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { PAYROLL_PERIOD_ALL, getProfileMembers, getTasks } from "@/lib/api"
import type { PayrollReportPeriod, TaskListItemResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import {
  NoProfile,
  NoWorkspace,
  WorkspaceError,
  WorkspaceLoading,
} from "@/components/dashboard/workspace-gate"
import { ReportPeriodPicker, ReportScopeNote, useReportPeriod } from "@/components/dashboard/payroll/report-period"
import { deadlineTime, formatDeadlineWith } from "@/lib/deadline"

type Scope = "team" | "individual"
type SortField = "name" | "deadline" | "revenue"
type SortDir = "asc" | "desc"
type StatusGroup = "completed" | "in_progress" | "waiting" | "cancelled"

const ROWS_PER_PAGE_OPTIONS = ["10", "25", "50"] as const
const TASK_PAGE_SIZE = 200
/** Hard stop so a huge workspace can't page forever — 5,000 tasks. */
const MAX_TASK_PAGES = 25

const STATUS_GROUP_META: Record<StatusGroup, { label: string; color: string }> = {
  completed: { label: "Completed", color: "#10b981" },
  in_progress: { label: "In progress", color: "#3b82f6" },
  waiting: { label: "Waiting to assign", color: "#f59e0b" },
  cancelled: { label: "Cancelled", color: "#94a3b8" },
}

function statusGroup(status: string): StatusGroup {
  if (status === "Hoàn tất") return "completed"
  if (status === "Đã huỷ") return "cancelled"
  if (status === "Đang đợi giao") return "waiting"
  return "in_progress"
}

/** Every task of the report's payroll period scope — one period's (`periodId`), or the whole workspace ("all"). */
async function fetchAllTasks(workspaceId: string, period: PayrollReportPeriod) {
  const periodId = period === PAYROLL_PERIOD_ALL ? undefined : period
  const tasks: TaskListItemResponse[] = []
  for (let page = 0; page < MAX_TASK_PAGES; page++) {
    const { data } = await getTasks(workspaceId, { page, size: TASK_PAGE_SIZE, periodId })
    tasks.push(...data.content)
    if (data.last) return { tasks, truncated: false }
  }
  return { tasks, truncated: true }
}

function StatCard({
  value,
  label,
  children,
}: {
  value: string
  label: string
  children?: React.ReactNode
}) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-xl font-bold text-foreground tabular-nums">{value}</span>
      <p className="text-xs text-muted-foreground">{label}</p>
      {children && <div className="mt-2 h-24">{children}</div>}
    </Card>
  )
}

function ProgressRing({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent))
  const data = [
    { name: "value", value: clamped },
    { name: "rest", value: 100 - clamped },
  ]
  return (
    <div className="relative h-full w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            innerRadius="72%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            stroke="none"
          >
            <Cell fill="#f97316" />
            <Cell fill="var(--muted)" />
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="text-xs font-bold text-foreground">{clamped.toFixed(0)}%</span>
      </div>
    </div>
  )
}

function StatusDonut({
  segments,
  centerValue,
}: {
  segments: { name: string; value: number; color: string }[]
  centerValue: string
}) {
  const total = segments.reduce((sum, seg) => sum + seg.value, 0)
  const data = total > 0 ? segments.filter((seg) => seg.value > 0) : [{ name: "No data", value: 1, color: "var(--muted)" }]
  return (
    <div className="relative h-full w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="60%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            stroke="none"
            paddingAngle={total > 0 ? 2 : 0}
          >
            {data.map((seg) => (
              <Cell key={seg.name} fill={seg.color} />
            ))}
          </Pie>
          {total > 0 && (
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const item = payload[0]
                return (
                  <div className="rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="size-2 shrink-0 rounded-[2px]"
                        style={{ background: item.payload.color }}
                      />
                      <span className="text-muted-foreground">{item.name}</span>
                      <span className="font-medium text-foreground">{item.value}</span>
                    </div>
                  </div>
                )
              }}
            />
          )}
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="text-xs font-bold text-foreground">{centerValue}</span>
      </div>
    </div>
  )
}

function SortableHeader({
  label,
  field,
  sortField,
  sortDir,
  onSort,
}: {
  label: string
  field: SortField
  sortField: SortField | null
  sortDir: SortDir
  onSort: (field: SortField) => void
}) {
  const active = sortField === field
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      {label}
      {active ? (
        sortDir === "asc" ? (
          <ArrowUp className="size-3.5" />
        ) : (
          <ArrowDown className="size-3.5" />
        )
      ) : (
        <ChevronsUpDown className="size-3.5 text-muted-foreground/40" />
      )}
    </button>
  )
}

/** Page numbers to show: the current page and up to two either side. */
function visiblePages(current: number, count: number): number[] {
  const start = Math.max(1, Math.min(current - 2, count - 4))
  const end = Math.min(count, start + 4)
  return Array.from({ length: end - start + 1 }, (_, i) => start + i)
}

/**
 * Financial report built from the workspace's real task list. Revenue is each
 * task's job price in USD (masked for non-admins server-side). The backend has
 * no wage on list rows, no profit figure and no time series, so the report
 * shows totals, status and the task table — not trends or profit.
 */
/** `headerAction` sits at the far right of the title row — the Production/Finance switch, placed where the
 *  Production tab has it so switching tabs doesn't move it. */
export default function FinanceReportView({ headerAction }: { headerAction?: React.ReactNode } = {}) {
  const {
    profile,
    workspaceId,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const { user } = useCurrentUser()
  // Payroll period round C: the report covers one period (default: the newest open one) or all of them. The tasks are
  // read here, so the default comes from the period list (the server's rule, `reportDefaultPeriodId`).
  const period = useReportPeriod(workspaceId)
  const periodFilter = period.effective

  const [data, setData] = useState<{
    key: string
    tasks: TaskListItemResponse[]
    truncated: boolean
    names: Record<string, string>
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const [scope, setScope] = useState<Scope>("team")
  const [query, setQuery] = useState("")
  const [sortField, setSortField] = useState<SortField | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>("asc")
  const [rowsPerPage, setRowsPerPage] = useState<(typeof ROWS_PER_PAGE_OPTIONS)[number]>("10")
  const [page, setPage] = useState(1)

  const profileId = profile?.id ?? null

  const dataKey = `${workspaceId ?? ""}|${periodFilter ?? ""}`

  useEffect(() => {
    if (!workspaceId || !profileId || periodFilter === null) return
    const id = workspaceId
    const pid = profileId
    const filter = periodFilter
    const key = `${id}|${filter}`
    let cancelled = false

    async function load() {
      try {
        const [taskResult, membersResult] = await Promise.all([
          fetchAllTasks(id, filter),
          // Names are a nicety — a member-list failure shouldn't sink the report.
          getProfileMembers(pid).catch(() => null),
        ])
        if (cancelled) return
        const names: Record<string, string> = {}
        for (const member of membersResult?.data ?? []) {
          names[member.userId] = member.displayName || member.username
        }
        setData({ key, tasks: taskResult.tasks, truncated: taskResult.truncated, names })
        setError(null)
      } catch (err) {
        if (!cancelled) setError(apiErrorMessage(err, "Couldn't load the report."))
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [workspaceId, profileId, reloadToken, periodFilter])

  const current = data?.key === dataKey ? data : null

  const scoped = useMemo(() => {
    if (!current) return []
    if (scope === "team") return current.tasks
    return current.tasks.filter((t) => t.assigneeId !== null && t.assigneeId === user?.id)
  }, [current, scope, user?.id])

  const assigneeName = (task: TaskListItemResponse) =>
    task.assigneeId ? (current?.names[task.assigneeId] ?? "Unknown member") : "Unassigned"

  const counts = { completed: 0, in_progress: 0, waiting: 0, cancelled: 0 }
  let earnedRevenue = 0
  let openRevenue = 0
  let unpriced = 0
  for (const task of scoped) {
    const group = statusGroup(task.status)
    counts[group]++
    if (task.jobPriceUSD == null) {
      unpriced++
    } else if (group === "completed") {
      earnedRevenue += task.jobPriceUSD
    } else if (group !== "cancelled") {
      openRevenue += task.jobPriceUSD
    }
  }
  const activeTotal = scoped.length - counts.cancelled
  const completionRate = activeTotal > 0 ? (counts.completed / activeTotal) * 100 : 0

  const tableRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    let result = scoped.filter((t) => {
      if (!q) return true
      const name = t.assigneeId ? (current?.names[t.assigneeId] ?? "") : ""
      return t.title.toLowerCase().includes(q) || name.toLowerCase().includes(q)
    })
    if (sortField) {
      result = [...result].sort((a, b) => {
        let cmp = 0
        switch (sortField) {
          case "name":
            cmp = a.title.localeCompare(b.title)
            break
          case "revenue":
            cmp = (a.jobPriceUSD ?? -1) - (b.jobPriceUSD ?? -1)
            break
          case "deadline":
            // By the due moment (any API shape); no deadline first, as before.
            cmp = (deadlineTime(a) ?? 0) - (deadlineTime(b) ?? 0)
            break
        }
        return sortDir === "asc" ? cmp : -cmp
      })
    }
    return result
  }, [scoped, query, sortField, sortDir, current])

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  const perPage = Number(rowsPerPage)
  const pageCount = Math.max(1, Math.ceil(tableRows.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const startIndex = tableRows.length === 0 ? 0 : (currentPage - 1) * perPage + 1
  const endIndex = Math.min(currentPage * perPage, tableRows.length)
  const pageRows = tableRows.slice((currentPage - 1) * perPage, currentPage * perPage)

  function goToPage(p: number) {
    setPage(Math.min(Math.max(p, 1), pageCount))
  }

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortField(field)
      setSortDir("asc")
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
              <DollarSign className="size-5" />
            </span>
            <div className="flex items-center gap-1.5">
              <h1 className="font-heading text-2xl font-semibold text-foreground">Financial Report</h1>
              <HelpTip
                topic="Financial Report"
                content="Revenue is each task's job price in USD. Wages, profit and trends over time aren't available in reports yet."
              />
            </div>
          </div>
          <ReportScopeNote scope={period.scope} className="mt-2 text-xs text-muted-foreground" />
          {current && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                {counts.completed} completed
              </span>
              <span className="size-1 rounded-full bg-muted-foreground/40" />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-600 dark:text-violet-400">
                <Clock3 className="size-3.5" />
                {scoped.length} total ({counts.waiting} waiting)
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ReportPeriodPicker
            workspaceId={workspaceId}
            state={{
              ...period,
              pick: (value) => {
                period.pick(value)
                setPage(1)
              },
            }}
            triggerClassName="h-9"
          />
          <SegmentedToggle
            value={scope}
            onChange={(next) => {
              setScope(next)
              setPage(1)
            }}
            options={[
              { value: "team", label: "Team", icon: Users },
              { value: "individual", label: "Just me", icon: User },
            ]}
          />
          {headerAction}
        </div>
      </div>

      {error && !current ? (
        <Card className="flex flex-col items-start gap-3 p-5">
          <p className="text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={() => setReloadToken((t) => t + 1)}>
            Try again
          </Button>
        </Card>
      ) : !current ? (
        <Card className="flex items-center gap-2 p-5 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          Loading…
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatCard value={formatUsd(earnedRevenue)} label="Revenue from completed tasks" />
            <StatCard value={formatUsd(openRevenue)} label="Revenue still in progress" />
            <StatCard value={`${completionRate.toFixed(0)}%`} label="Completion rate">
              <ProgressRing percent={completionRate} />
            </StatCard>
            <StatCard value={`${scoped.length} ${scoped.length === 1 ? "task" : "tasks"}`} label="By status">
              <StatusDonut
                segments={(Object.keys(STATUS_GROUP_META) as StatusGroup[]).map((group) => ({
                  name: STATUS_GROUP_META[group].label,
                  value: counts[group],
                  color: STATUS_GROUP_META[group].color,
                }))}
                centerValue={String(scoped.length)}
              />
            </StatCard>
          </div>

          {/* What the figures leave out stays in view; what revenue means waits behind the title's (?). */}
          {(unpriced > 0 || current.truncated) && (
            <p className="text-xs text-muted-foreground">
              {unpriced > 0 ? `${unpriced} ${unpriced === 1 ? "task has" : "tasks have"} no price yet.` : ""}
              {unpriced > 0 && current.truncated ? " " : ""}
              {current.truncated ? "Only the first 5,000 tasks are included." : ""}
            </p>
          )}

          <Card className="overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <LayoutGrid className="size-4 text-muted-foreground" />
                <h2 className="text-sm font-bold text-foreground">Tasks</h2>
              </div>
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setPage(1)
                  }}
                  placeholder="Search tasks or assignees..."
                  className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-5 py-3">
                      <SortableHeader label="Task & status" field="name" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="px-5 py-3 font-medium">Assignee</th>
                    <th className="px-5 py-3">
                      <SortableHeader label="Deadline" field="deadline" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="px-5 py-3">
                      <SortableHeader label="Revenue" field="revenue" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((task, i) => {
                    const group = statusGroup(task.status)
                    return (
                      <tr
                        key={task.id}
                        className={cn("border-b border-border last:border-0", i % 2 === 1 && "bg-muted/30")}
                      >
                        <td className="px-5 py-3">
                          <p className="font-medium text-foreground">{task.title}</p>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span
                              className="size-2 shrink-0 rounded-full"
                              style={{ background: STATUS_GROUP_META[group].color }}
                            />
                            <Badge variant="secondary" size="sm">
                              {isKnownTaskStatus(task.status) ? TASK_STATUS_LABELS[task.status] : task.status}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-muted-foreground">{assigneeName(task)}</td>
                        <td className="px-5 py-3 text-muted-foreground">
                          {formatDeadlineWith(task, "en-US", { month: "short", day: "numeric", year: "numeric" }) ?? "—"}
                        </td>
                        <td className="px-5 py-3 text-foreground tabular-nums">
                          {task.jobPriceUSD != null ? formatUsd(task.jobPriceUSD) : "—"}
                        </td>
                      </tr>
                    )
                  })}

                  {pageRows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-10 text-center text-sm text-muted-foreground">
                        {scoped.length === 0
                          ? period.scope?.periodId
                            ? "No tasks in this period yet."
                            : "No tasks yet."
                          : "No matching tasks."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                Rows per page
                <Select
                  value={rowsPerPage}
                  onValueChange={(value) => {
                    setRowsPerPage(value as (typeof ROWS_PER_PAGE_OPTIONS)[number])
                    setPage(1)
                  }}
                >
                  <SelectTrigger className="h-8 w-[68px] justify-between rounded-lg border-border px-2.5 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {ROWS_PER_PAGE_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">
                  {tableRows.length === 0 ? "0 of 0" : `${startIndex} - ${endIndex} of ${tableRows.length}`}
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage === 1}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  {visiblePages(currentPage, pageCount).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => goToPage(p)}
                      className={cn(
                        "flex size-8 items-center justify-center rounded-lg text-sm font-medium transition-colors",
                        p === currentPage ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
                      )}
                    >
                      {p}
                    </button>
                  ))}
                  <Button
                    variant="outline"
                    size="icon-sm"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage === pageCount}
                    aria-label="Next page"
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
