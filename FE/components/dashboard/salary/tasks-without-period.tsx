"use client"

import { useId, useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, ChevronDown } from "lucide-react"

import { bulkSetTaskPeriod } from "@/lib/api"
import type { PayrollTaskWithoutPeriod, TaskBulkResultResponse } from "@/lib/api"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"
import { formatMoney } from "@/lib/currency"
import { payrollCodeMessage, payrollErrorMessage } from "@/lib/payroll-errors"
import { useClientTreeIfAny } from "@/lib/hooks/use-client-tree"
import { refreshPayrollPeriods, usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/reui/badge"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { formatDay } from "@/components/dashboard/salary/salary-format"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { toast } from "@/components/ui/toast"

/** The bulk route's limit per call. */
const BULK_MAX = 200

function statusText(status: string): string {
  return isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : "Unknown status"
}

/**
 * "Tasks without a period" (plan §2.3): tasks no payroll period holds — imported, made by AI, or created while no period
 * was open — so they're neither paid nor billed by period. Shown as a warning at the top of the Salary page; admins
 * pick some (or all) and assign them to an open period in one go.
 */
export default function TasksWithoutPeriod({
  workspaceId,
  count,
  tasks,
  canWrite,
  onAssigned,
}: {
  workspaceId: string
  /** All of them (the list holds the first 200). */
  count: number
  tasks: PayrollTaskWithoutPeriod[]
  canWrite: boolean
  /** Some tasks moved: read the page again. */
  onAssigned: () => Promise<void> | void
}) {
  const list = usePayrollPeriods(workspaceId)
  // QA S5 (BUG-S5-005): a row used to be the task's title and nothing about where it lives, so two tasks of the same
  // name from different brands read identically — and this is the one place a task is assigned a period in bulk. The
  // tree is already loaded for the whole dashboard; where it isn't (a test rendering this panel alone), the line is
  // simply left out.
  const tree = useClientTreeIfAny()
  const place = (clientId: number | null) => {
    if (clientId == null) return null
    const project = tree?.byId.get(clientId)
    if (!project) return null
    const brand = project.parentId == null ? null : tree?.byId.get(project.parentId)
    return brand ? `${brand.name} › ${project.name}` : project.name
  }
  const [open, setOpen] = useState(true)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [picked, setPicked] = useState<string | null>(null)
  const [assigning, setAssigning] = useState(false)
  const ids = useId()
  const listId = `${ids}-list`
  const targetId = `${ids}-target`

  // A selection only counts for tasks still listed.
  const chosen = useMemo(() => tasks.filter((t) => selected.has(t.id)), [tasks, selected])
  const allChosen = tasks.length > 0 && chosen.length === tasks.length
  const isOpenPeriod = (id: string | null | undefined) => list.findPeriod(id)?.status === "OPEN"
  const target = picked !== null && isOpenPeriod(picked) ? picked : isOpenPeriod(list.defaultPeriodId) ? list.defaultPeriodId : null
  const targetName = list.findPeriod(target)?.name ?? "the period"

  if (count <= 0) return null

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function assign() {
    if (!target || chosen.length === 0 || assigning) return
    setAssigning(true)
    const results: TaskBulkResultResponse["results"] = []
    let failure: unknown = null
    try {
      for (let i = 0; i < chosen.length; i += BULK_MAX) {
        const batch = chosen.slice(i, i + BULK_MAX)
        const { data } = await bulkSetTaskPeriod(workspaceId, {
          items: batch.map((t) => ({ taskId: t.id, version: t.version })),
          payrollPeriodId: target,
        })
        results.push(...data.results)
      }
    } catch (err) {
      failure = err
    }
    const moved = results.filter((r) => r.ok).length
    const failed = results.filter((r) => !r.ok)
    if (failure !== null && moved === 0) {
      toast.add({
        type: "error",
        title: "Couldn't assign the period",
        description: payrollErrorMessage(failure, "taskPeriod", "Please try again."),
      })
    } else if (failed.length === 0 && failure === null) {
      toast.add({
        type: "success",
        title: `${moved} ${moved === 1 ? "task" : "tasks"} moved to ${targetName}`,
      })
    } else {
      toast.add({
        type: "error",
        title: moved > 0 ? `Moved ${moved} of ${chosen.length} tasks` : "Couldn't assign the period",
        description: failed[0]
          ? payrollCodeMessage(failed[0].code, "taskPeriod", "Some tasks couldn't be moved. Reload and try again.")
          : payrollErrorMessage(failure, "taskPeriod", "Some tasks couldn't be moved. Reload and try again."),
      })
    }
    // Keep only what still needs a period selected (the failed ones, and any batch never sent), so a retry takes
    // just those.
    const movedIds = new Set(results.filter((r) => r.ok).map((r) => r.taskId))
    setSelected(new Set(chosen.filter((t) => !movedIds.has(t.id)).map((t) => t.id)))
    setAssigning(false)
    if (moved > 0) void refreshPayrollPeriods(workspaceId)
    // Read the list again after a failed row too: its tasks may have changed since the page was read (1128), and a
    // retry must send their new versions.
    if (moved > 0 || failed.length > 0) await onAssigned()
  }

  return (
    <section
      aria-labelledby={`${ids}-title`}
      className="overflow-hidden rounded-xl border border-amber-500/30 bg-amber-500/5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id={`${ids}-title`} className="flex items-center gap-2 text-sm font-semibold text-foreground">
              Tasks without a period
              <Badge variant="warning-light" size="sm" radius="full">
                {count}
              </Badge>
            </h2>
            <p className="text-xs text-muted-foreground">
              They aren&apos;t in any payroll period, so they&apos;re not paid or billed by period until they get one.
              {count > tasks.length ? ` Showing the first ${tasks.length}.` : ""}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Hide" : "Review"}
          <ChevronDown aria-hidden="true" className={cn("transition-transform", !open && "-rotate-90")} />
        </Button>
      </div>

      {open && (
        <div id={listId} className="border-t border-amber-500/20 bg-card">
          {canWrite && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`${ids}-all`}
                  checked={allChosen}
                  indeterminate={chosen.length > 0 && !allChosen}
                  onCheckedChange={(on) => setSelected(on === true ? new Set(tasks.map((t) => t.id)) : new Set())}
                  disabled={assigning}
                />
                <label htmlFor={`${ids}-all`} className="text-sm text-foreground">
                  {chosen.length > 0 ? `${chosen.length} selected` : `Select all ${tasks.length}`}
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                <label htmlFor={targetId} className="text-sm text-muted-foreground">
                  Assign to
                </label>
                <PeriodSelect
                  id={targetId}
                  workspaceId={workspaceId}
                  value={target}
                  onValueChange={setPicked}
                  include={(p) => p.status === "OPEN"}
                  canCreate
                  size="sm"
                  placeholder="Select an open period"
                  disabled={assigning}
                />
                {/* Outline (D12): the Salary page keeps its one lime fill for the period step. */}
                <Button variant="outline" size="sm" onClick={assign} disabled={!target || chosen.length === 0 || assigning}>
                  {assigning ? "Assigning..." : "Assign period"}
                </Button>
              </div>
            </div>
          )}
          <ul className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto">
            {tasks.map((task) => {
              const checkboxId = `${ids}-task-${task.id}`
              const done = formatDay(task.completedAt)
              return (
                <li key={task.id} className="flex items-start gap-2.5 px-4 py-2.5">
                  {canWrite && (
                    <Checkbox
                      id={checkboxId}
                      checked={selected.has(task.id)}
                      onCheckedChange={(on) => toggle(task.id, on === true)}
                      disabled={assigning}
                      aria-label={`Select ${task.title || "untitled task"}`}
                      className="mt-0.5"
                    />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Link
                      href={`/dashboard/tasks/${encodeURIComponent(task.id)}/review`}
                      className="truncate text-sm font-medium text-foreground hover:text-primary-ink hover:underline"
                    >
                      {task.title || "Untitled task"}
                    </Link>
                    {place(task.clientId) && (
                      <span className="truncate text-xs text-muted-foreground">{place(task.clientId)}</span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {[statusText(task.status), task.assigneeName ?? "No editor", done ? `Completed ${done}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  <span className="shrink-0 text-sm tabular-nums text-foreground">{formatMoney(task.value, "VND")}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
