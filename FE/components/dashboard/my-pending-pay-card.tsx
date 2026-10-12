"use client"

import { useEffect, useState } from "react"
import { AlarmClock, RotateCcw } from "lucide-react"

import { getMyPendingPay } from "@/lib/api"
import type { MyPendingPayResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { formatMoney } from "@/lib/currency"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useEntitlements } from "@/lib/hooks/use-entitlements"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { OVERDUE_PAY_NOTE, overdueNotCountedText } from "@/components/dashboard/pending-pay-format"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/**
 * The signed-in member's OWN pending pay in the active workspace (`GET /payroll/me/pending`): the value of their tasks
 * still in flight, and — spec §4/Q4 — how many of their tasks are Overdue and so not counted, with what they would add.
 * Shown on the profile page next to the payout details, where an editor looks after their pay. Only on plans with
 * payroll (the endpoint's own check), and only once a workspace is open.
 */
export default function MyPendingPayCard() {
  const { profile, workspaceId, workspaces } = useActiveWorkspace()
  const workspace = workspaces.find((w) => w.id === workspaceId) ?? null
  const { hasFeature, loading: planLoading } = useEntitlements(profile?.id ?? null)
  const enabled = !!workspaceId && !planLoading && hasFeature("PAYROLL_FULL")
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = enabled ? `${workspaceId}#${reloadKey}` : null
  const [result, setResult] = useState<{ key: string; data: MyPendingPayResponse | null; error: string | null } | null>(
    null
  )
  const current = result && result.key === requestKey ? result : null

  useEffect(() => {
    if (!requestKey || !workspaceId) return
    let cancelled = false
    getMyPendingPay(workspaceId)
      .then(({ data }) => {
        if (!cancelled) setResult({ key: requestKey, data, error: null })
      })
      .catch((err) => {
        if (!cancelled) setResult({ key: requestKey, data: null, error: apiErrorMessage(err, "Couldn't load your pending pay.") })
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, workspaceId])

  if (!enabled) return null

  const data = current?.data ?? null
  const cycle = data?.month && data.year ? `${MONTHS[data.month - 1]} ${data.year}` : null
  const overdueText = data
    ? overdueNotCountedText(data.overdueExcludedCount, formatMoney(data.overdueExcludedPayout, data.payoutCurrency))
    : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pending pay</CardTitle>
        <CardDescription>
          Your tasks still in progress or in review{workspace?.name ? ` in ${workspace.name}` : ""}
          {cycle ? ` · ${cycle}` : ""}.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {current === null ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading your pending pay">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        ) : current.error || !data ? (
          <div className="flex flex-col items-start gap-2" role="alert">
            <p className="text-sm text-destructive">{current.error ?? "Couldn't load your pending pay."}</p>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setReloadKey((k) => k + 1)}>
              <RotateCcw className="size-3.5" />
              Retry
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-heading text-2xl font-semibold tabular-nums text-foreground">
                {formatMoney(data.pendingPayout, data.payoutCurrency)}
              </span>
              <span className="text-xs text-muted-foreground">
                {data.pendingTaskCount} {data.pendingTaskCount === 1 ? "task" : "tasks"}
              </span>
            </div>
            {overdueText ? (
              <div
                role="note"
                className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-foreground"
              >
                <AlarmClock className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{overdueText}</span>
                  <span className="text-muted-foreground">{OVERDUE_PAY_NOTE}</span>
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{OVERDUE_PAY_NOTE}</p>
            )}
            {data.ratesLive === false && data.payoutCurrency !== "VND" && (
              <p className="text-xs text-muted-foreground">Converted at the fallback exchange rates.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
