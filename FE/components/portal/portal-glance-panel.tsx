"use client"

import { usePortal } from "@/lib/hooks/use-portal"
import { formatPortalMoney } from "@/lib/portal-format"

/**
 * The at-a-glance column: three task counts and two money totals, all derived
 * from the snapshot the portal already has. Nothing here is fetched.
 *
 * The three task buckets are cut by status rather than by `needsYourAction`,
 * so every task lands in exactly one row and the three always sum to the
 * total. A task the client is waiting on is `AWAITING_REVIEW`; one they sent
 * back is `CHANGES_REQUESTED`, which counts as in production because the work
 * is with the team again, not with them.
 */
export default function PortalGlancePanel() {
  const { tasks, invoices } = usePortal()

  const inProduction = tasks.filter(
    (task) => task.status === "IN_PROGRESS" || task.status === "CHANGES_REQUESTED"
  ).length
  const awaitingYou = tasks.filter((task) => task.status === "AWAITING_REVIEW").length
  const delivered = tasks.filter(
    (task) => task.status === "APPROVED" || task.status === "CLOSED"
  ).length

  const paid = sumByCurrency(invoices.filter((invoice) => invoice.status === "PAID"))
  const outstanding = sumByCurrency(
    invoices.filter((invoice) => invoice.status !== "PAID" && invoice.status !== "VOID")
  )

  return (
    <section className="flex flex-col">
      <h2 className="pb-1 text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        All periods at a glance
      </h2>
      <dl className="flex flex-col">
        <GlanceRow label="In production" value={inProduction} />
        <GlanceRow label="Awaiting you" value={awaitingYou} />
        <GlanceRow label="Delivered" value={delivered} />
        <GlanceRow label="Paid" value={paid} />
        <GlanceRow label="Outstanding" value={outstanding} />
      </dl>
    </section>
  )
}

function GlanceRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-2.5">
      <dt className="text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="text-sm font-semibold text-foreground">{value}</dd>
    </div>
  )
}

/**
 * Invoices carry their own currency, so totalling them into one number would
 * be wrong the moment a client is billed in two. Each currency is summed
 * separately and shown side by side; with no invoices at all there's no
 * currency to name, so this shows a dash rather than inventing a "$0".
 */
function sumByCurrency(invoices: { totalDue: number; currency: string | null }[]): string {
  if (invoices.length === 0) return "—"

  const totals = new Map<string | null, number>()
  for (const invoice of invoices) {
    totals.set(invoice.currency, (totals.get(invoice.currency) ?? 0) + invoice.totalDue)
  }

  return [...totals.entries()]
    .map(([currency, total]) => formatPortalMoney(total, currency))
    .join(" · ")
}
