"use client"

import { useId, useMemo, useState } from "react"
import { AlertTriangle, Archive } from "lucide-react"

import { PAYROLL_PERIOD_HAS_UNFINISHED_TASKS, closePayrollPeriod } from "@/lib/api"
import type { PayrollPeriodDetail } from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import { formatMoney } from "@/lib/currency"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import {
  refreshPayrollPeriods,
  rememberPayrollPeriod,
  usePayrollPeriods,
} from "@/lib/hooks/use-payroll-periods"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { editorName } from "@/components/dashboard/salary/salary-format"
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
import { toast } from "@/components/ui/toast"

/** How many unpaid editors the warning names before "and N more". */
const UNPAID_NAMED = 5

/**
 * VX-CYCLE, rebuilt for payroll periods: closes a LOCKED period for good. It sums the period up, makes the admin pick an
 * OPEN period for the unfinished work (only its period label moves — nothing is copied or paid twice), warns about
 * editors still unpaid (they can be paid after Close) and asks for the "I have reviewed…" tick.
 */
export default function ClosePeriodDialog({
  workspaceId,
  detail,
  open,
  onOpenChange,
  onClosed,
  onReload,
}: {
  workspaceId: string
  detail: PayrollPeriodDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The period is closed: read it again. */
  onClosed: () => Promise<void> | void
  /** Read the period again while the dialog stays open (its counts went stale). Default: `onClosed`. */
  onReload?: () => Promise<void> | void
}) {
  const { period, totals } = detail
  const list = usePayrollPeriods(workspaceId, { enabled: open })
  const [picked, setPicked] = useState<string | null>(null)
  const [reviewed, setReviewed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const targetId = useId()
  const reviewId = useId()

  const unfinished = detail.unfinishedTaskCount
  const isTarget = (id: string | null | undefined) => {
    const p = list.findPeriod(id)
    return !!p && p.status === "OPEN" && p.id !== period.id
  }
  // Default: the newest open period (the default of new tasks), when there is one.
  const target = picked !== null && isTarget(picked) ? picked : isTarget(list.defaultPeriodId) ? list.defaultPeriodId : null
  const targetName = list.findPeriod(target)?.name ?? null

  const unpaid = useMemo(
    () =>
      detail.editors
        .filter((e) => e.paymentStatus !== "PAID" && e.total !== 0)
        .sort((a, b) => b.total - a.total),
    [detail.editors]
  )

  const canSubmit = reviewed && !busy && (unfinished === 0 || target !== null)

  function reset() {
    setPicked(null)
    setReviewed(false)
    setError(null)
  }

  function changeOpen(next: boolean) {
    if (busy && !next) return
    onOpenChange(next)
    if (!next) reset()
  }

  async function submit() {
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      const { data } = await closePayrollPeriod(workspaceId, period.id, {
        reviewed: true,
        moveUnfinishedTo: unfinished > 0 ? target : null,
      })
      rememberPayrollPeriod(workspaceId, data.period)
      void refreshPayrollPeriods(workspaceId)
      const movedTo = list.findPeriod(data.movedToPeriodId)?.name ?? targetName
      const parts = [
        data.movedTaskCount > 0
          ? `${data.movedTaskCount} unfinished ${data.movedTaskCount === 1 ? "task" : "tasks"} moved${
              movedTo ? ` to ${movedTo}` : ""
            }.`
          : null,
        data.detachedTaskCount > 0
          ? `${data.detachedTaskCount} cancelled ${data.detachedTaskCount === 1 ? "task" : "tasks"} left the period.`
          : null,
        data.unpaidEditors.length > 0
          ? `${data.unpaidEditors.length} ${data.unpaidEditors.length === 1 ? "editor is" : "editors are"} still unpaid.`
          : null,
      ].filter(Boolean)
      toast.add({
        type: "success",
        title: `${period.name} is closed`,
        description: parts.length > 0 ? parts.join(" ") : undefined,
      })
      onOpenChange(false)
      reset()
      await onClosed()
    } catch (err) {
      setError(payrollErrorMessage(err, "close", "Couldn't close the period. Please try again."))
      // More work became unfinished meanwhile: read the period again so the count (and the picker) is right.
      if (apiErrorCode(err) === PAYROLL_PERIOD_HAS_UNFINISHED_TASKS) void (onReload ?? onClosed)()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Close {period.name}?</DialogTitle>
          <DialogDescription>
            A closed period can&apos;t be reopened. You can still rename it, and record or revert payments.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 text-sm">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/30 px-4 py-3">
            <dt className="text-muted-foreground">Editors</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{totals.editorCount}</dd>
            <dt className="text-muted-foreground">Total pay</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{formatMoney(totals.total, "VND")}</dd>
            <dt className="text-muted-foreground">Payments recorded</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">
              {totals.paidCount} paid · {formatMoney(totals.paid, "VND")}
            </dd>
            <dt className="text-muted-foreground">Unfinished tasks</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{unfinished}</dd>
          </dl>

          {unfinished > 0 ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={targetId} className="font-medium text-foreground">
                Move the {unfinished} unfinished {unfinished === 1 ? "task" : "tasks"} to
              </label>
              <PeriodSelect
                id={targetId}
                workspaceId={workspaceId}
                value={target}
                onValueChange={setPicked}
                include={(p) => p.status === "OPEN" && p.id !== period.id}
                canCreate
                placeholder="Select an open period"
                disabled={busy}
              />
              <p className="text-xs text-muted-foreground">
                Only their period changes: nothing is copied or paid twice. Completed work in the snapshot stays in{" "}
                {period.name}. Tasks on a client invoice move too; the invoice keeps its own period.
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground">Every task of this period is finished or paid by its snapshot.</p>
          )}
          <p className="text-xs text-muted-foreground">
            Cancelled tasks leave the period. If one is restored later, it shows under Tasks without a period.
          </p>

          {unpaid.length > 0 && (
            <div
              role="note"
              className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-amber-800 dark:text-amber-300"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <p className="font-medium">
                  {unpaid.length} {unpaid.length === 1 ? "editor has" : "editors have"} no payment recorded yet.
                </p>
                <ul className="flex flex-col gap-0.5 text-xs">
                  {unpaid.slice(0, UNPAID_NAMED).map((e) => (
                    <li key={e.userId} className="flex justify-between gap-3">
                      <span className="truncate">{editorName(e)}</span>
                      <span className="tabular-nums">{formatMoney(e.total, "VND")}</span>
                    </li>
                  ))}
                  {unpaid.length > UNPAID_NAMED && <li>and {unpaid.length - UNPAID_NAMED} more</li>}
                </ul>
                <p className="text-xs">You can still record their payments after closing.</p>
              </div>
            </div>
          )}

          <div className="flex items-start gap-2.5">
            <Checkbox
              id={reviewId}
              checked={reviewed}
              onCheckedChange={(next) => setReviewed(next === true)}
              disabled={busy}
              className="mt-0.5"
            />
            <label htmlFor={reviewId} className="text-foreground">
              I have reviewed {period.name} payroll.
            </label>
          </div>

          {error && <FormAlert variant="error">{error}</FormAlert>}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => changeOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button className="gap-1.5" onClick={submit} disabled={!canSubmit}>
            <Archive className="size-4" aria-hidden="true" />
            {busy ? "Closing..." : "Close period"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
