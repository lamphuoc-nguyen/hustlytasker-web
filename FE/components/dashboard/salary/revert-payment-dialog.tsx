"use client"

import { useId, useState } from "react"

import { PAYROLL_PAYMENT_NOT_FOUND, revertPayrollPayment } from "@/lib/api"
import type { PayrollPeriodEditorRow } from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import { formatMoney } from "@/lib/currency"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { PAYROLL_REASON_MAX } from "@/components/dashboard/salary/record-payment-dialog"
import { editorName, formatDay } from "@/components/dashboard/salary/salary-format"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"

/**
 * Reverts one editor's recorded payment. Nothing is deleted: the row stays in the history marked Reverted, with who,
 * when and why — so the reason is required. A new payment can be recorded afterwards.
 *
 * <p>QA S5 (BUG-S5-014): the reason is shown to the editor themselves, on their My pay ("Reverted on 24 Oct 2026:
 * …"), which this dialog never said — it mentioned only "the history", easily read as something only admins see.
 */
export default function RevertPaymentDialog({
  workspaceId,
  periodId,
  row,
  onOpenChange,
  onReverted,
}: {
  workspaceId: string
  periodId: string
  /** The editor whose payment to revert; null = closed. */
  row: PayrollPeriodEditorRow | null
  onOpenChange: (open: boolean) => void
  onReverted: (userId: string) => Promise<void> | void
}) {
  // No closing by Escape or a click outside while the revert runs.
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={row !== null} onOpenChange={(open) => (open || !busy) && onOpenChange(open)}>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
        {row && (
          <RevertForm
            key={row.userId}
            workspaceId={workspaceId}
            periodId={periodId}
            row={row}
            onOpenChange={onOpenChange}
            onReverted={onReverted}
            onBusyChange={setBusy}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RevertForm({
  workspaceId,
  periodId,
  row,
  onOpenChange,
  onReverted,
  onBusyChange,
}: {
  workspaceId: string
  periodId: string
  row: PayrollPeriodEditorRow
  onOpenChange: (open: boolean) => void
  onReverted: (userId: string) => Promise<void> | void
  /** The request runs (true) or is over (false) — the dialog won't close meanwhile. */
  onBusyChange: (busy: boolean) => void
}) {
  const [reason, setReason] = useState("")
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const reasonId = useId()
  const name = editorName(row)
  const paidAt = formatDay(row.payment?.paidAt)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (submitting) return
    if (!reason.trim()) {
      setReasonError("Add a reason for reverting this payment.")
      return
    }
    setSubmitting(true)
    onBusyChange(true)
    setError(null)
    try {
      await revertPayrollPayment(workspaceId, periodId, row.userId, { reason: reason.trim() })
      onOpenChange(false)
      toast.add({ type: "success", title: `Payment reverted for ${name}` })
      await onReverted(row.userId)
    } catch (err) {
      if (apiErrorCode(err) === PAYROLL_PAYMENT_NOT_FOUND) {
        // Reverted meanwhile: show the current state.
        onOpenChange(false)
        toast.add({
          type: "error",
          title: "Nothing to revert",
          description: payrollErrorMessage(err, "revertPayment", "There's no recorded payment to revert."),
        })
        void onReverted(row.userId)
      } else {
        setError(payrollErrorMessage(err, "revertPayment", "Couldn't revert the payment. Please try again."))
      }
    } finally {
      setSubmitting(false)
      onBusyChange(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Revert payment for {name}?</DialogTitle>
        <DialogDescription>
          {row.payment ? `${formatMoney(row.payment.totalAmount, "VND")}${paidAt ? ` paid on ${paidAt}` : ""}. ` : ""}
          The payment stays in the history marked Reverted, with who reverted it, when and why. {name} reads the reason
          on their own My pay, so write it for them. You can record a new payment afterwards.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={reasonId} className="text-sm font-medium text-foreground">
          Reason
        </label>
        <textarea
          id={reasonId}
          rows={3}
          maxLength={PAYROLL_REASON_MAX}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value)
            setReasonError(null)
          }}
          disabled={submitting}
          required
          autoFocus
          placeholder="e.g. Paid to the wrong account"
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={reasonError ? `${reasonId}-error` : undefined}
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        {reasonError && (
          <p id={`${reasonId}-error`} role="alert" className="text-xs text-destructive">
            {reasonError}
          </p>
        )}
      </div>
      {error && <FormAlert variant="error" className="mt-3">{error}</FormAlert>}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={submitting}>
          {submitting ? "Reverting..." : "Revert payment"}
        </Button>
      </DialogFooter>
    </form>
  )
}
