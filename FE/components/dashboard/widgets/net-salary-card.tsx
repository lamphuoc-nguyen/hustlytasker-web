"use client"

import * as React from "react"
import { Wallet } from "lucide-react"
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts"

import { Card } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import WidgetCardHeader from "@/components/dashboard/widget-card-header"
import TrendBadge from "@/components/dashboard/trend-badge"
import { netSalaryTrend } from "@/lib/mock/dashboard"

const chartConfig = {
  netSalary: {
    label: "Net salary",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig

const RANGE_OPTIONS = [
  { value: "3", label: "3 months" },
  { value: "6", label: "6 months" },
  { value: "12", label: "12 months" },
]

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]

function formatMonth(date: string) {
  return MONTH_LABELS[Number(date.slice(5, 7)) - 1]
}

function formatMonthYear(date: string) {
  return `${formatMonth(date)} ${date.slice(0, 4)}`
}

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

export default function NetSalaryCard() {
  const [range, setRange] = React.useState("6")

  const filteredData = netSalaryTrend.slice(-Number(range))

  const current = netSalaryTrend.at(-1)!
  const previous = netSalaryTrend.at(-2)!
  const diff = current.netSalary - previous.netSalary
  const trendPct = ((diff / previous.netSalary) * 100).toFixed(1)

  return (
    <Card className="flex flex-col gap-4 p-5">
      <WidgetCardHeader
        title="Net Salary"
        action={
          <Select
            items={RANGE_OPTIONS}
            value={range}
            onValueChange={(value) => {
              if (value) setRange(value)
            }}
          >
            <SelectTrigger size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div>
        <p className="font-heading text-2xl font-bold text-foreground">
          {currencyFormatter.format(current.netSalary)}
        </p>
        <div className="mt-1.5">
          <TrendBadge value={`${diff >= 0 ? "+" : ""}${trendPct}%`} />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {diff >= 0 ? "Up" : "Down"} {currencyFormatter.format(Math.abs(diff))} compared to last
        month.
      </p>

      <ChartContainer config={chartConfig} className="aspect-auto h-[93px] w-full">
        <AreaChart data={filteredData} margin={{ left: 0, right: 0, top: 4 }}>
          <defs>
            <linearGradient id="fillNetSalary" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-netSalary)" stopOpacity={0.35} />
              <stop offset="95%" stopColor="var(--color-netSalary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={24}
            fontSize={11}
            tickFormatter={formatMonth}
          />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                labelFormatter={(value) => formatMonthYear(value as string)}
                indicator="dot"
              />
            }
          />
          <Area
            dataKey="netSalary"
            type="natural"
            fill="url(#fillNetSalary)"
            stroke="var(--color-netSalary)"
            strokeWidth={2}
          />
        </AreaChart>
      </ChartContainer>

      <div className="flex w-fit items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
        <Wallet className="size-3.5" />
        Expected income
        <span className="font-medium text-foreground">350,000 VND</span>
      </div>
    </Card>
  )
}
