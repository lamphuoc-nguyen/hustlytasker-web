"use client"

import { useState } from "react"
import { CalendarPlus, Plus } from "lucide-react"

import type { PayrollPeriod } from "@/lib/api"
import CreatePeriodDialog from "@/components/dashboard/payroll/create-period-dialog"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { HelpTip } from "@/components/ui/help-tip"

/**
 * The Salary page of a workspace with no payroll period yet. Periods are created by hand only, so nothing is assumed:
 * admins get "Create your first period" (prefilled with the server's suggested name), everyone else is told who can.
 */
export default function FirstPeriodEmpty({
  workspaceId,
  suggestedName,
  canWrite,
  tasksWithoutPeriodCount,
  onCreated,
  buttonId,
}: {
  workspaceId: string
  suggestedName: string | null
  canWrite: boolean
  /** Tasks waiting for a period (admins only; null for others). */
  tasksWithoutPeriodCount: number | null
  onCreated: (period: PayrollPeriod) => void
  /** The "Create your first period" button's id — the page focuses it after the last period was deleted. */
  buttonId?: string
}) {
  const [open, setOpen] = useState(false)
  const waiting = tasksWithoutPeriodCount ?? 0
  return (
    <Empty className="border border-dashed border-border bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CalendarPlus aria-hidden="true" />
        </EmptyMedia>
        <div className="flex items-center gap-1.5">
          <EmptyTitle>
            <h2>No payroll period yet</h2>
          </EmptyTitle>
          <HelpTip
            topic="payroll periods"
            content={[
              "Pay, bonuses and invoices are grouped by payroll period. Periods are created by hand: once one is open, new tasks go into it.",
              ...(waiting > 0
                ? [`You can assign the ${waiting === 1 ? "task" : "tasks"} waiting for a period here once the period exists.`]
                : []),
            ]}
          />
        </div>
        {waiting > 0 && (
          <EmptyDescription>
            {waiting} {waiting === 1 ? "task is" : "tasks are"} waiting for a period.
          </EmptyDescription>
        )}
      </EmptyHeader>
      {canWrite ? (
        <>
          <Button id={buttonId} className="gap-1.5" onClick={() => setOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Create your first period
          </Button>
          <CreatePeriodDialog
            workspaceId={workspaceId}
            open={open}
            onOpenChange={setOpen}
            suggestedName={suggestedName}
            first
            onCreated={onCreated}
          />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Ask an Owner or Supervisor of this folder to create the first period.</p>
      )}
    </Empty>
  )
}
