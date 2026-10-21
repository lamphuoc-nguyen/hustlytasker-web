"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Gauge, Lock } from "lucide-react"

import { canSeeView } from "@/lib/access"
import type { ViewLocation } from "@/lib/api/view-scope"
import { getProductionAnalytics } from "@/lib/api"
import type { ProductionAnalytics, ProductionStage } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useEntitlements } from "@/lib/hooks/use-entitlements"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { DateField } from "@/components/ui/date-field"
import { ReportPeriodPicker, ReportScopeNote, useReportPeriod } from "@/components/dashboard/payroll/report-period"
import { ViewScopeLine } from "@/components/dashboard/profile/your-access-card"

const ALL = "all"

type RangePreset = "period" | "thisMonth" | "lastMonth" | "last30" | "custom"

const RANGE_ITEMS: { value: RangePreset; label: string }[] = [
  // Round C: every date of the payroll period shown (the Period picker sets which tasks are in scope).
  { value: "period", label: "All dates" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "last30", label: "Last 30 days" },
  { value: "custom", label: "Custom range" },
]

/**
 * The pipeline's stages in the names the list and board use (To Do … Approved), top to bottom. The server counts To
 * Do in two (nobody on it yet / assigned) and overdue work on its own, so those keep their own rows.
 */
const STAGES: { key: ProductionStage; label: string }[] = [
  { key: "waiting", label: "To Do · unassigned" },
  { key: "assigned", label: "To Do · assigned" },
  { key: "inProgress", label: "In Progress" },
  { key: "review", label: "Supervisor Approval" },
  { key: "clientReview", label: "Client Approval" },
  { key: "overdue", label: "Overdue" },
  { key: "completed", label: "Approved" },
]

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** A preset's dates, worked out when it's picked (not on every render). */
function rangeOf(preset: RangePreset): { from: string; to: string } {
  const now = new Date()
  if (preset === "thisMonth") {
    return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)) }
  }
  if (preset === "lastMonth") {
    return { from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: iso(new Date(now.getFullYear(), now.getMonth(), 0)) }
  }
  if (preset === "last30") return { from: iso(new Date(now.getTime() - 29 * 86_400_000)), to: iso(now) }
  return { from: "", to: "" }
}

/**
 * Velox production analytics (VX-D25): the workspace's pipeline in numbers — tasks, on-time delivery, what waits on a
 * review, what's overdue, where work sits and who carries it. Every card says what it counts, so a good-looking number
 * can be checked rather than trusted.
 */
export default function ProductionAnalyticsView({ clientId, projectFolderId }: ViewLocation = {}) {
  const { profile, workspaceId, access, handleAccessError } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const { roots, byId } = useClientTree()
  const { hasFeature } = useEntitlements(profile?.id ?? null)

  const [preset, setPreset] = useState<RangePreset>("period")
  const [range, setRange] = useState({ from: "", to: "" })
  const [assignee, setAssignee] = useState<string>(ALL)
  const [client, setClient] = useState<string>(ALL)
  const [result, setResult] = useState<{ key: string; data: ProductionAnalytics } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)
  // Payroll period round C: one period (default: the server's — the newest open one), or all periods.
  const period = useReportPeriod(workspaceId)
  const periodQuery = period.query

  const key = [workspaceId, range.from, range.to, assignee, client, clientId, projectFolderId, JSON.stringify(access?.permissions.VIEW_ANALYTICS), periodQuery ?? ""].join("|")
  useEffect(() => {
    if (!workspaceId) return
    if (range.from && range.to && range.from > range.to) return
    let cancelled = false
    getProductionAnalytics(workspaceId, {
      from: range.from || undefined,
      to: range.to || undefined,
      assigneeId: assignee === ALL ? undefined : assignee,
      clientId: clientId ?? (client === ALL ? undefined : Number(client)),
      projectFolderId,
      periodId: periodQuery,
    })
      .then(({ data }) => !cancelled && setResult({ key, data }))
      .catch((err: unknown) => {
        if (cancelled) return
        handleAccessError?.(err)
        setResult(null)
        setError({ key, message: apiErrorMessage(err, "Couldn't load production analytics.") })
      })
    return () => {
      cancelled = true
    }
  }, [key, workspaceId, range.from, range.to, assignee, client, clientId, projectFolderId, periodQuery, handleAccessError])

  const data = result?.key === key ? result.data : null
  const failed = error?.key === key ? error.message : null
  const badRange = Boolean(range.from && range.to && range.from > range.to)
  // Which period the figures cover: the server says (its default included); until then, the period list.
  const scope = data ?? period.scope
  const scopeWords = scope ? (scope.periodId ? (scope.periodName ?? "this period") : "your current scope") : "the period shown"

  const memberItems = [
    { value: ALL, label: "All members" },
    ...members.map((m) => ({ value: m.userId, label: memberDisplayName(m) })),
  ]
  const clientItems = [
    { value: ALL, label: "All clients" },
    ...roots.flatMap((root) => [
      { value: String(root.id), label: root.name },
      ...root.children.map((c) => ({ value: String(c.id), label: `${root.name} / ${c.name}` })),
    ]),
  ]

  // VX-E17: Global View, a brand (with its campaigns) or one campaign — and whose tasks.
  const scopeClient = clientId !== undefined ? byId.get(clientId) : client === ALL ? null : byId.get(Number(client))
  const scopeParent = scopeClient?.parentId != null ? byId.get(scopeClient.parentId) : null
  const scopeTitle = !scopeClient ? "Global View" : scopeParent ? `${scopeParent.name} / ${scopeClient.name}` : scopeClient.name
  const scopeMember = assignee === ALL ? null : members.find((m) => m.userId === assignee)
  const scopeDetail = [
    projectFolderId ? "One subfolder" : !scopeClient ? "Projects within your access" : scopeParent ? "One project" : "A brand, with its campaigns",
    scopeMember ? `${memberDisplayName(scopeMember)}'s tasks` : "Tasks within your access",
  ].join(" · ")

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label="Date range"
          items={RANGE_ITEMS}
          value={preset}
          width="w-44"
          onChange={(v) => {
            const next = v as RangePreset
            setPreset(next)
            if (next !== "custom") setRange(rangeOf(next))
          }}
        />
        {preset === "custom" && (
          <>
            <DateField aria-label="From" className="w-40" value={range.from} max={range.to || undefined} onChange={(from) => setRange({ ...range, from })} />
            <span className="text-xs text-muted-foreground">to</span>
            <DateField aria-label="To" className="w-40" value={range.to} min={range.from || undefined} onChange={(to) => setRange({ ...range, to })} />
          </>
        )}
        <FilterSelect label="Member" items={memberItems} value={assignee} width="w-44" onChange={setAssignee} />
        {clientId === undefined && <FilterSelect label="Client" items={clientItems} value={client} width="w-52" onChange={setClient} />}
        <ReportPeriodPicker workspaceId={workspaceId} state={period} triggerClassName="h-9 w-52" />
      </div>
      {/* VX-E17: the scope in words — what this report is about changes with the filters, and says so. */}
      <div className="-mt-2 flex flex-wrap items-baseline gap-x-2">
        <h2 className="font-heading text-lg font-semibold">{scopeTitle}</h2>
        <span className="text-xs text-muted-foreground">{scopeDetail}</span>
      </div>
      {/* WP3.E: whose tasks the figures cover, from the caller's VIEW_ANALYTICS scope (AUDIT 2.9) — so an empty report
          says why ("Showing only your own tasks: no managed projects set"). */}
      <ViewScopeLine access={access} view="ANALYTICS" className="-mt-3" />
      <ReportScopeNote scope={scope} className="-mt-3 text-xs font-medium text-foreground" />
      {/* Which tasks are counted stays in view; how they are counted waits behind the (?). */}
      <div className="-mt-3 flex items-center gap-1.5">
        <p className="text-xs text-muted-foreground">
          {preset === "period" ? `Every task in ${scopeWords}.` : `Tasks of ${scopeWords} due in this range.`}
        </p>
        <HelpTip
          topic="what's counted"
          content={[
            preset === "period"
              ? `Every task in ${scopeWords}.`
              : `Tasks of ${scopeWords} due in this range — tasks with no due date, by when they were created.`,
            "Each task counts once; its outputs and versions aren't extra tasks. Cancelled tasks are left out.",
            ...(preset !== "period" && scope?.periodId ? ["For a range across periods, pick All periods."] : []),
          ]}
        />
      </div>

      {badRange ? (
        <FormAlert variant="error">The start date is after the end date.</FormAlert>
      ) : failed ? (
        <FormAlert variant="error">{failed}</FormAlert>
      ) : !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Tasks"
              value={String(data.tasks)}
              detail={`${data.completed} completed · ${data.tasks - data.completed} open`}
              hint="Parents counted once, outputs aren't tasks."
            />
            <Stat
              label="On-time delivery"
              value={data.completedWithDueDate ? `${Math.round((data.onTimeCompleted / data.completedWithDueDate) * 100)}%` : "—"}
              detail={
                data.completedWithDueDate
                  ? `${data.onTimeCompleted} of ${data.completedWithDueDate} finished by the due date they had`
                  : "Nothing to rate"
              }
              // VX-E17: how "on time" is decided, so the number can be trusted.
              hint={[
                ...(data.completedWithDueDate
                  ? []
                  : ["Nothing to rate: no completed task with a due date here — that's not a low score."]),
                `On time = completed at or before the due date the task had when it was completed${data.timeZone ? ` (times in ${data.timeZone})` : ""}. Completed tasks without a due date then aren't counted either way.`,
              ]}
            />
            <Stat
              label="Awaiting review"
              value={String(data.awaitingInternalReview + data.awaitingClientReview)}
              detail={`${data.awaitingInternalReview} internal + ${data.awaitingClientReview} client`}
            />
            <Stat
              label="Overdue"
              value={String(data.overdue)}
              hint="Open tasks past their due date."
              tone={data.overdue > 0 ? "warn" : undefined}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card className="flex flex-col gap-4 p-5">
              <h2 className="font-heading text-lg font-semibold">Pipeline health</h2>
              {data.tasks === 0 ? (
                <p className="text-sm text-muted-foreground">No tasks match these filters.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {STAGES.map((stage) => {
                    const count = data.pipeline[stage.key] ?? 0
                    return (
                      <li key={stage.key} className="grid grid-cols-[10rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
                        <span className="text-muted-foreground">{stage.label}</span>
                        <span className="h-2 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn("block h-full rounded-full", stage.key === "overdue" ? "bg-destructive/70" : "bg-primary")}
                            style={{ width: `${(count / data.tasks) * 100}%` }}
                          />
                        </span>
                        <span className="text-right tabular-nums">{count}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>

            <Card className="flex flex-col gap-4 p-5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <h2 className="font-heading text-lg font-semibold">Open work per person</h2>
                  {/* VX-E17: capacity (hours against estimates) isn't available — said in the tip, the counts stay. */}
                  <HelpTip
                    topic="Open work per person"
                    content="Team capacity isn't available — tasks carry no hour estimates. These are open task counts."
                  />
                </div>
                <span className="text-xs text-muted-foreground">Task counts</span>
              </div>
              {data.team.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nobody has tasks in this view.</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {data.team.map((m) => {
                    const busiest = Math.max(1, ...data.team.map((t) => t.open))
                    return (
                      <li key={m.userId} className="flex items-center gap-3">
                        <Avatar size="sm">
                          {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt="" />}
                          <AvatarFallback>{getInitials(m.name)}</AvatarFallback>
                        </Avatar>
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="truncate font-medium">{m.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                              {m.open} open{m.overdue ? ` · ${m.overdue} overdue` : ""} · {m.completed} done
                            </span>
                          </div>
                          <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <span className="block h-full rounded-full bg-primary" style={{ width: `${(m.open / busiest) * 100}%` }} />
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              {data.unassignedOpen > 0 && (
                <p className="text-xs text-muted-foreground">
                  {data.unassignedOpen} open {data.unassignedOpen === 1 ? "task has" : "tasks have"} nobody on it.
                </p>
              )}
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary px-5 py-4 text-secondary-foreground">
            <div className="flex items-center gap-1.5">
              <p className="font-heading text-base font-semibold">Review your production flow</p>
              <HelpTip
                topic="Review your production flow"
                content="Use the filters to find delayed work and deliverables waiting for a review — then open them from the project board."
              />
            </div>
            {canSeeView(access, "WORKLOAD") && <Link
              href={clientId === undefined ? "/dashboard/team-performance" : `/dashboard/projects/${clientId}?view=workload${projectFolderId ? `&folder=${encodeURIComponent(projectFolderId)}` : ""}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted"
              title={hasFeature("ANALYTICS") ? undefined : "Team performance is part of a higher plan"}
            >
              {hasFeature("ANALYTICS") ? <Gauge className="size-4" /> : <Lock className="size-4" />}
              Workload
            </Link>}
          </div>
        </>
      )}
    </div>
  )
}

function FilterSelect({
  label,
  items,
  value,
  width,
  onChange,
}: {
  label: string
  items: { value: string; label: string }[]
  value: string
  width: string
  onChange: (value: string) => void
}) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v as string)}>
      <SelectTrigger className={cn("h-9", width)} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Stat({
  label,
  value,
  detail,
  tone,
  hint,
}: {
  label: string
  value: string
  /** Figures or a state under the value — never a description (that goes in `hint`). */
  detail?: string
  tone?: "warn"
  /** What the figure is and how it is worked out, behind a (?) after the label. An array is read as paragraphs. */
  hint?: string | string[]
}) {
  return (
    <Card className="flex flex-col gap-1.5 p-4">
      <div className="flex items-center gap-1.5">
        <span className="text-sm text-muted-foreground">{label}</span>
        {hint && <HelpTip topic={label} content={hint} />}
      </div>
      <span className={cn("font-heading text-3xl font-semibold tabular-nums", tone === "warn" && "text-destructive")}>{value}</span>
      {detail && <span className="text-[11px] text-muted-foreground">{detail}</span>}
    </Card>
  )
}
