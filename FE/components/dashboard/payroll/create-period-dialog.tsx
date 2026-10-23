"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Plus } from "lucide-react"

import { PAYROLL_PERIOD_NAME_TAKEN, createPayrollPeriod } from "@/lib/api"
import type { PayrollPeriod } from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import {
  refreshPayrollPeriods,
  rememberPayrollPeriod,
  usePayrollPeriods,
} from "@/lib/hooks/use-payroll-periods"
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
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"

/** The server's limit on a period name. */
export const PERIOD_NAME_MAX = 100

const NAME_TAKEN_TEXT = "A payroll period with this name already exists. Pick another name."

export interface CreatePeriodDialogProps {
  workspaceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Prefills the name; default = the period list's `suggestedName` (e.g. "November 2026"). */
  suggestedName?: string | null
  /** "Create your first period" wording. Default: the workspace has no period yet. */
  first?: boolean
  /** The new period (OPEN). The shared period list already has it, and a fresh read of the list is under way. */
  onCreated?: (period: PayrollPeriod) => void
  /** Where focus goes when the dialog closes. Default: the element focused before it opened. */
  finalFocus?: React.RefObject<HTMLElement | null>
}

/**
 * Creates a payroll period by hand (periods are never made automatically): an OPEN period that becomes the newest
 * open one, so new tasks go into it by default. The name is prefilled with the server's suggestion and can be changed
 * now or later; a name already used in this workspace (1606) is flagged on the field. Workspace OWNER/ADMIN and team
 * admins only — show the entry point to them alone.
 */
export default function CreatePeriodDialog({
  workspaceId,
  open,
  onOpenChange,
  suggestedName,
  first,
  onCreated,
  finalFocus,
}: CreatePeriodDialogProps) {
  const list = usePayrollPeriods(workspaceId, { enabled: open })
  const prefill = suggestedName ?? list.suggestedName ?? ""
  const isFirst = first ?? (list.loaded && list.periods.length === 0)

  // null = untouched: the field follows the prefill (which may arrive after the dialog opened).
  const [typed, setTyped] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const nameErrorId = `${inputId}-error`
  const nameHelpId = `${inputId}-help`

  // Back to the name once it is taken (1606) — after the request, when the field is no longer disabled (focus() on a
  // disabled input does nothing).
  useEffect(() => {
    if (nameError && !submitting) inputRef.current?.focus()
  }, [nameError, submitting])

  const name = typed ?? prefill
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
    if (!trimmed || submitting) return
    setSubmitting(true)
    setNameError(null)
    setError(null)
    try {
      const { data } = await createPayrollPeriod(workspaceId, { name: trimmed })
      rememberPayrollPeriod(workspaceId, data)
      void refreshPayrollPeriods(workspaceId)
      toast.add({ type: "success", title: "Period created", description: data.name })
      onCreated?.(data)
      onOpenChange(false)
      reset()
    } catch (err) {
      if (apiErrorCode(err) === PAYROLL_PERIOD_NAME_TAKEN) {
        setNameError(NAME_TAKEN_TEXT)
      } else {
        setError(payrollErrorMessage(err, "createPeriod", "Couldn't create the period. Please try again."))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const title = isFirst ? "Create your first period" : "Create period"
  const description = isFirst
    ? "Pay, bonuses and invoices are grouped by payroll period. New tasks go into the newest open period."
    : "The new period opens now and becomes the default for new tasks."

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        forceBackdrop
        className="w-[calc(100%-2rem)] sm:max-w-md"
        finalFocus={finalFocus}
        // The name first, so typing can start at once (the (?) in the header would otherwise take focus).
        initialFocus={inputRef}
      >
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>{title}</DialogTitle>
            <HelpTip topic={title} content={description} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{description}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor={inputId} className="text-sm font-medium text-foreground">
                Name
              </label>
              <HelpTip
                topic="the period name"
                content="Usually the month it covers. You can rename it later."
                descriptionId={nameHelpId}
              />
            </div>
            <Input
              ref={inputRef}
              id={inputId}
              value={name}
              onChange={(event) => {
                setTyped(event.target.value)
                if (nameError) setNameError(null)
              }}
              placeholder="October 2026"
              maxLength={PERIOD_NAME_MAX}
              autoComplete="off"
              disabled={submitting}
              required
              autoFocus
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${nameHelpId} ${nameErrorId}` : nameHelpId}
            />
            {nameError && (
              <p id={nameErrorId} role="alert" className="text-xs text-destructive">
                {nameError}
              </p>
            )}
          </div>

          {error && <FormAlert variant="error">{error}</FormAlert>}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => changeOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" className="gap-1.5" disabled={submitting || !trimmed}>
              <Plus className="size-3.5" aria-hidden="true" />
              {submitting ? "Creating..." : "Create period"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
