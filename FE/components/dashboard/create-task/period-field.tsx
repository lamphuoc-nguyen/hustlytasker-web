"use client"

import { useId } from "react"

import type { PayrollPeriod } from "@/lib/api"
import { usePayrollPeriods, type PayrollPeriodsState } from "@/lib/hooks/use-payroll-periods"
import { Field } from "@/components/dashboard/create-task/field"
import PeriodSelect from "@/components/dashboard/payroll/period-select"

/** Only OPEN periods take new tasks (1604 otherwise). */
const isOpen = (period: PayrollPeriod) => period.status === "OPEN"

/**
 * The period a create sends, from what the form holds: "" = nothing picked → nothing sent, and the server stamps the
 * workspace's newest OPEN period (the same one the field preselects; none open → the task has no period). A period
 * picked earlier that is no longer OPEN (a restored draft) falls back to that default instead of being refused (1604).
 */
export function periodToSend(stored: string, periods: Pick<PayrollPeriodsState, "loaded" | "openPeriods">): string {
  if (!stored) return ""
  if (!periods.loaded) return stored
  return periods.openPeriods.some((p) => p.id === stored) ? stored : ""
}

/**
 * Payroll period round C — the Period field of the create forms (the wizard, "Several tasks"), next to the Manager
 * (plan §2.2). It shows the workspace's newest OPEN period preselected (`defaultPeriodId`, contract §4.1) and lists the
 * OPEN periods; the form keeps "" until something is picked, like the Manager, so a draft follows the default. A
 * workspace with no period (they are created by hand) still creates tasks: they get none, and the field says so.
 */
export default function CreateTaskPeriodField({
  workspaceId,
  value,
  onChange,
  plural = false,
  canCreate = false,
}: {
  workspaceId: string | null
  /** The picked period id; "" = the default. */
  value: string
  onChange: (periodId: string) => void
  /** "Several tasks" words its hints for many tasks. */
  plural?: boolean
  /** Offer "Create period": workspace and team admins only (`canWritePayroll`) — creating one is PAYROLL-WRITE. */
  canCreate?: boolean
}) {
  const periods = usePayrollPeriods(workspaceId)
  const send = periodToSend(value, periods)
  const shown = send || periods.defaultPeriodId
  const stale = value !== "" && send === ""
  const what = plural ? "The tasks are" : "The task is"
  const noOpen = periods.loaded && periods.openPeriods.length === 0
  const helpId = `${useId()}-help`

  return (
    <Field
      label="Period"
      tip={
        noOpen
          ? {
              topic: "Period",
              content: `${plural ? "They show" : "It shows"} under Tasks without a period on the Salary page.`,
              descriptionId: helpId,
            }
          : undefined
      }
    >
      <PeriodSelect
        workspaceId={workspaceId}
        value={shown}
        onValueChange={onChange}
        include={isOpen}
        canCreate={canCreate}
        showStatus={false}
        ariaLabel="Period"
        ariaDescribedBy={noOpen ? helpId : undefined}
        placeholder="Select a period"
        triggerClassName="h-10 w-full rounded-lg"
        className="w-full"
      />
      {noOpen ? (
        // The select itself says "No periods yet" / "No open period" (with "Create period" for admins). What that
        // means for the new task stays in view; where it then shows waits behind the (?) on the label.
        <p className="text-xs text-muted-foreground">{what} created without a period.</p>
      ) : stale ? (
        <p className="text-xs text-muted-foreground">
          The period picked earlier isn&apos;t open any more, so the newest open period is used.
        </p>
      ) : null}
    </Field>
  )
}
