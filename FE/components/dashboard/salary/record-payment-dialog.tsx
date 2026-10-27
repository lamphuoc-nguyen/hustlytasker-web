"use client"

import { useId, useState } from "react"
import { UserX } from "lucide-react"

import {
  PAYROLL_ALREADY_PAID,
  PAYROLL_BASE_OVERRIDE_NEEDS_REASON,
  recordPayrollPayment,
} from "@/lib/api"
import type { PayrollPeriodEditorRow, RecordPayrollPaymentRequest } from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import { DONG_SYMBOL, formatMoney, groupDong, groupDongTyped, parseAmount } from "@/lib/currency"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { editorName, paidOutText, rateText } from "@/components/dashboard/salary/salary-format"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { toast } from "@/components/ui/toast"

/** The server's limit on a reason. */
export const PAYROLL_REASON_MAX = 1000

const TEXTAREA =
  "w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"

/**
 * VX-PAYROLL-CONFIRM — records one editor's payment for a locked or closed period. The base is the server's (the
 * editor's snapshot: tasks + adjustments); the admin may record another one, but then a reason is required and both
 * figures are kept (shown here side by side). The bonus is the Lock's. Foreign-currency editors are paid the dong
 * total converted at the payment-date rate — the server converts and stores the rate; the figure here is today's
 * estimate.
 */
export default function RecordPaymentDialog({
  workspaceId,
  periodId,
  periodName,
  row,
  onOpenChange,
  onRecorded,
}: {
  workspaceId: string
  periodId: string
  periodName: string
  /** The editor to pay; null = closed. */
  row: PayrollPeriodEditorRow | null
  onOpenChange: (open: boolean) => void
  /** A payment was recorded (or turned out to be recorded already): read the period again. */
  onRecorded: (userId: string) => Promise<void> | void
}) {
  // While the payment is being recorded, Escape or a click outside must not close the dialog: reopened, it could send
  // the same payment again.
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={row !== null} onOpenChange={(open) => (open || !busy) && onOpenChange(open)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md">
        {row && (
          <RecordPaymentForm
            key={row.userId}
            workspaceId={workspaceId}
            periodId={periodId}
            periodName={periodName}
            row={row}
            onOpenChange={onOpenChange}
            onRecorded={onRecorded}
            onBusyChange={setBusy}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RecordPaymentForm({
  workspaceId,
  periodId,
  periodName,
  row,
  onOpenChange,
  onRecorded,
  onBusyChange,
}: {
  workspaceId: string
  periodId: string
  periodName: string
  row: PayrollPeriodEditorRow
  onOpenChange: (open: boolean) => void
  onRecorded: (userId: string) => Promise<void> | void
  /** The request runs (true) or is over (false) — the dialog won't close meanwhile. */
  onBusyChange: (busy: boolean) => void
}) {
  const negative = row.base < 0
  const [overriding, setOverriding] = useState(negative)
  const [baseText, setBaseText] = useState(() => groupDong(String(Math.max(0, Math.round(row.base)))))
  const [reason, setReason] = useState("")
  const [baseError, setBaseError] = useState<string | null>(null)
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const ids = useId()
  const baseId = `${ids}-base`
  const reasonId = `${ids}-reason`
  const overrideId = `${ids}-override`

  const name = editorName(row)
  const parsedBase = overriding ? parseAmount(baseText, "VND") : row.base
  const changed = overriding && parsedBase !== null && parsedBase !== row.base
  const recordedBase = parsedBase ?? row.base
  // The server's figures (rounded there) unless another base is typed — then a preview worked out here.
  const total = changed ? recordedBase + row.bonusAmount : row.total
  const currency = row.payoutCurrency || "VND"
  const estimate =
    currency === "VND" || row.payoutRate <= 0
      ? null
      : changed
        ? Math.round((total / row.payoutRate) * 100) / 100
        : row.payoutAmount
  const rate = rateText(currency, row.payoutRate)

  function validate(): boolean {
    let ok = true
    setBaseError(null)
    setReasonError(null)
    if (overriding && parsedBase === null) {
      setBaseError("Enter the base as a whole number of dong, 0 or more.")
      ok = false
    }
    if (changed && !reason.trim()) {
      setReasonError("Add a reason for recording a different base.")
      ok = false
    }
    return ok
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (submitting || !validate()) return
    const payload: RecordPayrollPaymentRequest = { userId: row.userId }
    if (changed && parsedBase !== null) {
      payload.baseOverride = parsedBase
      payload.overrideReason = reason.trim()
    }
    setSubmitting(true)
    onBusyChange(true)
    setError(null)
    try {
      const { data } = await recordPayrollPayment(workspaceId, periodId, payload)
      onOpenChange(false)
      toast.add({
        type: "success",
        title: `Payment recorded for ${name}`,
        description: data.payoutCurrency && data.payoutCurrency !== "VND" ? `Paid ${paidOutText(data)}.` : undefined,
      })
      await onRecorded(row.userId)
    } catch (err) {
      const code = apiErrorCode(err)
      if (code === PAYROLL_ALREADY_PAID) {
        // Recorded meanwhile (another tab, a bulk run) with other figures: this form is stale. A recorded payment only
        // changes through Revert, so close it and show the stored one.
        onOpenChange(false)
        toast.add({
          type: "error",
          title: `${name} is already paid`,
          description: payrollErrorMessage(err, "recordPayment", "Please try again."),
        })
        void onRecorded(row.userId)
      } else if (code === PAYROLL_BASE_OVERRIDE_NEEDS_REASON) {
        setReasonError(payrollErrorMessage(err, "recordPayment", "Add a reason for recording a different base."))
      } else {
        setError(payrollErrorMessage(err, "recordPayment", "Couldn't record the payment. Please try again."))
      }
    } finally {
      setSubmitting(false)
      onBusyChange(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Record payment</DialogTitle>
        <DialogDescription>
          {name} · {periodName}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-3 text-sm">
        {!row.member && (
          <p
            role="note"
            className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
          >
            <UserX className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {name} is no longer a member of this folder, but is still paid for this period.
          </p>
        )}

        <div className="flex items-start justify-between gap-3 px-1">
          <span className="flex flex-col">
            <span className="text-muted-foreground">Base salary</span>
            <span className="text-xs text-muted-foreground">
              {row.taskCount} {row.taskCount === 1 ? "task" : "tasks"}
              {row.adjustmentTotal !== 0 && ` · adjustments ${formatMoney(row.adjustmentTotal, "VND")}`}
            </span>
          </span>
          <span className="flex flex-col items-end">
            <span className={changed ? "text-muted-foreground line-through tabular-nums" : "font-medium text-foreground tabular-nums"}>
              {formatMoney(row.base, "VND")}
            </span>
            {changed && parsedBase !== null && (
              <span className="font-medium text-foreground tabular-nums">{formatMoney(parsedBase, "VND")}</span>
            )}
          </span>
        </div>

        {negative && (
          <p role="note" className="px-1 text-xs text-destructive">
            The computed base is negative. Record a base of 0 or more, with a reason.
          </p>
        )}

        <div className="flex items-center gap-2.5 px-1">
          <Checkbox
            id={overrideId}
            checked={overriding}
            disabled={negative || submitting}
            onCheckedChange={(next) => {
              setOverriding(next === true)
              setBaseError(null)
              setReasonError(null)
            }}
          />
          <label htmlFor={overrideId} className="text-foreground">
            Record a different base
          </label>
          <HelpTip topic="Record a different base" content="Both the computed and the recorded base are kept." />
        </div>

        {overriding && (
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={baseId} className="text-xs font-medium text-foreground">
                Base to record (VND)
              </label>
              <div className="relative flex items-center">
                <input
                  id={baseId}
                  inputMode="numeric"
                  autoComplete="off"
                  value={baseText}
                  onChange={(e) => {
                    // QA S5 (BUG-S5-013): "abc" stays "abc" and gets the whole-number message, instead of emptying the
                    // field, reading back as 0 and leaving only "Add a reason" to complain about.
                    setBaseText(groupDongTyped(e.target.value))
                    setBaseError(null)
                  }}
                  disabled={submitting}
                  aria-invalid={baseError ? true : undefined}
                  aria-describedby={baseError ? `${baseId}-error` : undefined}
                  className="h-9 w-full rounded-lg border border-border bg-background pr-8 pl-3 text-right text-sm font-medium tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
                />
                <span aria-hidden="true" className="pointer-events-none absolute right-3 text-sm text-muted-foreground">
                  {DONG_SYMBOL}
                </span>
              </div>
              {baseError && (
                <p id={`${baseId}-error`} role="alert" className="text-xs text-destructive">
                  {baseError}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={reasonId} className="text-xs font-medium text-foreground">
                Reason for the change{changed ? "" : " (needed when the base differs)"}
              </label>
              <textarea
                id={reasonId}
                rows={2}
                maxLength={PAYROLL_REASON_MAX}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value)
                  setReasonError(null)
                }}
                disabled={submitting}
                required={changed}
                placeholder="e.g. One cut was redone for free"
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={reasonError ? `${reasonId}-error` : undefined}
                className={TEXTAREA}
              />
              {reasonError && (
                <p id={`${reasonId}-error`} role="alert" className="text-xs text-destructive">
                  {reasonError}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 px-1">
          <span className="text-muted-foreground">Bonus{row.bonus ? ` (Rank ${row.bonus.rank})` : ""}</span>
          <span className="font-medium text-foreground tabular-nums">{formatMoney(row.bonusAmount, "VND")}</span>
        </div>
        <div className="flex items-start justify-between gap-3 border-t border-border px-1 pt-3">
          <span className="text-muted-foreground">Total payment</span>
          <span className="flex flex-col items-end">
            <span className="font-semibold text-foreground tabular-nums">{formatMoney(total, "VND")}</span>
            {estimate !== null && (
              <span className="text-xs text-muted-foreground tabular-nums">
                ≈ {formatMoney(estimate, currency)}
                {rate ? ` at ${rate}` : ""}
                {changed ? " (estimate for the new base)" : ""}
              </span>
            )}
          </span>
        </div>
        {/* What the editor actually gets stays in view (a money consequence); how the rate works waits behind the (?). */}
        {currency !== "VND" && (
          <div className="flex items-center gap-1.5 px-1">
            <p className="text-xs text-muted-foreground">Paid in {currency} at the rate of the payment date.</p>
            <HelpTip
              topic="the exchange rate"
              content={`Paid in ${currency}: the dong total is converted at the rate of the payment date, and the rate is saved with the payment. The figure above uses today's rate.`}
            />
          </div>
        )}
        <p className="px-1 text-xs text-muted-foreground">Record the payment after checking the amounts.</p>
        {error && <FormAlert variant="error">{error}</FormAlert>}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Recording..." : "Record payment"}
        </Button>
      </DialogFooter>
    </form>
  )
}
