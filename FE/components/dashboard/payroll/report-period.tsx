"use client"

import { useState } from "react"

import { PAYROLL_PERIOD_ALL } from "@/lib/api"
import type { PayrollReportPeriod, ReportPeriodScope } from "@/lib/api"
import { usePayrollPeriods, type PayrollPeriodsState } from "@/lib/hooks/use-payroll-periods"
import { periodStatusLabel } from "@/lib/payroll-periods"
import PeriodSelect from "@/components/dashboard/payroll/period-select"

/**
 * Payroll period round C — the period a report covers (contract "Round B", kb-final-report §9.4). Every report takes an
 * optional `periodId`: a period id, or "all" (the whole workspace). Absent = the server's default: the newest OPEN
 * period, else the newest one, else (no period at all) the whole workspace — `reportDefaultPeriodId` of the list.
 */

/** "October 2026 · Open", "All periods", or "Whole workspace (no payroll period yet)". */
export function reportScopeLabel(scope: ReportPeriodScope): string {
  if (!scope.periodId) return scope.periodDefaulted ? "Whole workspace (no payroll period yet)" : "All periods"
  const status = periodStatusLabel(scope.periodStatus)
  return status ? `${scope.periodName ?? "Unknown period"} · ${status}` : (scope.periodName ?? "Unknown period")
}

/** The scope a report covers, from the period list: `picked` ("all" / an id), else the default rule. Null = not known yet. */
export function reportScopeFromList(
  picked: PayrollReportPeriod | null,
  periods: Pick<PayrollPeriodsState, "loaded" | "reportDefaultPeriodId" | "findPeriod">,
): ReportPeriodScope | null {
  if (picked === PAYROLL_PERIOD_ALL) {
    return { periodId: null, periodName: null, periodStatus: null, periodDefaulted: false }
  }
  const id = picked ?? (periods.loaded ? periods.reportDefaultPeriodId : undefined)
  if (id === undefined) return null
  if (id === null) return { periodId: null, periodName: null, periodStatus: null, periodDefaulted: true }
  const period = periods.findPeriod(id)
  return {
    periodId: id,
    periodName: period?.name ?? null,
    periodStatus: period?.status ?? null,
    periodDefaulted: picked === null,
  }
}

export interface ReportPeriodState {
  periods: PayrollPeriodsState
  /** What the viewer picked ("all" or an id); null = the default. */
  picked: PayrollReportPeriod | null
  /** What to send to a report route: the pick, or nothing (the server applies the default rule). */
  query: PayrollReportPeriod | undefined
  /**
   * The scope for a report the page works out itself (e.g. from the task list): the pick, else the default from the
   * period list ("all" when the workspace has no period, or when the list can't be read). Null while it is read.
   */
  effective: PayrollReportPeriod | null
  /** What the picker shows: the pick, else the default once the list is in. */
  shown: string | null
  /** The covered period as the list describes it (null until known). */
  scope: ReportPeriodScope | null
  pick: (value: string) => void
}

/** A report page's period choice, per workspace (switching workspace goes back to the default). */
export function useReportPeriod(workspaceId: string | null | undefined): ReportPeriodState {
  const periods = usePayrollPeriods(workspaceId)
  const [choice, setChoice] = useState<{ workspaceId: string; value: PayrollReportPeriod } | null>(null)
  const picked = choice && workspaceId && choice.workspaceId === workspaceId ? choice.value : null
  const defaultValue = periods.loaded ? (periods.reportDefaultPeriodId ?? PAYROLL_PERIOD_ALL) : null
  return {
    periods,
    picked,
    query: picked ?? undefined,
    effective: picked ?? defaultValue ?? (periods.error ? PAYROLL_PERIOD_ALL : null),
    shown: picked ?? defaultValue,
    scope: reportScopeFromList(picked, periods),
    pick: (value) => {
      if (workspaceId) setChoice({ workspaceId, value })
    },
  }
}

/** The report's period picker: "All periods" first, then every period (any status) with its status. */
export function ReportPeriodPicker({
  workspaceId,
  state,
  className,
  triggerClassName,
}: {
  workspaceId: string | null | undefined
  state: ReportPeriodState
  className?: string
  triggerClassName?: string
}) {
  return (
    <PeriodSelect
      workspaceId={workspaceId}
      value={state.shown}
      onValueChange={state.pick}
      allPeriodsOption
      ariaLabel="Report period"
      placeholder="Default period"
      className={className}
      triggerClassName={triggerClassName}
    />
  )
}

/** "Showing October 2026 · Open" — which period the figures cover, said in words. */
export function ReportScopeNote({ scope, className }: { scope: ReportPeriodScope | null; className?: string }) {
  if (!scope) return null
  return (
    <p className={className ?? "text-xs text-muted-foreground"} aria-live="polite">
      Showing {reportScopeLabel(scope)}
      {scope.periodId && scope.periodDefaulted ? " (default)" : ""}
    </p>
  )
}
