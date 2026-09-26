"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"

import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { cn, MONTH_LABELS } from "@/lib/utils"
import { formatVnd } from "@/lib/format-money"
import { ApiError, getMyPayrollHistory } from "@/lib/api"
import type { PayrollResponse } from "@/lib/api"
import { Badge } from "@/components/reui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"

const chartConfig = {
  netSalary: {
    label: "Paid",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig

const MONTHS_TRACKED = 12

interface MonthPoint {
  date: string
  netSalary: number
}

function formatMonth(date: string) {
  return MONTH_LABELS[Number(date.slice(5, 7)) - 1]
}

/**
 * The trailing `MONTHS_TRACKED` payroll months ending with `now`'s month,
 * each summed across workspaces — 0 for a month with nothing paid.
 */
function monthlyTotals(rows: PayrollResponse[], now: Date): MonthPoint[] {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const key = `${row.year}-${String(row.month).padStart(2, "0")}`
    totals.set(key, (totals.get(key) ?? 0) + row.totalAmount)
  }
  const points: MonthPoint[] = []
  for (let i = MONTHS_TRACKED - 1; i >= 0; i--) {
    const month = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`
    points.push({ date: `${key}-01`, netSalary: totals.get(key) ?? 0 })
  }
  return points
}

/** The signed-in user's recorded pay per payroll month (`GET /users/me/payroll`). */
export default function NetSalaryCard({
  preset = "comfortable",
}: {
  // Optional so this card also works standalone, without a size-preset
  // concept, outside the board widgets panel.
  preset?: BoardWidgetSizePreset
}) {
  const [points, setPoints] = useState<MonthPoint[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const { data } = await getMyPayrollHistory()
        if (!cancelled) setPoints(monthlyTotals(data, new Date()))
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Couldn't load your pay history.")
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  // This is the one widget without a `fitWidthPx` (see WIDGETS in
  // board-widgets-panel.tsx) — it already fills the row in "comfortable",
  // so "expanded" forcing full width again is a no-op for it specifically.
  // Show more months and a taller chart instead, so "expanded" still means
  // something here: more real content, not blank space.
  const isExpanded = preset === "expanded"
  const monthsShown = isExpanded ? 12 : 6
  const chartHeightClass = isExpanded ? "h-[180px]" : "h-[100px]"

  const current = points?.at(-1)
  const previous = points?.at(-2)
  const hasTrend = Boolean(current && previous && previous.netSalary > 0)
  const diff = current && previous ? current.netSalary - previous.netSalary : 0
  const trendPct = hasTrend && previous ? (diff / previous.netSalary) * 100 : 0
  const isUp = diff >= 0
  const TrendIcon = isUp ? TrendingUpIcon : TrendingDownIcon
  const nothingPaid = Boolean(points && points.every((point) => point.netSalary === 0))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/salary"
            className="transition-colors hover:text-primary hover:underline"
          >
            Net Salary
          </Link>
          {hasTrend && (
            <Badge variant={isUp ? "success-light" : "destructive-light"}>
              <TrendIcon aria-hidden="true" />
              {isUp ? "+" : ""}
              {trendPct.toFixed(1)}%
            </Badge>
          )}
        </CardTitle>
        <CardDescription className={cn(error && "text-destructive")}>
          {error
            ? error
            : !points
              ? "Loading..."
              : nothingPaid
                ? "No payments recorded in the last 12 months"
                : `${formatVnd(current?.netSalary ?? 0)} paid this month`}
        </CardDescription>
      </CardHeader>
      {points && !nothingPaid && (
        <CardContent>
          <ChartContainer config={chartConfig} className={cn("aspect-auto w-full", chartHeightClass)}>
            <BarChart
              accessibilityLayer
              data={points.slice(-monthsShown)}
              margin={{ left: 0, right: 0, top: 4, bottom: 0 }}
            >
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                // Not `minTickGap` — Recharts' auto tick-selection under a gap
                // constraint reliably dropped the FIRST tick even with plenty
                // of room (5 of 6 months showing, then 11 of 12), which read
                // as the whole axis being shifted by one month. `interval={0}`
                // forces every data point to get a tick, no auto-skipping.
                interval={0}
                fontSize={11}
                tickFormatter={formatMonth}
              />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    indicator="dot"
                    labelFormatter={(value) => formatMonth(value as string)}
                    formatter={(value, name) => (
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-muted-foreground">
                          {chartConfig[name as keyof typeof chartConfig]?.label || name}
                        </span>
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatVnd(Number(value))}
                        </span>
                      </div>
                    )}
                  />
                }
              />
              <Bar dataKey="netSalary" fill="var(--color-netSalary)" radius={4} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      )}
    </Card>
  )
}
