"use client"

import { Plus, Trash2 } from "lucide-react"

import type { PayrollPeriodEditorRow, PayrollPeriodItem, PayrollPeriodStatus, PayrollResponse } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { Badge } from "@/components/reui/badge"
import {
  breakdownPath,
  editorName,
  formatDay,
  paidOutText,
} from "@/components/dashboard/salary/salary-format"
import { Button } from "@/components/ui/button"

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h4>
}

/** One recorded payment: what was paid, any base change and its reason, and — once reverted — who, when and why. */
function PaymentLine({ payment, nameOf }: { payment: PayrollResponse; nameOf: (userId: string | null) => string }) {
  const reverted = payment.status === "REVERTED"
  const paidAt = formatDay(payment.paidAt ?? payment.createdAt)
  const overridden =
    payment.computedBase != null && payment.baseOverrideReason && payment.computedBase !== payment.baseSalary
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border bg-background px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          {reverted ? (
            <Badge variant="destructive-light" size="sm" radius="full">
              Reverted
            </Badge>
          ) : (
            <Badge variant="success-light" size="sm" radius="full">
              Paid
            </Badge>
          )}
          <span className={reverted ? "text-muted-foreground line-through tabular-nums" : "font-medium tabular-nums"}>
            {formatMoney(payment.totalAmount, "VND")}
          </span>
        </span>
        <span className="text-xs text-muted-foreground">{paidAt ? `Paid ${paidAt}` : null}</span>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        Base {formatMoney(payment.baseSalary, "VND")} + bonus {formatMoney(payment.bonus, "VND")}
        {payment.payoutCurrency && payment.payoutCurrency !== "VND" ? ` · paid ${paidOutText(payment)}` : ""}
      </p>
      {overridden && payment.computedBase != null && (
        <p className="text-xs text-foreground">
          Base changed from {formatMoney(payment.computedBase, "VND")} to {formatMoney(payment.baseSalary, "VND")}:{" "}
          <span className="text-muted-foreground">{payment.baseOverrideReason}</span>
        </p>
      )}
      {reverted && (
        <p className="text-xs text-foreground">
          Reverted by {nameOf(payment.revertedById)}
          {payment.revertedAt ? ` on ${formatDay(payment.revertedAt)}` : ""}
          {payment.revertReason ? (
            <>
              : <span className="text-muted-foreground">{payment.revertReason}</span>
            </>
          ) : null}
        </p>
      )}
    </li>
  )
}

/**
 * An editor's row opened up: their pay per Brand › Project › Sub-folder, their adjustments in this period, and every
 * payment recorded for it (reverted ones stay, with who, when and why).
 */
export default function EditorBreakdown({
  row,
  periodStatus,
  canWrite,
  nameOf,
  onAddAdjustment,
  onRemoveAdjustment,
}: {
  row: PayrollPeriodEditorRow
  periodStatus: PayrollPeriodStatus
  canWrite: boolean
  /** A user id as a name ("an Owner or Supervisor" when unknown). */
  nameOf: (userId: string | null) => string
  onAddAdjustment: (row: PayrollPeriodEditorRow) => void
  onRemoveAdjustment: (row: PayrollPeriodEditorRow, item: PayrollPeriodItem) => void
}) {
  const name = editorName(row)
  return (
    // Held to the table's visible width (the card body is the container) and pinned left, so the breakdown reads
    // without scrolling the table sideways; two columns once the card itself is wide enough.
    <div className="sticky left-0 grid w-[100cqw] gap-5 bg-muted/20 px-4 py-4 text-sm @2xl/payroll:grid-cols-2">
      <h3 className="sr-only">{name}&apos;s pay in detail</h3>
      <section className="flex flex-col gap-2">
        <SectionTitle>Pay by folder</SectionTitle>
        {row.breakdown.length === 0 ? (
          <p className="text-xs text-muted-foreground">No completed task in this period.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background">
            {row.breakdown.map((line, index) => (
              <li
                key={`${line.brandName ?? ""}|${line.projectName ?? ""}|${line.projectFolderId ?? ""}|${index}`}
                className="flex items-start justify-between gap-3 px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="block break-words text-foreground">{breakdownPath(line)}</span>
                  <span className="text-xs text-muted-foreground">
                    {line.taskCount} {line.taskCount === 1 ? "task" : "tasks"}
                  </span>
                </span>
                <span className="shrink-0 font-medium tabular-nums text-foreground">
                  {formatMoney(line.totalVnd, "VND")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <SectionTitle>Adjustments</SectionTitle>
            {canWrite && (
              <Button variant="outline" size="xs" className="gap-1" onClick={() => onAddAdjustment(row)}>
                <Plus aria-hidden="true" />
                Add adjustment
              </Button>
            )}
          </div>
          {row.adjustments.length === 0 ? (
            <p className="text-xs text-muted-foreground">No adjustment in this period.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {row.adjustments.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block break-words text-foreground">{item.reason ?? "Adjustment"}</span>
                    <span className="text-xs text-muted-foreground">
                      {[item.title, formatDay(item.createdAt)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="font-medium tabular-nums text-foreground">{formatMoney(item.valueVnd, "VND")}</span>
                    {canWrite && periodStatus === "OPEN" && (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Remove adjustment: ${item.reason ?? formatMoney(item.valueVnd, "VND")}`}
                        onClick={() => onRemoveAdjustment(row, item)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <SectionTitle>Payments</SectionTitle>
          {row.legacyPaidBaseDelta != null && row.legacyPaidBaseDelta !== 0 && (
            <p role="note" className="text-xs text-amber-700 dark:text-amber-400">
              This payment was recorded before payroll periods. The snapshot holds{" "}
              {formatMoney(Math.abs(row.legacyPaidBaseDelta), "VND")} {row.legacyPaidBaseDelta > 0 ? "more" : "less"}{" "}
              than its base. The payment itself doesn&apos;t change.
            </p>
          )}
          {row.payments.length === 0 ? (
            <p className="text-xs text-muted-foreground">No payment recorded for this period yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {row.payments.map((payment) => (
                <PaymentLine key={payment.id} payment={payment} nameOf={nameOf} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
