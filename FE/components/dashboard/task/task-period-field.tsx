"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { setTaskPayrollPeriod } from "@/lib/api"
import type { PayrollPeriod, TaskResponse } from "@/lib/api"
import { refreshPayrollPeriods, usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import PeriodSelect, { PeriodStatusBadge } from "@/components/dashboard/payroll/period-select"

/** A task without a period — paid in none until an admin gives it one (it shows under "Tasks without a period"). */
export const NO_PERIOD_HINT = "Not in a payroll period yet, so it isn't paid in any. Pick an open period."

/** The task's period is LOCKED: its pay is snapshotted, so the task stays until the period's bonuses are reverted. */
export const LOCKED_PERIOD_HINT = "This period is locked, so the task stays in it. Revert the period's bonuses to move it."

/**
 * The task's period is CLOSED: for good. Round D: a task the closed period's snapshot didn't pay (e.g. kept at Close as
 * completed without an editor, then reworked) may still move to an open period to be paid there; one it paid stays (1604).
 */
export const CLOSED_PERIOD_HINT =
  "This period is closed. A task it already paid stays in it; a task it didn't pay can move to an open period."

/** Only OPEN periods take a task — plus the task's own period, so the picker can show it. */
function pickable(current: string | null) {
  return (period: PayrollPeriod) => period.status === "OPEN" || period.id === current
}

/**
 * Payroll period round C — the task's payroll Period on its detail, next to the Manager (plan §2.2). Workspace owners and
 * admins move it between OPEN periods through the task's update call (`setTaskPayrollPeriod`, one version step); a task
 * in a LOCKED period stays put (so does one a CLOSED period paid — the server says 1604), and a period is never cleared.
 * A task on a client invoice moves like any other — the invoice keeps its own period (round E, owner Q1=B). Everyone else
 * reads the name and status.
 */
export default function TaskPeriodField({
  task,
  canEdit,
  canCreatePeriod = false,
  onTaskSaved,
}: {
  task: TaskResponse
  /** Workspace OWNER/ADMIN — the only ones the server lets change it (1126 otherwise). */
  canEdit: boolean
  /**
   * Offer "Create period" in the list — creating one is PAYROLL-WRITE (workspace and team admin, `canWritePayroll`),
   * a stricter rule than moving the task.
   */
  canCreatePeriod?: boolean
  /** The task as the update returned it — the page keeps its copy (and version) current. */
  onTaskSaved: (task: TaskResponse) => void
}) {
  const periods = usePayrollPeriods(task.workspaceId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const periodId = task.payrollPeriodId ?? null
  const current = periodId ? periods.findPeriod(periodId) : undefined
  // A task of a LOCKED period can't leave it (1604) — read-only with the reason. Round D: a CLOSED period lets go of a task its
  // snapshot didn't pay, so admins may try; the server refuses (1604) a task the period paid.
  const stuck = current !== undefined && current.status === "LOCKED"
  const closed = current !== undefined && current.status === "CLOSED"

  async function change(next: string) {
    if (saving || next === periodId) return
    setSaving(true)
    setError(null)
    try {
      const { data } = await setTaskPayrollPeriod(task.id, next, task.version)
      onTaskSaved(data)
      // Both periods' task counts changed.
      void refreshPayrollPeriods(task.workspaceId)
    } catch (err) {
      setError(payrollErrorMessage(err, "taskPeriod", "Couldn't change the period. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  const readOnlyValue = !periodId ? (
    <span className="text-foreground">No period</span>
  ) : current ? (
    <span className="flex min-w-0 items-center gap-1.5 text-foreground">
      <span className="truncate">{current.name}</span>
      <span className="sr-only">, </span>
      <PeriodStatusBadge status={current.status} />
    </span>
  ) : periods.loading ? (
    <span className="text-muted-foreground">Loading…</span>
  ) : (
    <span className="text-muted-foreground">Unknown period</span>
  )

  return (
    <section aria-label="Period" className="flex flex-col gap-1.5">
      <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Period</h4>
      {canEdit && !stuck ? (
        <fieldset disabled={saving} className="min-w-0">
          <PeriodSelect
            workspaceId={task.workspaceId}
            value={periodId}
            onValueChange={(next) => void change(next)}
            include={pickable(periodId)}
            canCreate={canCreatePeriod}
            placeholder="No period"
            ariaLabel="Payroll period"
            disabled={saving}
            triggerClassName="h-9 w-full"
            className="w-full"
          />
        </fieldset>
      ) : (
        <p className="flex min-w-0 items-center">{readOnlyValue}</p>
      )}
      {saving ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          <Loader2 aria-hidden="true" className="size-3 animate-spin" />
          Saving…
        </p>
      ) : error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : stuck && canEdit ? (
        <p className="text-xs text-muted-foreground">{LOCKED_PERIOD_HINT}</p>
      ) : closed && canEdit ? (
        <p className="text-xs text-muted-foreground">{CLOSED_PERIOD_HINT}</p>
      ) : !periodId && canEdit && periods.loaded && periods.periods.length > 0 ? (
        <p className="text-xs text-muted-foreground">{NO_PERIOD_HINT}</p>
      ) : null}
    </section>
  )
}
