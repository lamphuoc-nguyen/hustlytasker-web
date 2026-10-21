"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CalendarClock, ShieldAlert, Trophy, type LucideIcon } from "lucide-react"

import { ApiError, getPayrollPeriodRanking } from "@/lib/api"
import type { PayrollPeriod, PayrollPeriodRanking, PayrollRankingRow } from "@/lib/api"
import { canManageWorkspace } from "@/lib/access"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { formatMoney } from "@/lib/currency"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { cn, getInitials } from "@/lib/utils"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { signedMoney } from "@/components/dashboard/salary/discrepancies-panel"
import { PAYROLL_SETTINGS_HREF } from "@/components/dashboard/settings/payroll-settings-panel"
import { editorName, formatDay } from "@/components/dashboard/salary/salary-format"
import { PageError } from "@/components/errors/page-error"
import { Badge } from "@/components/reui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"

/** How many positions get the top marking. */
const TOP = 3

/**
 * The period the Monthly rank opens on: the newest one that has a ranking (LOCKED or CLOSED — the list is newest
 * first), else the newest period. Null when the workspace has none.
 */
export function rankDefaultPeriodId(periods: readonly PayrollPeriod[]): string | null {
  return (periods.find((p) => p.status !== "OPEN") ?? periods[0])?.id ?? null
}

/**
 * The account may not read pay: the server's generic 1103 (or a 403 without a code) on a payroll read. Other 403 codes —
 * the plan's 1270/1271/1272 — keep their own English message (the error branch), as on the Salary page.
 */
function isAccessDenied(err: unknown): boolean {
  return apiErrorCode(err) === 1103 || (err instanceof ApiError && err.status === 403 && err.code === undefined)
}

/**
 * Round E2: a row whose position is not the bonus tier it was given at Lock — the ranking counts adjustments, or the period
 * comes from the old app (its bonuses followed the old app's own ranking). The table then says why, once.
 */
export function hasBonusRankMismatch(rows: readonly PayrollRankingRow[]): boolean {
  return rows.some((row) => row.bonus != null && row.bonus.rank !== row.position)
}

/** What the table calls an editor — the Salary page's name for them. */
function rowName(row: PayrollRankingRow): string {
  return row.displayName || editorName(row)
}

/**
 * Reports › Monthly rank (round E, owner decision 2026-10-14): one payroll period's ranking of editors — tasks, base pay,
 * the bonus given at Lock ("Calculate bonuses") and the total. Round E2 (owner answers of 2026-10-14): every period is
 * ranked by money (old-app ones too); adjustments count only when the workspace's "Count adjustments in the Monthly rank"
 * setting is on — the tab says which, links workspace admins to the setting, and shows an "Adjustments" column only then.
 * Pay figures, so it follows the Salary page's access (team owner and admins). An open period has no ranking yet; a
 * workspace may have no period.
 */
export default function MonthlyRankView() {
  const { profile, workspaceId, workspaceRole } = useActiveWorkspace()
  // `role` is only unknown outside "my profiles"; then the server decides (1103 → the same notice).
  const readBlocked = profile?.role != null && profile.role !== "OWNER" && profile.role !== "ADMIN"

  if (!workspaceId) {
    return <p className="text-sm text-muted-foreground">Pick a folder to see its ranking.</p>
  }
  if (readBlocked) return <NoPayrollAccess />
  return (
    <RankForWorkspace
      key={workspaceId}
      workspaceId={workspaceId}
      canChangeSetting={canManageWorkspace(workspaceRole)}
    />
  )
}

function RankForWorkspace({ workspaceId, canChangeSetting }: { workspaceId: string; canChangeSetting: boolean }) {
  const periods = usePayrollPeriods(workspaceId)
  const [picked, setPicked] = useState<string | null>(null)
  // The picked period while the list has it (or isn't in yet); else the newest one with a ranking, else the newest.
  const periodId =
    picked !== null && (!periods.loaded || periods.findPeriod(picked)) ? picked : rankDefaultPeriodId(periods.periods)

  const [result, setResult] = useState<{ key: string; data: PayrollPeriodRanking } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string; denied: boolean } | null>(null)
  const [retry, setRetry] = useState(0)
  const key = periodId ? `${workspaceId}|${periodId}|${retry}` : null

  useEffect(() => {
    if (!key || !periodId) return
    let cancelled = false
    getPayrollPeriodRanking(workspaceId, periodId).then(
      ({ data }) => {
        if (!cancelled) setResult({ key, data })
      },
      (err: unknown) => {
        if (cancelled) return
        setFailure({
          key,
          message: apiErrorMessage(err, "Couldn't load the ranking. Please try again."),
          denied: isAccessDenied(err),
        })
      }
    )
    return () => {
      cancelled = true
    }
  }, [key, workspaceId, periodId])

  const data = result && result.key === key ? result.data : null
  const failed = failure && failure.key === key ? failure : null

  if (periods.loading) {
    return <TableSkeleton />
  }
  if (!periods.loaded) {
    return (
      <PageError
        title="Couldn't load the payroll periods"
        message={periods.error ?? "Please try again."}
        onRetry={() => void periods.refresh()}
      />
    )
  }
  if (periods.periods.length === 0) {
    return (
      <EmptyNote
        icon={CalendarClock}
        title="No payroll periods yet."
        tip={{ topic: "payroll periods", content: "Each one is ranked when its bonuses are calculated." }}
      >
        Periods are created on the Salary page.
      </EmptyNote>
    )
  }
  if (failed?.denied) return <NoPayrollAccess />

  const listed = periods.findPeriod(periodId)
  const lockedOn = formatDay(data?.period.lockedAt ?? listed?.lockedAt)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <PeriodSelect
          workspaceId={workspaceId}
          value={periodId}
          onValueChange={setPicked}
          ariaLabel="Ranking period"
          triggerClassName="h-9 w-56 max-w-full"
        />
        {data?.rankingAvailable && !data.fromOldApp && lockedOn && (
          <span className="text-xs text-muted-foreground">Ranked when bonuses were calculated on {lockedOn}</span>
        )}
        {data?.rankingAvailable && data.fromOldApp && (
          <span className="text-xs text-muted-foreground">Locked in the old app</span>
        )}
      </div>

      {data && <AdjustmentsMode counted={data.adjustmentsCounted} canChange={canChangeSetting} />}

      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <FormAlert variant="error">{failed.message}</FormAlert>
          <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </Button>
        </div>
      ) : !data ? (
        <TableSkeleton />
      ) : !data.rankingAvailable ? (
        <EmptyNote icon={Trophy} title="The ranking appears once this period is locked (Calculate bonuses).">
          {data.period.name} is still open. Calculate its bonuses on the Salary page to rank its editors.
        </EmptyNote>
      ) : data.rows.length === 0 ? (
        <EmptyNote
          icon={Trophy}
          title="Nobody is ranked in this period."
          tip={{
            topic: "this ranking",
            content: data.adjustmentsCounted
              ? "Its snapshot holds no completed task with an editor and the period has no adjustment, so there is nothing to rank."
              : "Its snapshot holds no completed task with an editor, so there is nothing to rank. The Salary page shows any adjustments.",
          }}
        />
      ) : (
        <RankTable data={data} />
      )}
    </div>
  )
}

/** One line under the period picker: whether this ranking counts adjustments, and where that is set. */
function AdjustmentsMode({ counted, canChange }: { counted: boolean; canChange: boolean }) {
  return (
    <p className="text-xs text-muted-foreground">
      {counted ? "Adjustments are counted in this ranking." : "Adjustments aren't counted in this ranking."}
      {canChange && (
        <>
          {" "}
          <Link href={PAYROLL_SETTINGS_HREF} className="font-medium text-foreground underline underline-offset-2">
            Change in Folder settings
          </Link>
        </>
      )}
    </p>
  )
}

/** How the table is ordered (and, for an old-app period, where its figures come from) — the tip on its title. */
function rankOrderText(data: Pick<PayrollPeriodRanking, "fromOldApp" | "adjustmentsCounted">): string[] {
  return [
    ...(data.fromOldApp ? ["This period was locked in the old app: its figures and bonuses come from the old app's data."] : []),
    data.adjustmentsCounted
      ? "Ranked by base pay plus adjustments, then by number of tasks."
      : `Ranked by base pay${data.fromOldApp ? "" : " (the completed tasks the bonus calculation counted)"}, then by number of tasks. The Salary page shows what each editor is paid, adjustments included.`,
  ]
}

/** Why a position can differ from the bonus rank — said only when one does. */
function bonusRankNote(fromOldApp: boolean): string {
  return fromOldApp
    ? "Bonuses were given by the old app when it locked this period, so a position here can differ from the bonus rank."
    : "Bonuses were given at lock by task pay only, so a position here can differ from the bonus rank."
}

function RankTable({ data }: { data: PayrollPeriodRanking }) {
  const editors = data.totals.editorCount
  const withAdjustments = data.adjustmentsCounted
  const mismatch = hasBonusRankMismatch(data.rows)
  return (
    <Card className="w-full min-w-0 gap-0 p-0">
      <CardHeader className="gap-1 px-4 py-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <CardTitle className="text-sm font-medium">{data.period.name}</CardTitle>
          <HelpTip topic="the ranking order" content={rankOrderText(data)} />
        </div>
        <CardDescription className="text-xs">
          {editors} {editors === 1 ? "editor" : "editors"} ranked · {formatMoney(data.totals.total, "VND")} in all
          {data.totals.bonus > 0 ? `, ${formatMoney(data.totals.bonus, "VND")} of it bonuses` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="border-t px-0">
        {/* Scrolls inside its own box on a phone; the page never scrolls sideways. */}
        <div className="overflow-x-auto" role="region" aria-label={`${data.period.name} ranking`} tabIndex={0}>
          <table className={cn("w-full border-collapse text-sm", withAdjustments ? "min-w-[760px]" : "min-w-[640px]")}>
            <caption className="sr-only">
              Monthly rank of {data.period.name}: position, editor, completed tasks, base pay,
              {withAdjustments ? " adjustments," : ""} bonus and total, in dong.
            </caption>
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th scope="col" className="w-14 px-4 py-2 text-left font-medium">
                  #
                </th>
                <th scope="col" className="px-2 py-2 text-left font-medium">
                  Editor
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Tasks
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Base pay
                </th>
                {withAdjustments && (
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    Adjustments
                  </th>
                )}
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Bonus
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <RankRow key={row.userId} row={row} withAdjustments={withAdjustments} />
              ))}
            </tbody>
          </table>
        </div>
        {/* Seen in the table (a Rank under Bonus that isn't the row's #), so it is said there; the why is in the tip. */}
        {mismatch && (
          <div className="flex items-center gap-1.5 border-t border-border px-4 py-2.5 text-xs">
            <p className="font-medium text-foreground">A position here can differ from the bonus rank.</p>
            <HelpTip topic="the bonus rank" content={bonusRankNote(data.fromOldApp)} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function RankRow({ row, withAdjustments }: { row: PayrollRankingRow; withAdjustments: boolean }) {
  const top = row.position <= TOP
  const name = rowName(row)
  const adjustments = row.adjustmentsVnd ?? 0
  return (
    <tr className="border-b border-border last:border-b-0" data-top={top || undefined}>
      <td className="px-4 py-2.5 align-middle">
        {top ? (
          <>
            <Badge variant="primary-light" size="lg" radius="full" className="tabular-nums">
              {row.position}
            </Badge>
            <span className="sr-only">, top {TOP}</span>
          </>
        ) : (
          <span className="pl-1.5 text-muted-foreground tabular-nums">{row.position}</span>
        )}
      </td>
      <th scope="row" className="px-2 py-2.5 text-left font-normal">
        <span className="flex min-w-0 items-center gap-2.5">
          <Avatar size="sm">
            {row.avatarUrl && <AvatarImage src={row.avatarUrl} alt="" />}
            <AvatarFallback>{getInitials(name)}</AvatarFallback>
          </Avatar>
          <span className={cn("truncate text-foreground", top && "font-medium")}>{name}</span>
        </span>
      </th>
      <td className="px-2 py-2.5 text-right tabular-nums">{row.totalTasks}</td>
      <td className="px-2 py-2.5 text-right tabular-nums">{formatMoney(row.baseVnd, "VND")}</td>
      {withAdjustments && (
        <td className="px-2 py-2.5 text-right tabular-nums">
          {/* 0 is shown as 0 đ, never as "none": the server sends 0 both for no adjustment and for adjustments that
              net to 0 (an editor listed for adjustments only can have a net 0). */}
          <span className={cn(adjustments < 0 && "text-destructive", adjustments === 0 && "text-muted-foreground")}>
            {signedMoney(adjustments)}
          </span>
        </td>
      )}
      <td className="px-2 py-2.5 text-right">
        {row.bonus ? (
          <span className="flex flex-col items-end">
            <span className="font-medium tabular-nums text-foreground">{formatMoney(row.bonus.amount, "VND")}</span>
            <span className="text-xs text-muted-foreground">
              Rank {row.bonus.rank} · {row.bonus.percent}%
            </span>
          </span>
        ) : (
          <span className="text-muted-foreground">
            <span aria-hidden="true">—</span>
            <span className="sr-only">No bonus</span>
          </span>
        )}
      </td>
      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground">
        {formatMoney(row.total, "VND")}
      </td>
    </tr>
  )
}

function TableSkeleton() {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border p-4" aria-busy="true" aria-label="Loading the ranking">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-6 rounded-full" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  )
}

function EmptyNote({
  icon: Icon,
  title,
  tip,
  children,
}: {
  icon: LucideIcon
  title: string
  /** The explanation, behind a (?) after the title; the line under it keeps only what to do. */
  tip?: { topic: string; content: string }
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="flex max-w-md items-center justify-center gap-1.5">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {tip && <HelpTip topic={tip.topic} content={tip.content} />}
      </div>
      {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
    </div>
  )
}

function NoPayrollAccess() {
  return (
    <EmptyNote
      icon={ShieldAlert}
      title="Monthly rank is for the agency's Owners and Admins"
      tip={{ topic: "Monthly rank access", content: "The ranking shows pay, so it has the Salary page's access." }}
    >
      Ask the agency Owner to make you an agency Admin if you need to see it.
    </EmptyNote>
  )
}
