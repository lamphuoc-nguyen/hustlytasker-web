"use client"

import { useId, useState } from "react"

import { createPayrollAdjustment } from "@/lib/api"
import type { CreatePayrollAdjustmentRequest } from "@/lib/api"
import { DONG_SYMBOL, formatMoney, groupDong, groupDongTyped, parseAmount } from "@/lib/currency"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { refreshPayrollPeriods, usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { cn } from "@/lib/utils"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { PAYROLL_REASON_MAX } from "@/components/dashboard/salary/record-payment-dialog"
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
import { HelpTip } from "@/components/ui/help-tip"
import { segmentClassName } from "@/components/ui/segmented-toggle"
import { toast } from "@/components/ui/toast"

/** Who an adjustment is for, and (from "Changes after lock") the snapshot row it makes up for. */
export interface AdjustmentTarget {
  userId: string
  name: string
  /**
   * The person is still a member of this folder (the payroll row's `member`, or the folder's member list). A member
   * reads their own adjustments with the reason (My pay; Salary for a payroll reader), so the dialog says so (owner O4).
   * Someone who left can't open either, and when it isn't known the dialog promises nothing.
   */
  member?: boolean
  source?: {
    itemId: string
    title: string | null
    /** The change's hint (live − snapshot): positive = pay more, negative = take back. */
    suggestedAmount: number
    /** The period whose snapshot holds the row. */
    periodName: string
  }
  /**
   * A FREE adjustment pre-filled from a change (no snapshot row named — e.g. paying the editor who completed a task the
   * snapshot pays to someone else). Not linked to the change, so check that editor's adjustments before adding it twice.
   */
  prefill?: {
    /** Signed: positive = pay more. */
    amount: number
    reason: string
    /** Shown as the dialog's description. */
    description: string
  }
}

const TEXTAREA =
  "w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"

/**
 * Who reads the reason (owner O4, SALARY-LOCKDOWN §4.3): `payroll/me/items` returns a member's own adjustments with their
 * reason (My pay prints "Reason: …"), and a payroll reader sees the same row on Salary. "With their pay" is true on both.
 */
export function reasonAudienceText(name: string): string {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} will see this reason with their pay.`
}

/**
 * Adds an adjustment (an amount with a reason, added to or taken from an editor's base) into an OPEN period — the way to
 * make up for a change after lock, which is never paid or taken back on its own. Made from a change, it names the
 * snapshot row, so the same change can't be made up for twice (1594).
 */
export default function AdjustmentDialog({
  workspaceId,
  target,
  defaultPeriodId,
  onOpenChange,
  onAdded,
}: {
  workspaceId: string
  /** null = closed. */
  target: AdjustmentTarget | null
  /** The open period to preselect (the shown one when it is open, else the newest open one). */
  defaultPeriodId: string | null
  onOpenChange: (open: boolean) => void
  /** The adjustment was added to `periodId`: read the page again. */
  onAdded: (periodId: string) => Promise<void> | void
}) {
  // No closing by Escape or a click outside while the adjustment is being added.
  const [busy, setBusy] = useState(false)
  const periodFieldId = useId()
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open || !busy) && onOpenChange(open)}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md"
        // The period picker first, as before its label got a (?) — which would otherwise take focus.
        initialFocus={() => document.getElementById(periodFieldId) ?? true}
      >
        {target && (
          <AdjustmentForm
            key={`${target.userId}:${target.source?.itemId ?? ""}:${target.prefill?.reason ?? ""}`}
            periodId={periodFieldId}
            workspaceId={workspaceId}
            target={target}
            defaultPeriodId={defaultPeriodId}
            onOpenChange={onOpenChange}
            onAdded={onAdded}
            onBusyChange={setBusy}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function AdjustmentForm({
  periodId,
  workspaceId,
  target,
  defaultPeriodId,
  onOpenChange,
  onAdded,
  onBusyChange,
}: {
  /** The period picker's id — the dialog focuses it when it opens. */
  periodId: string
  workspaceId: string
  target: AdjustmentTarget
  defaultPeriodId: string | null
  onOpenChange: (open: boolean) => void
  onAdded: (periodId: string) => Promise<void> | void
  /** The request runs (true) or is over (false) — the dialog won't close meanwhile. */
  onBusyChange: (busy: boolean) => void
}) {
  const list = usePayrollPeriods(workspaceId)
  const suggested = target.source?.suggestedAmount ?? target.prefill?.amount ?? 0
  const [picked, setPicked] = useState<string | null>(null)
  const [direction, setDirection] = useState<"add" | "deduct">(suggested < 0 ? "deduct" : "add")
  const [amountText, setAmountText] = useState(suggested !== 0 ? groupDong(String(Math.abs(Math.round(suggested)))) : "")
  const [reason, setReason] = useState(target.prefill?.reason ?? "")
  const [amountError, setAmountError] = useState<string | null>(null)
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const ids = useId()
  const amountId = `${ids}-amount`
  const reasonId = `${ids}-reason`
  const audienceId = `${reasonId}-audience`
  const showAudience = target.member === true
  const reasonDescribedBy =
    [reasonError ? `${reasonId}-error` : null, showAudience ? audienceId : null].filter(Boolean).join(" ") || undefined

  const isOpen = (id: string | null | undefined) => list.findPeriod(id)?.status === "OPEN"
  const period =
    picked !== null && isOpen(picked)
      ? picked
      : isOpen(defaultPeriodId)
        ? defaultPeriodId
        : isOpen(list.defaultPeriodId)
          ? list.defaultPeriodId
          : null
  const periodName = list.findPeriod(period)?.name ?? null
  const amount = parseAmount(amountText, "VND")
  const signed = amount === null ? null : direction === "deduct" ? -amount : amount

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (submitting) return
    let ok = true
    if (amount === null || amount === 0) {
      setAmountError("Enter an amount greater than 0.")
      ok = false
    }
    if (!reason.trim()) {
      setReasonError("Add a reason for this adjustment.")
      ok = false
    }
    if (!period) {
      setError("Pick an open period for the adjustment.")
      ok = false
    }
    if (!ok || !period || signed === null) return
    const payload: CreatePayrollAdjustmentRequest = { userId: target.userId, amountVnd: signed, reason: reason.trim() }
    if (target.source) payload.sourceItemId = target.source.itemId
    setSubmitting(true)
    onBusyChange(true)
    setError(null)
    try {
      await createPayrollAdjustment(workspaceId, period, payload)
      void refreshPayrollPeriods(workspaceId)
      onOpenChange(false)
      toast.add({
        type: "success",
        title: "Adjustment added",
        description: `${formatMoney(signed, "VND")} for ${target.name}${periodName ? ` in ${periodName}` : ""}.`,
      })
      await onAdded(period)
    } catch (err) {
      setError(payrollErrorMessage(err, "adjustment", "Couldn't add the adjustment. Please try again."))
    } finally {
      setSubmitting(false)
      onBusyChange(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>Add adjustment</DialogTitle>
        <DialogDescription>
          {target.source
            ? `Makes up for a change to "${target.source.title ?? "a task"}" after ${target.source.periodName} was locked. Paid with ${target.name}'s base in the open period you pick.`
            : target.prefill
              ? target.prefill.description
              : `Adds to or takes from ${target.name}'s base in an open period, with a reason.`}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor={periodId} className="font-medium text-foreground">
              Period
            </label>
            <HelpTip
              topic="the period"
              content="Adjustments go into an open period."
              descriptionId={`${periodId}-help`}
            />
          </div>
          <PeriodSelect
            id={periodId}
            ariaDescribedBy={`${periodId}-help`}
            workspaceId={workspaceId}
            value={period}
            onValueChange={(next) => {
              setPicked(next)
              setError(null)
            }}
            include={(p) => p.status === "OPEN"}
            canCreate
            placeholder="Select an open period"
            disabled={submitting}
          />
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 font-medium text-foreground">Amount</legend>
          {/* The SegmentedToggle look (D12): the picked direction is NavLink-tinted with an inset ring, never lime;
              the dialog's one lime fill is "Add adjustment". */}
          <div className="inline-flex w-fit items-center gap-1 rounded-full border border-border p-1">
            {(
              [
                { value: "add", label: "Add pay" },
                { value: "deduct", label: "Deduct pay" },
              ] as const
            ).map((option) => (
              <label
                key={option.value}
                className={cn(
                  segmentClassName(direction === option.value),
                  "cursor-pointer py-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                )}
              >
                <input
                  type="radio"
                  name={`${ids}-direction`}
                  value={option.value}
                  checked={direction === option.value}
                  onChange={() => setDirection(option.value)}
                  disabled={submitting}
                  className="sr-only"
                />
                {option.label}
              </label>
            ))}
          </div>
          <label htmlFor={amountId} className="sr-only">
            Amount in VND
          </label>
          <div className="relative flex items-center">
            <input
              id={amountId}
              inputMode="numeric"
              autoComplete="off"
              value={amountText}
              onChange={(e) => {
                setAmountText(groupDongTyped(e.target.value))
                setAmountError(null)
              }}
              disabled={submitting}
              placeholder="0"
              aria-invalid={amountError ? true : undefined}
              aria-describedby={amountError ? `${amountId}-error` : undefined}
              className="h-9 w-full rounded-lg border border-border bg-background pr-8 pl-3 text-right text-sm font-medium tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            />
            <span aria-hidden="true" className="pointer-events-none absolute right-3 text-sm text-muted-foreground">
              {DONG_SYMBOL}
            </span>
          </div>
          {amountError ? (
            <p id={`${amountId}-error`} role="alert" className="text-xs text-destructive">
              {amountError}
            </p>
          ) : (
            signed !== null &&
            signed !== 0 && (
              <p className="text-xs text-muted-foreground tabular-nums">
                {target.name}&apos;s base changes by {formatMoney(signed, "VND")}.
              </p>
            )
          )}
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={reasonId} className="font-medium text-foreground">
            Reason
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
            required
            placeholder="e.g. Value lowered after the period was closed"
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonDescribedBy}
            className={TEXTAREA}
          />
          {reasonError && (
            <p id={`${reasonId}-error`} role="alert" className="text-xs text-destructive">
              {reasonError}
            </p>
          )}
          {/* A consequence of what's typed, so it stays printed (help-tips GUIDELINE §3), not behind a (?). */}
          {showAudience && (
            <p id={audienceId} className="text-xs text-muted-foreground">
              {reasonAudienceText(target.name)}
            </p>
          )}
        </div>

        {error && <FormAlert variant="error">{error}</FormAlert>}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Adding..." : "Add adjustment"}
        </Button>
      </DialogFooter>
    </form>
  )
}
