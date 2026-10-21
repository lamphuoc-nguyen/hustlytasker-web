"use client"

import { useId, useMemo, useRef, useState } from "react"
import { Select as SelectPrimitive } from "@base-ui/react/select"
import { Lock, Plus, RotateCcw } from "lucide-react"

import { PAYROLL_PERIOD_ALL, PAYROLL_PERIOD_NONE } from "@/lib/api"
import type { PayrollPeriod, PayrollPeriodStatus } from "@/lib/api"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { periodStatusLabel } from "@/lib/payroll-periods"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/reui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import CreatePeriodDialog from "@/components/dashboard/payroll/create-period-dialog"

/** The select's value for "No period" — the same word the task list and finance filters send (`periodId=none`). */
export const PERIOD_SELECT_NONE = PAYROLL_PERIOD_NONE
/** The select's value for "All periods" — the same word the reports and finance lists take (`periodId=all`). */
export const PERIOD_SELECT_ALL = PAYROLL_PERIOD_ALL
/** The "Create period" entry — never a value the caller sees. */
const CREATE_ITEM = "__create_period__"

const STATUS_VARIANT = {
  OPEN: "success-light",
  LOCKED: "warning-light",
  CLOSED: "outline",
} as const

/** A period's status as a small pill: Open (green), Locked (amber, lock icon), Closed (muted). */
export function PeriodStatusBadge({
  status,
  className,
}: {
  status: PayrollPeriodStatus | string
  className?: string
}) {
  const variant = STATUS_VARIANT[status as PayrollPeriodStatus] ?? "outline"
  // CO-31: the default size (12 px). A period's status is a state the picker shows, so it keeps the 12 px floor.
  return (
    <Badge
      variant={variant}
      radius="full"
      className={cn("gap-0.5 px-1.5", status === "CLOSED" && "text-muted-foreground", className)}
    >
      {status === "LOCKED" && <Lock aria-hidden="true" className="size-3" />}
      {periodStatusLabel(status)}
    </Badge>
  )
}

/** A period's name with its status pill — what the trigger and each option show. */
function PeriodName({ period, showStatus }: { period: PayrollPeriod; showStatus: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate">{period.name}</span>
      {showStatus && (
        <>
          {/* Read as "October 2026, Open". */}
          <span className="sr-only">, </span>
          <PeriodStatusBadge status={period.status} />
        </>
      )}
    </span>
  )
}

export interface PeriodSelectProps {
  workspaceId: string | null | undefined
  /**
   * A period id; `PERIOD_SELECT_NONE` ("none") when `noPeriodOption` is on; `PERIOD_SELECT_ALL` ("all") when
   * `allPeriodsOption` is on; null = nothing picked yet (the placeholder shows). A period id the list does not have
   * shows as "Unknown period".
   */
  value: string | null
  /** The picked period id, "none" or "all". Never called for the "Create period" entry. */
  onValueChange: (value: string) => void
  /** Which periods to list (default: all of them, newest first) — e.g. the OPEN ones other than the one being closed. */
  include?: (period: PayrollPeriod) => boolean
  /** Listed but not pickable (e.g. a LOCKED period as a task's move target). */
  isDisabled?: (period: PayrollPeriod) => boolean
  /** Adds "No period" (value "none") first; a string replaces the words (e.g. "Without a period"). */
  noPeriodOption?: boolean | string
  /** Adds "All periods" (value "all") first; a string replaces the words. */
  allPeriodsOption?: boolean | string
  /**
   * Adds "Create period" (or "Create your first period" when there is none) — workspace OWNER/ADMIN who are team
   * admins only. It opens the create dialog prefilled with the suggested name.
   */
  canCreate?: boolean
  /** Pick the period just created (default true). */
  selectCreated?: boolean
  onCreated?: (period: PayrollPeriod) => void
  placeholder?: string
  /** The trigger's accessible name when no visible `<label htmlFor={id}>` names it. Default "Payroll period". */
  ariaLabel?: string
  /** The trigger's id, for an outside `<label htmlFor>`. */
  id?: string
  /** Id(s) of what describes the picker — e.g. the help tip after its label (`HelpTip descriptionId`). */
  ariaDescribedBy?: string
  disabled?: boolean
  /** Status pills in the trigger and the options (default true). */
  showStatus?: boolean
  className?: string
  triggerClassName?: string
  size?: "sm" | "default"
}

/**
 * The payroll period picker shared by the Salary page, a task's Period field, the bulk bar, the task filter, the
 * invoice dialog and the reports. It reads the workspace's periods through `usePayrollPeriods` (shared cache) and
 * covers every state: loading, a failed read (with Retry), a workspace with no period yet (never assumed to have one)
 * and none matching `include`.
 */
export default function PeriodSelect({
  workspaceId,
  value,
  onValueChange,
  include,
  isDisabled,
  noPeriodOption,
  allPeriodsOption,
  canCreate = false,
  selectCreated = true,
  onCreated,
  placeholder = "Select a period",
  ariaLabel,
  id,
  ariaDescribedBy,
  disabled,
  showStatus = true,
  className,
  triggerClassName,
  size = "default",
}: PeriodSelectProps) {
  const list = usePayrollPeriods(workspaceId)
  const [createOpen, setCreateOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const emptyId = useId()

  const listed = useMemo(() => (include ? list.periods.filter(include) : list.periods), [list.periods, include])
  const noneLabel = typeof noPeriodOption === "string" ? noPeriodOption : "No period"
  const allLabel = typeof allPeriodsOption === "string" ? allPeriodsOption : "All periods"
  const createLabel = list.periods.length === 0 ? "Create your first period" : "Create period"
  const createAllowed = canCreate && !!workspaceId

  const items = useMemo(
    () => [
      ...(allPeriodsOption ? [{ value: PERIOD_SELECT_ALL, label: allLabel }] : []),
      ...(noPeriodOption ? [{ value: PERIOD_SELECT_NONE, label: noneLabel }] : []),
      ...listed.map((p) => ({ value: p.id, label: p.name })),
      ...(createAllowed ? [{ value: CREATE_ITEM, label: createLabel }] : []),
    ],
    [allPeriodsOption, allLabel, noPeriodOption, noneLabel, listed, createAllowed, createLabel],
  )

  const label = ariaLabel ?? (id ? undefined : "Payroll period")
  const hasChoices = items.some((item) => item.value !== CREATE_ITEM)

  function openCreate() {
    // After the list has closed and handed focus back to the trigger — the dialog then takes it.
    window.setTimeout(() => setCreateOpen(true), 0)
  }

  const createDialog = createAllowed && workspaceId && (
    <CreatePeriodDialog
      workspaceId={workspaceId}
      open={createOpen}
      onOpenChange={setCreateOpen}
      suggestedName={list.suggestedName}
      first={list.periods.length === 0}
      finalFocus={triggerRef}
      onCreated={(period) => {
        if (selectCreated) onValueChange(period.id)
        onCreated?.(period)
      }}
    />
  )

  // One Select element through loading, failure and the list itself, so the trigger node (and its label) stays put.
  const waiting = !workspaceId || list.loading
  const failed = !waiting && list.error !== null && !list.loaded
  const emptyText = list.periods.length === 0 ? "No periods yet" : "No open period"
  const empty = !waiting && !failed && !hasChoices
  const interactive = !waiting && !failed && !empty

  function renderValue(current: string | null) {
    if (waiting) return <span className="text-muted-foreground">{list.loading ? "Loading…" : placeholder}</span>
    if (failed) return <span className="text-muted-foreground">Periods unavailable</span>
    if (empty) return <span className="text-muted-foreground">{emptyText}</span>
    if (current === null || current === undefined || current === "") {
      return <span className="text-muted-foreground">{placeholder}</span>
    }
    if (current === PERIOD_SELECT_ALL && allPeriodsOption) return allLabel
    if (current === PERIOD_SELECT_NONE && noPeriodOption) return noneLabel
    const period = list.findPeriod(current)
    return period ? <PeriodName period={period} showStatus={showStatus} /> : "Unknown period"
  }

  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}>
      {empty && createAllowed ? (
        // No period yet (or none that fits): say so, and let an admin make one right here.
        <>
          <span id={emptyId} className="text-sm text-muted-foreground">
            {emptyText}
          </span>
          <Button
            ref={triggerRef}
            type="button"
            variant="outline"
            size={size === "sm" ? "xs" : "sm"}
            className={cn("gap-1", triggerClassName)}
            disabled={disabled}
            aria-describedby={ariaDescribedBy ? `${emptyId} ${ariaDescribedBy}` : emptyId}
            onClick={() => setCreateOpen(true)}
          >
            <Plus aria-hidden="true" />
            {createLabel}
          </Button>
        </>
      ) : (
        <Select
          items={items}
          value={interactive ? value : null}
          disabled={disabled || !interactive}
          onValueChange={(next) => {
            if (next === null || next === undefined) return
            if (next === CREATE_ITEM) {
              openCreate()
              return
            }
            onValueChange(next)
          }}
        >
          <SelectTrigger
            ref={triggerRef}
            id={id}
            aria-label={label}
            aria-describedby={ariaDescribedBy}
            aria-busy={list.loading || undefined}
            size={size}
            className={cn("max-w-full min-w-40 text-foreground", triggerClassName)}
          >
            <SelectValue className="flex min-w-0 items-center">{renderValue}</SelectValue>
          </SelectTrigger>
          <SelectContent align="start" className="max-w-[min(22rem,calc(100vw-2rem))] min-w-56">
            {allPeriodsOption && <SelectItem value={PERIOD_SELECT_ALL}>{allLabel}</SelectItem>}
            {noPeriodOption && <SelectItem value={PERIOD_SELECT_NONE}>{noneLabel}</SelectItem>}
            {(allPeriodsOption || noPeriodOption) && listed.length > 0 && (
              <SelectPrimitive.Separator className="-mx-1 my-1 h-px bg-border" />
            )}
            {listed.map((period) => (
              <SelectItem key={period.id} value={period.id} disabled={isDisabled?.(period) ?? false}>
                <PeriodName period={period} showStatus={showStatus} />
              </SelectItem>
            ))}
            {createAllowed && (
              <>
                <SelectPrimitive.Separator className="-mx-1 my-1 h-px bg-border" />
                <SelectItem value={CREATE_ITEM} className="text-primary-ink">
                  <span className="flex items-center gap-1.5">
                    <Plus aria-hidden="true" className="size-3.5" />
                    {createLabel}
                  </span>
                </SelectItem>
              </>
            )}
          </SelectContent>
        </Select>
      )}
      {failed && (
        <>
          <p role="alert" className="text-xs text-destructive">
            {list.error}
          </p>
          <Button type="button" variant="ghost" size="xs" className="gap-1" onClick={() => void list.refresh()}>
            <RotateCcw aria-hidden="true" />
            Retry
          </Button>
        </>
      )}
      {createDialog}
    </div>
  )
}
