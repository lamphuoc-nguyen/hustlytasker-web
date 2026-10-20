import { History, Info } from "lucide-react"

import type { PayrollPeriodDetail } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { formatDay } from "@/components/dashboard/salary/salary-format"
import { HelpTip } from "@/components/ui/help-tip"

/** What base salary is — the "Base salaries" tip. */
export const BASE_SALARY_NOTE =
  "Base salary is the value of the editor's completed tasks in this period, plus any adjustments."
/** That nothing here is automatic — the "Payments recorded" tip. */
export const PAYMENTS_NOTE =
  "Finishing a task never records a payment on its own: a payment exists only once you record it here, and can be reverted."
/** Why a reconstructed period is flagged — the tip of its warning. */
export const RECONSTRUCTED_NOTE =
  "This period was locked before payroll periods existed, so its snapshot was rebuilt from the tasks' values at the time of the update."

function Figure({ label, value, note, tip }: { label: string; value: string; note: string; tip?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-1.5">
        <p className="text-xs text-muted-foreground">{label}</p>
        {tip && <HelpTip topic={label} content={tip} />}
      </div>
      <p className="font-heading text-xl font-bold tabular-nums text-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

/** What the period's state means for the page, in one sentence. */
export function periodStateText(detail: PayrollPeriodDetail): string {
  const { period, totals } = detail
  if (period.status === "OPEN") {
    return "Live figures from this period's tasks. Calculate bonuses to lock the period before recording payments."
  }
  if (period.status === "LOCKED") {
    const since = formatDay(period.lockedAt)
    return `Locked${since ? ` since ${since}` : ""}: the figures come from the snapshot taken then. Record each editor's payment, then close the period.${
      totals.paidCount > 0 ? " To revert the bonuses, revert every payment first." : ""
    }`
  }
  const closed = formatDay(period.closedAt)
  return `Closed${closed ? ` on ${closed}` : ""} for good. Late payments can still be recorded or reverted.`
}

/** VX-PAYROLL's three figures (base salaries, bonuses, payments recorded) and what the period's state allows. */
export default function PeriodSummary({ detail }: { detail: PayrollPeriodDetail }) {
  const { period, totals } = detail
  const foreign = detail.editors.some((e) => e.payoutCurrency && e.payoutCurrency !== "VND")
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Figure
          label="Base salaries"
          value={formatMoney(totals.base, "VND")}
          note={`${totals.editorCount} ${totals.editorCount === 1 ? "editor" : "editors"} in this period`}
          tip={BASE_SALARY_NOTE}
        />
        <Figure
          label="Bonuses"
          value={formatMoney(totals.bonus, "VND")}
          note={period.status === "OPEN" ? "Not calculated yet" : "Calculated when the period was locked"}
        />
        <Figure
          label="Payments recorded"
          value={formatMoney(totals.paid, "VND")}
          note={`${totals.paidCount} paid · ${totals.unpaidCount} unpaid`}
          tip={PAYMENTS_NOTE}
        />
      </div>
      <p role="note" className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {periodStateText(detail)}
      </p>
      {detail.reconstructed && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300"
        >
          <History className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {/* The warning stays in view; why it was rebuilt waits behind the (?). */}
          <span className="flex items-center gap-1.5">
            <span>Snapshot rebuilt — check the figures before paying.</span>
            <HelpTip topic="the rebuilt snapshot" content={RECONSTRUCTED_NOTE} />
          </span>
        </div>
      )}
      {/* The drawing's footnote moved into the Base salaries / Payments recorded tips; the rate caveat stays a state. */}
      {foreign && (
        <div className="flex items-center gap-1.5 px-1">
          <p className="text-xs text-muted-foreground">
            {detail.ratesLive === false
              ? "Foreign-currency figures are estimates at the fallback exchange rates."
              : "Foreign-currency figures are estimates at today's rate."}
          </p>
          {detail.ratesLive !== false && (
            <HelpTip topic="the exchange rate" content="A payment converts at the rate of its own day." />
          )}
        </div>
      )}
    </div>
  )
}
