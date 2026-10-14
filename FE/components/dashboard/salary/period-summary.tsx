import { History, Info } from "lucide-react"

import type { PayrollPeriodDetail } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { formatDay } from "@/components/dashboard/salary/salary-format"

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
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
        />
      </div>
      <p role="note" className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {periodStateText(detail)}
      </p>
      {detail.reconstructed && (
        <p
          role="note"
          className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300"
        >
          <History className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          This period was locked before payroll periods existed, so its snapshot was rebuilt from the tasks&apos;
          values at the time of the update. Check the figures before paying.
        </p>
      )}
      {/* The drawing's footnote, as it applies here: nothing on this page is automatic. */}
      <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
        Base salary is the value of the editor&apos;s completed tasks in this period, plus any adjustments. Finishing a
        task never records a payment on its own: a payment exists only once you record it here, and can be reverted.
        {foreign &&
          (detail.ratesLive === false
            ? " Foreign-currency figures are estimates at the fallback exchange rates."
            : " Foreign-currency figures are estimates at today's rate; a payment converts at the rate of its own day.")}
      </p>
    </div>
  )
}
