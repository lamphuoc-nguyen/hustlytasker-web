"use client"

import { useId, useRef, useState } from "react"
import { Archive, Lock, LockOpen, Sparkles, Undo2 } from "lucide-react"

import { lockPayrollPeriod, unlockPayrollPeriod } from "@/lib/api"
import type { PayrollPeriodDetail, PayrollPeriodStatus } from "@/lib/api"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { refreshPayrollPeriods, rememberPayrollPeriod } from "@/lib/hooks/use-payroll-periods"
import { cn } from "@/lib/utils"
import ClosePeriodDialog from "@/components/dashboard/salary/close-period-dialog"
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

const STATUS_PILL: Record<PayrollPeriodStatus, { label: string; className: string; icon: typeof Lock }> = {
  OPEN: {
    label: "Period open",
    className: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    icon: LockOpen,
  },
  LOCKED: {
    label: "Period locked",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    icon: Lock,
  },
  CLOSED: {
    label: "Period closed",
    className: "border-border bg-muted/40 text-muted-foreground",
    icon: Archive,
  },
}

/**
 * "Period open" / "Period locked" / "Period closed" — the state the page's actions depend on. Focusable from script
 * (not by Tab), so focus can land on it once an action replaced the button it came from.
 */
export function PeriodStatusPill({
  status,
  ref,
}: {
  status: PayrollPeriodStatus
  ref?: React.Ref<HTMLSpanElement>
}) {
  const pill = STATUS_PILL[status] ?? STATUS_PILL.OPEN
  const Icon = pill.icon
  return (
    <span
      ref={ref}
      tabIndex={-1}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        pill.className
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {pill.label}
    </span>
  )
}

/**
 * The period's lifecycle buttons (OPEN → LOCKED → CLOSED): "Calculate bonuses" locks an open period (snapshot +
 * bonuses), "Revert bonuses" reopens a locked one while nothing is paid, "Close period" closes a locked one for good.
 * Each asks first, since each changes what the period's tasks may do.
 */
export default function PeriodActions({
  workspaceId,
  detail,
  canWrite,
  onChanged,
}: {
  workspaceId: string
  detail: PayrollPeriodDetail
  /** Workspace OWNER/ADMIN and team admin. Without it only the status shows. */
  canWrite: boolean
  /** Something changed: read the period again. */
  onChanged: () => Promise<void> | void
}) {
  const { period } = detail
  const [dialog, setDialog] = useState<"lock" | "unlock" | "close" | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hasPayments = detail.totals.paidCount > 0
  const hintId = useId()
  const pillRef = useRef<HTMLSpanElement>(null)

  /** Read the period again, then put focus on its status: the button the action came from is gone. */
  async function changed() {
    await onChanged()
    window.setTimeout(() => pillRef.current?.focus(), 50)
  }

  function open(next: "lock" | "unlock" | "close") {
    setError(null)
    setDialog(next)
  }

  function changeOpen(next: boolean) {
    if (busy && !next) return
    if (!next) setDialog(null)
  }

  async function lock() {
    setBusy(true)
    setError(null)
    try {
      const { data } = await lockPayrollPeriod(workspaceId, period.id)
      rememberPayrollPeriod(workspaceId, data.period)
      void refreshPayrollPeriods(workspaceId)
      setDialog(null)
      toast.add({
        type: "success",
        title: "Bonuses calculated",
        description: `${period.name} is locked: ${data.snapshotTaskCount} ${
          data.snapshotTaskCount === 1 ? "task" : "tasks"
        } in the snapshot. You can record payments now.`,
      })
      await changed()
    } catch (err) {
      setError(payrollErrorMessage(err, "lock", "Couldn't calculate bonuses. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  async function unlock() {
    setBusy(true)
    setError(null)
    try {
      const { data } = await unlockPayrollPeriod(workspaceId, period.id)
      rememberPayrollPeriod(workspaceId, data)
      void refreshPayrollPeriods(workspaceId)
      setDialog(null)
      toast.add({ type: "success", title: "Bonuses reverted", description: `${period.name} is open again.` })
      await changed()
    } catch (err) {
      setError(payrollErrorMessage(err, "unlock", "Couldn't revert bonuses. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <PeriodStatusPill ref={pillRef} status={period.status} />

      {canWrite && period.status === "OPEN" && (
        <Button className="gap-1.5" onClick={() => open("lock")}>
          <Sparkles className="size-4" aria-hidden="true" />
          Calculate bonuses
        </Button>
      )}
      {canWrite && period.status === "LOCKED" && (
        <>
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={() => open("unlock")}
            disabled={hasPayments}
            aria-describedby={hasPayments ? hintId : undefined}
          >
            <Undo2 className="size-4" aria-hidden="true" />
            Revert bonuses
          </Button>
          <Button className="gap-1.5" onClick={() => open("close")}>
            <Archive className="size-4" aria-hidden="true" />
            Close period
          </Button>
          {hasPayments && (
            <span id={hintId} className="sr-only">
              Revert every recorded payment first.
            </span>
          )}
        </>
      )}

      <Dialog open={dialog === "lock"} onOpenChange={changeOpen}>
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Calculate bonuses for {period.name}?</DialogTitle>
            <DialogDescription>
              This locks the period and takes a snapshot of every completed task with an editor: its value, editor and
              folder. Bonuses are worked out from your bonus tiers.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-foreground">
            <li>While it&apos;s locked, the period&apos;s tasks can&apos;t be completed, reopened or cancelled.</li>
            <li>Their pay can&apos;t be edited, and they can&apos;t move to another period.</li>
            <li>You can revert the bonuses as long as no payment is recorded.</li>
          </ul>
          {error && <FormAlert variant="error" className="mt-4">{error}</FormAlert>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button className="gap-1.5" onClick={lock} disabled={busy}>
              <Sparkles className="size-4" aria-hidden="true" />
              {busy ? "Calculating..." : "Calculate bonuses"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "unlock"} onOpenChange={changeOpen}>
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Revert bonuses for {period.name}?</DialogTitle>
            <DialogDescription>
              Deletes the snapshot and the calculated bonuses and reopens the period, so its tasks can change again.
              The period&apos;s own adjustments stay.
            </DialogDescription>
          </DialogHeader>
          {error && <FormAlert variant="error">{error}</FormAlert>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={unlock} disabled={busy}>
              {busy ? "Reverting..." : "Revert bonuses"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ClosePeriodDialog
        workspaceId={workspaceId}
        detail={detail}
        open={dialog === "close"}
        onOpenChange={(next) => setDialog(next ? "close" : null)}
        onClosed={changed}
        onReload={onChanged}
      />
    </div>
  )
}
