"use client"

import Link from "next/link"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"

import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { cn, MONTH_LABELS } from "@/lib/utils"
import { Badge } from "@/components/reui/badge"
import { netSalaryTrend } from "@/lib/mock/dashboard"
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
    label: "Net salary",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig

function formatMonth(date: string) {
  return MONTH_LABELS[Number(date.slice(5, 7)) - 1]
}

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
})

export default function NetSalaryCard({
  preset = "comfortable",
}: {
  // Optional so this card also works standalone, without a size-preset
  // concept, outside the board widgets panel.
  preset?: BoardWidgetSizePreset
}) {
  const current = netSalaryTrend.at(-1)!
  const previous = netSalaryTrend.at(-2)!
  const diff = current.netSalary - previous.netSalary
  const trendPct = previous.netSalary === 0 ? 0 : (diff / previous.netSalary) * 100
  const isUp = diff >= 0
  const TrendIcon = isUp ? TrendingUpIcon : TrendingDownIcon

  // This is the one widget without a `fitWidthPx` (see WIDGETS in
  // board-widgets-panel.tsx) — it already fills the row in "comfortable",
  // so "expanded" forcing full width again is a no-op for it specifically.
  // Show more months and a taller chart instead, so "expanded" still means
  // something here: more real content, not blank space.
  const isExpanded = preset === "expanded"
  const monthsShown = isExpanded ? 12 : 6
  const chartHeightClass = isExpanded ? "h-[180px]" : "h-[100px]"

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
          <Badge variant={isUp ? "success-light" : "destructive-light"}>
            <TrendIcon aria-hidden="true" />
            {isUp ? "+" : ""}
            {trendPct.toFixed(1)}%
          </Badge>
        </CardTitle>
        <CardDescription>
          {currencyFormatter.format(current.netSalary)} this month
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig} className={cn("aspect-auto w-full", chartHeightClass)}>
          <BarChart
            accessibilityLayer
            data={netSalaryTrend.slice(-monthsShown)}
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
                        {currencyFormatter.format(Number(value))}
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
    </Card>
  )
}
