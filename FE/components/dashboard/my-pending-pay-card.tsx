"use client"

import { useCallback, useEffect, useId, useState } from "react"
import Link from "next/link"
import { AlarmClock, ArrowRight, CheckCircle2, RotateCcw } from "lucide-react"

import { getMyPayrollHistory, getMyPendingPay } from "@/lib/api"
import type { MyPendingPayResponse, PayrollResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { formatMoney } from "@/lib/currency"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useEntitlements } from "@/lib/hooks/use-entitlements"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { canReadPayroll } from "@/lib/payroll-access"
import { periodStatusLabel } from "@/lib/payroll-periods"
import { Badge } from "@/components/reui/badge"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { formatDay, paidOutText } from "@/components/dashboard/salary/salary-format"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { OVERDUE_PAY_NOTE, overdueNotCountedText } from "@/components/dashboard/pending-pay-format"

/** How many payments the history shows before "Show all". */
const HISTORY_SHOWN = 5

/** The plan feature every payroll read needs (`PayrollAccessGuard.FEATURE`). */
export const PAYROLL_FEATURE = "PAYROLL_FULL"

function Block({ title, tip, children }: { title: string; tip: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5 rounded-lg border border-border px-3 py-2.5">
      <div className="flex items-center gap-1.5">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        <HelpTip topic={title} content={tip} />
      </div>
      {children}
    </section>
  )
}

function Amount({ value, count }: { value: string; count: number }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="font-heading text-xl font-semibold tabular-nums text-foreground">{value}</span>
      <span className="text-xs text-muted-foreground">
        {count} {count === 1 ? "task" : "tasks"}
      </span>
    </div>
  )
}

/** One payment of the history: the period, what was paid and when — and, once reverted, when and why. */
function HistoryRow({ payment }: { payment: PayrollResponse }) {
  const reverted = payment.status === "REVERTED"
  const paidAt = formatDay(payment.paidAt ?? payment.createdAt)
  return (
    <li className="flex flex-col gap-0.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-foreground">
          {payment.periodName ?? "Earlier period"}
        </span>
        <span className="flex items-center gap-2">
          <span className={reverted ? "text-sm text-muted-foreground line-through tabular-nums" : "text-sm tabular-nums"}>
            {paidOutText(payment)}
          </span>
          {/* 12 px statuses (plan §2.5). Paid is neutral with a check (emerald text on its tint is under 4.5:1 in light). */}
          {reverted ? (
            <Badge variant="destructive-light" radius="full">
              Reverted
            </Badge>
          ) : (
            <Badge variant="outline" radius="full" className="text-foreground">
              <CheckCircle2 aria-hidden="true" />
              Paid
            </Badge>
          )}
        </span>
      </div>
      <span className="text-xs text-muted-foreground">
        {paidAt ? `Paid ${paidAt}` : "Paid"}
        {payment.bonus > 0 ? ` · includes a ${formatMoney(payment.bonus, "VND")} bonus` : ""}
      </span>
      {reverted && (
        <span className="text-xs text-muted-foreground">
          Reverted{payment.revertedAt ? ` on ${formatDay(payment.revertedAt)}` : ""}
          {payment.revertReason ? `: ${payment.revertReason}` : ""}
        </span>
      )}
    </li>
  )
}

/** The caller's own pay of one period, as read: null while the read runs. */
export interface MyPendingPayRead {
  data: MyPendingPayResponse | null
  error: string | null
}

/**
 * Reads the signed-in member's OWN pay (`GET …/payroll/me/pending`) for one period of `workspaceId` — `periodId` null =
 * the newest OPEN period, as the server picks. Nothing is read while `enabled` is false. `reload` reads it again;
 * `reloadKey` counts the reloads (the card's history follows it).
 */
export function useMyPendingPay(workspaceId: string | null, periodId: string | null, enabled: boolean) {
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = enabled && workspaceId ? `${workspaceId}#${periodId ?? ""}#${reloadKey}` : null
  const [result, setResult] = useState<({ key: string } & MyPendingPayRead) | null>(null)
  const current: MyPendingPayRead | null = result && result.key === requestKey ? result : null

  useEffect(() => {
    if (!requestKey || !workspaceId) return
    let cancelled = false
    getMyPendingPay(workspaceId, periodId ?? undefined)
      .then(({ data }) => {
        if (!cancelled) setResult({ key: requestKey, data, error: null })
      })
      .catch((err) => {
        if (!cancelled) setResult({ key: requestKey, data: null, error: apiErrorMessage(err, "Couldn't load your pay.") })
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, workspaceId, periodId])

  const reload = useCallback(() => setReloadKey((k) => k + 1), [])
  return { current, reload, reloadKey }
}

/**
 * The figures of one period (plan §2.6): In progress (Overdue tasks left out, and said so), Approved not yet paid (by
 * brand), Paid for this period — with the loading, failed (Retry) and no-period states.
 */
export function MyPaySummary({
  current,
  noPeriod,
  onRetry,
}: {
  current: MyPendingPayRead | null
  /** The board has no payroll period at all. */
  noPeriod: boolean
  onRetry: () => void
}) {
  if (current === null) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading your pay">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-56" />
      </div>
    )
  }
  const data = current.data
  if (current.error || !data) {
    return (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p className="text-sm text-destructive">{current.error ?? "Couldn't load your pay."}</p>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onRetry}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Retry
        </Button>
      </div>
    )
  }
  if (data.payrollPeriodId === null) {
    return (
      <p className="text-sm text-muted-foreground">
        {noPeriod
          ? "This workspace has no payroll period yet."
          : "No payroll period is open right now. Pick a period to see your pay in it."}
      </p>
    )
  }
  const overdueText = overdueNotCountedText(
    data.overdueExcludedCount,
    formatMoney(data.overdueExcludedPayout, data.payoutCurrency)
  )
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {data.periodName}
        {data.periodStatus ? ` · ${periodStatusLabel(data.periodStatus)}` : ""}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {/* PENDING_PAY on the server: Assigned and Waiting to assign count here too, not only "In progress" and review. */}
        <Block title="In progress" tip="Your tasks of this period that aren't completed yet, except Overdue ones.">
          <Amount value={formatMoney(data.pendingPayout, data.payoutCurrency)} count={data.pendingTaskCount} />
          {overdueText ? (
            <p role="note" className="flex items-start gap-1.5 text-xs text-foreground">
              <AlarmClock className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
              <span>
                <span className="font-medium">{overdueText}.</span>{" "}
                <span className="text-muted-foreground">{OVERDUE_PAY_NOTE}</span>
              </span>
            </p>
          ) : null}
        </Block>
        <Block
          title="Approved, not yet paid"
          tip="Completed work of this period, paid once the period is locked and your payment is recorded."
        >
          {data.paid && data.approvedTaskCount === 0 ? (
            <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Paid for this period
            </p>
          ) : (
            <>
              <Amount value={formatMoney(data.approvedPayout, data.payoutCurrency)} count={data.approvedTaskCount} />
              {data.approvedBonus > 0 && (
                <p className="text-xs text-muted-foreground">Includes a {formatMoney(data.approvedBonus, "VND")} bonus.</p>
              )}
              {data.approvedByBrand.length > 0 && (
                <ul className="flex flex-col gap-0.5 text-xs">
                  {data.approvedByBrand.map((brand, index) => (
                    <li key={`${brand.brandName ?? ""}-${index}`} className="flex justify-between gap-3">
                      <span className="truncate text-foreground">
                        {brand.brandName ?? "No brand"}
                        <span className="text-muted-foreground"> · {brand.taskCount}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {formatMoney(brand.revenue, "VND")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {data.periodStatus !== "OPEN" && (
                <p className="text-xs text-muted-foreground">
                  Locked in for this period, waiting for your payment to be recorded.
                </p>
              )}
            </>
          )}
        </Block>
      </div>
      {data.payoutCurrency !== "VND" && (
        <div className="flex items-center gap-1.5">
          <p className="text-xs text-muted-foreground">
            In {data.payoutCurrency} at today&apos;s rate
            {data.ratesLive === false ? " (fallback rates)" : ""}.
          </p>
          <HelpTip topic="the exchange rate" content="A payment converts at the rate of its own day." />
        </div>
      )}
    </div>
  )
}

/**
 * The caller's own payments on `workspaceId` (`GET /users/me/payroll`, filtered to that board): Paid / Reverted, date,
 * amount, reason — with its own Retry. `reloadToken` reads it again when it changes.
 */
export function MyPayHistory({ workspaceId, reloadToken = 0 }: { workspaceId: string; reloadToken?: number }) {
  const [history, setHistory] = useState<{ key: string; rows: PayrollResponse[] | null; error: string | null } | null>(
    null
  )
  // The payment history has its own Retry: reading it again needn't read the pay figures again.
  const [historyReload, setHistoryReload] = useState(0)
  const historyKey = `history#${reloadToken}#${historyReload}`
  const currentHistory = history && history.key === historyKey ? history : null
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let cancelled = false
    getMyPayrollHistory()
      .then(({ data }) => {
        if (!cancelled) setHistory({ key: historyKey, rows: data ?? [], error: null })
      })
      .catch((err) => {
        if (!cancelled) {
          setHistory({ key: historyKey, rows: null, error: apiErrorMessage(err, "Couldn't load your payments.") })
        }
      })
    return () => {
      cancelled = true
    }
  }, [historyKey])

  if (currentHistory === null) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-4 w-48" />
        <span className="sr-only">Loading your payments</span>
      </div>
    )
  }
  if (currentHistory.error) {
    return (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p className="text-xs text-destructive">{currentHistory.error}</p>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          aria-label="Retry loading your payments"
          onClick={() => setHistoryReload((k) => k + 1)}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Retry
        </Button>
      </div>
    )
  }
  const payments = (currentHistory.rows ?? []).filter((p) => p.workspaceId === workspaceId)
  if (payments.length === 0) {
    return <p className="text-xs text-muted-foreground">No payment recorded for you in this workspace yet.</p>
  }
  const visiblePayments = showAll ? payments : payments.slice(0, HISTORY_SHOWN)
  return (
    <>
      <ul className="flex flex-col divide-y divide-border">
        {visiblePayments.map((payment) => (
          <HistoryRow key={payment.id} payment={payment} />
        ))}
      </ul>
      {payments.length > HISTORY_SHOWN && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `Show all ${payments.length}`}
        </Button>
      )}
    </>
  )
}

export interface MyPendingPayCardProps {
  /**
   * Controlled period (optional): the period to show (null = the server's default, the newest OPEN one). Only read
   * when `onPeriodChange` is given; without it the card keeps its own pick, as on the Profile page.
   */
  periodId?: string | null
  /** Called with the period picked in the card's picker. Giving it makes the period controlled. */
  onPeriodChange?: (periodId: string) => void
}

/**
 * "My pay" — the signed-in member's OWN pay in the active workspace, by payroll period (plan §2.6): what is in progress
 * (Overdue tasks left out, and said so), what is approved but not paid yet (by brand), and the payments recorded for
 * them (reverted ones too). Only their own figures. On plans with payroll, once a workspace is open. Its parts
 * (`useMyPendingPay`, `MyPaySummary`, `MyPayHistory`) also build the My pay page (`components/dashboard/my-pay`).
 *
 * CO-12 (owner default Q4): the card stays a summary and links to the full screen at `/dashboard/salary`, named after what
 * that route shows this person (`canReadPayroll`, the route's own rule): "My pay" for a non-reader, "Salary" for a
 * payroll reader. While that isn't known, no link — it never promises a screen the route won't show.
 */
export default function MyPendingPayCard({ periodId, onPeriodChange }: MyPendingPayCardProps = {}) {
  const { profile, workspaceId, workspaces, access } = useActiveWorkspace()
  const reader = canReadPayroll({ profileRole: profile?.role, access })
  const workspace = workspaces.find((w) => w.id === workspaceId) ?? null
  const { hasFeature, loading: planLoading } = useEntitlements(profile?.id ?? null)
  const enabled = !!workspaceId && !planLoading && hasFeature(PAYROLL_FEATURE)
  const periods = usePayrollPeriods(workspaceId, { enabled })
  const [picked, setPicked] = useState<{ workspaceId: string; periodId: string } | null>(null)
  const controlled = onPeriodChange !== undefined
  const pickedId = controlled
    ? (periodId ?? null)
    : picked && picked.workspaceId === workspaceId
      ? picked.periodId
      : null
  const { current, reload, reloadKey } = useMyPendingPay(workspaceId, pickedId, enabled)
  const pickerId = useId()

  if (!enabled || !workspaceId) return null

  const data = current?.data ?? null
  const shownPeriodId = pickedId ?? data?.payrollPeriodId ?? null
  const noPeriod = periods.loaded && periods.periods.length === 0

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-1.5">
          <CardTitle>My pay</CardTitle>
          <HelpTip
            topic="My pay"
            content={[
              `Your own pay${workspace?.name ? ` in ${workspace.name}` : ""}, by payroll period. Other people's pay isn't shown here.`,
              ...(noPeriod ? ["Your pay shows here once an admin creates a payroll period."] : []),
            ]}
          />
        </div>
        {workspace?.name && <CardDescription>{workspace.name}</CardDescription>}
        {reader !== "unknown" && (
          <CardAction>
            <Link href="/dashboard/salary" className={buttonVariants({ variant: "outline", size: "sm" })}>
              {reader ? "Open Salary" : "Open My pay"}
              <ArrowRight aria-hidden="true" />
            </Link>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!noPeriod && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={pickerId} className="text-sm text-muted-foreground">
              Period
            </label>
            <PeriodSelect
              id={pickerId}
              workspaceId={workspaceId}
              value={shownPeriodId}
              onValueChange={(next) => {
                if (onPeriodChange) onPeriodChange(next)
                else setPicked({ workspaceId, periodId: next })
              }}
              size="sm"
              placeholder="Newest open period"
            />
          </div>
        )}

        <MyPaySummary current={current} noPeriod={noPeriod} onRetry={reload} />

        <section className="flex flex-col gap-1" aria-labelledby={`${pickerId}-history`}>
          <h3 id={`${pickerId}-history`} className="text-sm font-medium text-foreground">
            Paid
          </h3>
          <MyPayHistory workspaceId={workspaceId} reloadToken={reloadKey} />
        </section>
      </CardContent>
    </Card>
  )
}
