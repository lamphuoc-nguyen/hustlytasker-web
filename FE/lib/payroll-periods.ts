import type { PayrollPeriod, PayrollPeriodStatus } from "@/lib/api"

/** The UI words for a period's status — "October 2026 · Open". */
export const PERIOD_STATUS_LABELS: Readonly<Record<PayrollPeriodStatus, string>> = {
  OPEN: "Open",
  LOCKED: "Locked",
  CLOSED: "Closed",
}

/** "Open" / "Locked" / "Closed" (an unknown status shows as it came). */
export function periodStatusLabel(status: PayrollPeriodStatus | string | null | undefined): string {
  if (!status) return ""
  return PERIOD_STATUS_LABELS[status as PayrollPeriodStatus] ?? status
}

/** "October 2026 · Open" — the plan's wording for a period in a list. */
export function periodLabel(period: Pick<PayrollPeriod, "name" | "status">): string {
  return `${period.name} · ${periodStatusLabel(period.status)}`
}

/** The OPEN periods, newest first (the list's own order). Only these take tasks and adjustments. */
export function openPeriodsOf(periods: readonly PayrollPeriod[]): PayrollPeriod[] {
  return periods.filter((p) => p.status === "OPEN")
}

/**
 * The period a report shows by default — the server's own rule for an absent `periodId` (contract "Round B"): the
 * newest OPEN period, else the newest one, else null = the whole workspace. It differs from the list's
 * `defaultPeriodId` (newest OPEN only — the default of new tasks) when no period is open.
 */
export function reportDefaultPeriodId(periods: readonly PayrollPeriod[]): string | null {
  return (periods.find((p) => p.status === "OPEN") ?? periods[0])?.id ?? null
}
