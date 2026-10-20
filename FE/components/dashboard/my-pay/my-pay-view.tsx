"use client"

import { useId, useState } from "react"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useEntitlements } from "@/lib/hooks/use-entitlements"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import MyPayTasks from "@/components/dashboard/my-pay/my-pay-tasks"
import {
  MyPayHistory,
  MyPaySummary,
  PAYROLL_FEATURE,
  useMyPendingPay,
} from "@/components/dashboard/my-pending-pay-card"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  const headingId = useId()
  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader>
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          {title}
        </h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">{children}</CardContent>
    </Card>
  )
}

/**
 * My pay (owner decision D2, plan §8.2): what a non-reader of Salary sees at `/dashboard/salary` — their OWN pay on the
 * active board, by payroll period: this period's figures, the tasks that make them up, and their payments. It reads only
 * own-scope routes (`…/payroll/me/pending`, `…/payroll/me/items`, `/users/me/payroll`) and the period list (names and
 * statuses only); no user id goes into any URL, and nothing about pay is kept in the browser.
 */
export default function MyPayView() {
  const { profile, workspaceId, workspaces } = useActiveWorkspace()
  const board = workspaces.find((w) => w.id === workspaceId) ?? null
  const { hasFeature, loading: planLoading } = useEntitlements(profile?.id ?? null)
  const enabled = !!workspaceId && !planLoading && hasFeature(PAYROLL_FEATURE)
  const periods = usePayrollPeriods(workspaceId, { enabled })
  // The picked period, for this board only (a board switch goes back to the newest open period).
  const [picked, setPicked] = useState<{ workspaceId: string; periodId: string } | null>(null)
  const pickedId = picked && picked.workspaceId === workspaceId ? picked.periodId : null
  const { current, reload } = useMyPendingPay(workspaceId, pickedId, enabled)
  const pickerId = useId()

  const noPeriod = periods.loaded && periods.periods.length === 0
  const data = current?.data ?? null
  const shownPeriodId = pickedId ?? data?.payrollPeriodId ?? null
  // No period to show tasks of: the board has none, or none is open and none was picked (the figures say so).
  const showTasks = !noPeriod && !(data !== null && data.payrollPeriodId === null)

  const header = (
    <header className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <h1 className="font-heading text-2xl font-semibold text-foreground">My pay</h1>
        <HelpTip
          topic="My pay"
          content={[
            `Your own pay${board?.name ? ` in ${board.name}` : ""}, by payroll period. Other people's pay isn't shown here.`,
            ...(noPeriod ? ["Your pay shows here once an admin creates a payroll period."] : []),
          ]}
        />
      </div>
      {board?.name && <p className="text-sm text-muted-foreground">{board.name}</p>}
    </header>
  )

  if (!workspaceId) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <p className="text-sm text-muted-foreground">Open a board to see your pay.</p>
      </div>
    )
  }

  if (planLoading) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading your pay">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-56" />
        </div>
      </div>
    )
  }

  if (!enabled) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <p className="text-sm text-muted-foreground">Your agency&apos;s plan doesn&apos;t include payroll.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {header}
        {!noPeriod && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={pickerId} className="text-sm text-muted-foreground">
              Period
            </label>
            <PeriodSelect
              id={pickerId}
              workspaceId={workspaceId}
              value={shownPeriodId}
              onValueChange={(next) => setPicked({ workspaceId, periodId: next })}
              size="sm"
              placeholder="Newest open period"
            />
          </div>
        )}
      </div>

      <SectionCard title="This period">
        <MyPaySummary current={current} noPeriod={noPeriod} onRetry={reload} />
      </SectionCard>

      {showTasks && <MyPayTasks workspaceId={workspaceId} periodId={pickedId} />}

      <SectionCard title="Your payments">
        <MyPayHistory workspaceId={workspaceId} />
      </SectionCard>
    </div>
  )
}
