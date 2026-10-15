"use client"

import { useState } from "react"

import { deletePayrollAdjustment } from "@/lib/api"
import type { PayrollPeriodItem } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { refreshPayrollPeriods } from "@/lib/hooks/use-payroll-periods"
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

/** Removes an adjustment while its period is open (1604 once it is locked). */
export default function RemoveAdjustmentDialog({
  workspaceId,
  target,
  onOpenChange,
  onRemoved,
}: {
  workspaceId: string
  /** The adjustment and whose it is; null = closed. */
  target: { item: PayrollPeriodItem; editor: string } | null
  onOpenChange: (open: boolean) => void
  onRemoved: () => Promise<void> | void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function changeOpen(next: boolean) {
    if (busy && !next) return
    if (!next) setError(null)
    onOpenChange(next)
  }

  async function remove() {
    if (!target) return
    setBusy(true)
    setError(null)
    try {
      await deletePayrollAdjustment(workspaceId, target.item.payrollPeriodId, target.item.id)
      void refreshPayrollPeriods(workspaceId)
      onOpenChange(false)
      toast.add({ type: "success", title: "Adjustment removed" })
      await onRemoved()
    } catch (err) {
      setError(payrollErrorMessage(err, "deleteAdjustment", "Couldn't remove the adjustment. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={target !== null} onOpenChange={changeOpen}>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Remove this adjustment?</DialogTitle>
          <DialogDescription>
            {target
              ? `${formatMoney(target.item.valueVnd, "VND")} for ${target.editor}${
                  target.item.reason ? `: ${target.item.reason}` : ""
                }. Their base goes back without it.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {error && <FormAlert variant="error">{error}</FormAlert>}
        <DialogFooter>
          <Button variant="ghost" onClick={() => changeOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={remove} disabled={busy}>
            {busy ? "Removing..." : "Remove adjustment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
