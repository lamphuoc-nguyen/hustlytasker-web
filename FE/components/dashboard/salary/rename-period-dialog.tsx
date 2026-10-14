"use client"

import { useEffect, useId, useRef, useState } from "react"

import { PAYROLL_PERIOD_NAME_TAKEN, renamePayrollPeriod } from "@/lib/api"
import type { PayrollPeriod } from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { refreshPayrollPeriods, rememberPayrollPeriod } from "@/lib/hooks/use-payroll-periods"
import { PERIOD_NAME_MAX } from "@/components/dashboard/payroll/create-period-dialog"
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
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"

const NAME_TAKEN_TEXT = "A payroll period with this name already exists. Pick another name."

/**
 * Renames a period — any status, a closed one too. The name is only a label: the period keeps its id, so renaming never
 * reopens anything. A name already used in this workspace (1606) is flagged on the field.
 */
export default function RenamePeriodDialog({
  workspaceId,
  period,
  open,
  onOpenChange,
  onRenamed,
  finalFocus,
}: {
  workspaceId: string
  period: Pick<PayrollPeriod, "id" | "name"> | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The period as renamed. The shared period list already has the new name; anything else showing it reads again. */
  onRenamed?: (period: PayrollPeriod) => void
  finalFocus?: React.RefObject<HTMLElement | null>
}) {
  const [typed, setTyped] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const errorId = `${inputId}-error`

  // Back to the name once it is taken (1606) — after the request, when the field is no longer disabled (focus() on a
  // disabled input does nothing).
  useEffect(() => {
    if (nameError && !submitting) inputRef.current?.focus()
  }, [nameError, submitting])

  const name = typed ?? period?.name ?? ""
  const trimmed = name.trim()

  function reset() {
    setTyped(null)
    setNameError(null)
    setError(null)
  }

  function changeOpen(next: boolean) {
    if (submitting && !next) return
    onOpenChange(next)
    if (!next) reset()
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    // React passes a submit up through portals: this dialog often opens over another dialog's form (Add adjustment,
    // the New task wizard), which must not submit with it.
    event.stopPropagation()
    if (!period || !trimmed || submitting) return
    if (trimmed === period.name) {
      changeOpen(false)
      return
    }
    setSubmitting(true)
    setNameError(null)
    setError(null)
    try {
      const { data } = await renamePayrollPeriod(workspaceId, period.id, { name: trimmed })
      rememberPayrollPeriod(workspaceId, data)
      void refreshPayrollPeriods(workspaceId)
      toast.add({ type: "success", title: "Period renamed", description: data.name })
      onOpenChange(false)
      reset()
      onRenamed?.(data)
    } catch (err) {
      if (apiErrorCode(err) === PAYROLL_PERIOD_NAME_TAKEN) {
        setNameError(NAME_TAKEN_TEXT)
      } else {
        setError(payrollErrorMessage(err, "renamePeriod", "Couldn't rename the period. Please try again."))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent forceBackdrop className="w-[calc(100%-2rem)] sm:max-w-md" finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>Rename period</DialogTitle>
          <DialogDescription>
            The name is only a label. Pay, tasks and invoices stay in the period, and a closed period stays closed.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-sm font-medium text-foreground">
              Name
            </label>
            <Input
              ref={inputRef}
              id={inputId}
              value={name}
              onChange={(event) => {
                setTyped(event.target.value)
                if (nameError) setNameError(null)
              }}
              maxLength={PERIOD_NAME_MAX}
              autoComplete="off"
              disabled={submitting}
              required
              autoFocus
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? errorId : undefined}
            />
            {nameError && (
              <p id={errorId} role="alert" className="text-xs text-destructive">
                {nameError}
              </p>
            )}
          </div>
          {error && <FormAlert variant="error">{error}</FormAlert>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => changeOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !trimmed}>
              {submitting ? "Saving..." : "Save name"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
