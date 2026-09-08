"use client"

import { useMemo, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock3,
  CreditCard,
  DollarSign,
  LayoutGrid,
  MoreVertical,
  PlayCircle,
  Search,
  User,
  Users,
  Wallet,
} from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import { cn } from "@/lib/utils"
import { formatUsd, VND_FORMATTER } from "@/lib/format-money"
import {
  CURRENT_USER_LABEL,
  financeTransactions,
  VND_PER_USD,
  weeklyIncome,
  type FinanceTransaction,
  type TaskFinanceStatus,
} from "@/lib/mock/finance-report"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"

type Currency = "VND" | "USD"
type Scope = "team" | "individual"
type SortField = "name" | "revenue" | "wage" | "profit"
type SortDir = "asc" | "desc"
const ROWS_PER_PAGE_OPTIONS = ["10", "25", "50"] as const

function formatMoney(amountVnd: number, currency: Currency) {
  if (currency === "USD") {
    return { main: formatUsd(amountVnd / VND_PER_USD), unit: "" }
  }
  return { main: VND_FORMATTER.format(Math.round(amountVnd)), unit: "đ" }
}

// Shared palette so "Revenue"/"Cost"/"Profit" render in the same color
// everywhere on the page — the big chart, the mini sparklines, and the
// Report panel icons all key off these same three concepts.
const CHART_COLORS = {
  revenue: { light: "#059669", dark: "#34d399" },
  cost: { light: "#ea580c", dark: "#fb923c" },
  profit: { light: "#d97706", dark: "#fbbf24" },
}

const weeklyChartConfig = {
  revenue: { label: "Revenue", theme: CHART_COLORS.revenue },
  cost: { label: "Cost", theme: CHART_COLORS.cost },
  profit: { label: "Profit", theme: CHART_COLORS.profit },
} satisfies ChartConfig

const revenueSparkConfig = {
  income: { label: "Revenue", theme: CHART_COLORS.revenue },
} satisfies ChartConfig

const profitSparkConfig = {
  profit: { label: "Profit", theme: CHART_COLORS.profit },
  cost: { label: "Cost", theme: CHART_COLORS.cost },
} satisfies ChartConfig

const statusMeta: Record<
  TaskFinanceStatus,
  { label: string; icon: typeof CheckCircle2; iconBg: string; iconColor: string }
> = {
  completed: {
    label: "Completed",
    icon: CheckCircle2,
    iconBg: "bg-emerald-500/10",
    iconColor: "text-emerald-600 dark:text-emerald-400",
  },
  in_progress: {
    label: "In progress",
    icon: PlayCircle,
    iconBg: "bg-blue-500/10",
    iconColor: "text-blue-600 dark:text-blue-400",
  },
  pending: {
    label: "Pending",
    icon: Clock3,
    iconBg: "bg-muted",
    iconColor: "text-muted-foreground",
  },
}

function pctChange(from: number, to: number) {
  if (from === 0) return to === 0 ? 0 : 100
  return ((to - from) / from) * 100
}

function MiniStatCard({
  value,
  delta,
  label,
  children,
}: {
  value: string
  delta?: { pct: number }
  label: string
  children: React.ReactNode
}) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <div className="flex items-baseline gap-2">
        <span className="text-xl font-bold text-foreground">{value}</span>
        {delta && (
          <span
            className={cn(
              "text-xs font-semibold",
              delta.pct >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            )}
          >
            {delta.pct >= 0 ? "+" : ""}
            {delta.pct.toFixed(0)}%
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-2 h-24">{children}</div>
    </Card>
  )
}

function RevenueSparkline({
  data,
  valueFormatter,
}: {
  data: { day: string; income: number }[]
  valueFormatter: (value: number) => string
}) {
  const sorted = [...data.map((d) => d.income)].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  return (
    <ChartContainer config={revenueSparkConfig} className="aspect-auto h-full w-full">
      <BarChart data={data} barCategoryGap="30%" margin={{ top: 4 }}>
        <XAxis
          dataKey="day"
          tickLine={false}
          axisLine={false}
          tickMargin={4}
          fontSize={9}
          interval={0}
        />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={
            <ChartTooltipContent
              formatter={(value) => (
                <span className="font-mono font-medium text-foreground">
                  {valueFormatter(Number(value))}
                </span>
              )}
            />
          }
        />
        <Bar dataKey="income" radius={[3, 3, 0, 0]}>
          {data.map((d, i) => (
            <Cell
              key={i}
              fill={
                d.income >= median
                  ? "var(--color-income)"
                  : "color-mix(in oklch, var(--color-income) 40%, transparent)"
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

function ProfitSparkline({
  data,
  valueFormatter,
}: {
  data: { day: string; profit: number; cost: number }[]
  valueFormatter: (value: number) => string
}) {
  return (
    <ChartContainer config={profitSparkConfig} className="aspect-auto h-full w-full">
      <BarChart data={data} barCategoryGap="35%" margin={{ top: 4 }}>
        <XAxis
          dataKey="day"
          tickLine={false}
          axisLine={false}
          tickMargin={4}
          fontSize={9}
          interval={0}
        />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={
            <ChartTooltipContent
              formatter={(value, name) => {
                const isCost = name === "cost"
                return (
                  <div className="flex w-full items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className="size-2 rounded-[2px]"
                        style={{ background: `var(--color-${name})` }}
                      />
                      {isCost ? "Cost" : "Profit"}
                    </span>
                    <span className="font-mono font-medium text-foreground">
                      {valueFormatter(Number(value))}
                    </span>
                  </div>
                )
              }}
            />
          }
        />
        <Bar dataKey="profit" stackId="a" fill="var(--color-profit)" radius={[0, 0, 4, 4]} />
        <Bar dataKey="cost" stackId="a" fill="var(--color-cost)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  )
}

function ProgressRing({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent))
  const data = [
    { name: "value", value: clamped },
    { name: "rest", value: 100 - clamped },
  ]
  return (
    <div className="relative h-full w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            innerRadius="72%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            stroke="none"
          >
            <Cell fill="#f97316" />
            <Cell fill="var(--muted)" />
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="text-xs font-bold text-foreground">{clamped.toFixed(0)}%</span>
      </div>
    </div>
  )
}

function StatusDonut({
  segments,
  centerValue,
}: {
  segments: { name: string; value: number; color: string }[]
  centerValue: string
}) {
  const total = segments.reduce((sum, seg) => sum + seg.value, 0)
  const data = total > 0 ? segments : [{ name: "No data", value: 1, color: "var(--muted)" }]
  return (
    <div className="relative h-full w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="60%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            stroke="none"
            paddingAngle={total > 0 ? 2 : 0}
          >
            {data.map((seg, i) => (
              <Cell key={i} fill={seg.color} />
            ))}
          </Pie>
          {total > 0 && (
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const item = payload[0]
                return (
                  <div className="rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="size-2 shrink-0 rounded-[2px]"
                        style={{ background: item.payload.color }}
                      />
                      <span className="text-muted-foreground">{item.name}</span>
                      <span className="font-medium text-foreground">{item.value}</span>
                    </div>
                  </div>
                )
              }}
            />
          )}
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="text-xs font-bold text-foreground">{centerValue}</span>
      </div>
    </div>
  )
}

function ReportRow({
  icon: Icon,
  iconClassName,
  label,
  value,
}: {
  icon: typeof Wallet
  iconClassName: string
  label: string
  value: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-muted/60 px-4 py-3.5">
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-lg",
          iconClassName
        )}
      >
        <Icon className="size-4.5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="truncate text-base font-bold text-foreground">{value}</p>
      </div>
    </div>
  )
}

function SortableHeader({
  label,
  field,
  sortField,
  sortDir,
  onSort,
}: {
  label: string
  field: SortField
  sortField: SortField | null
  sortDir: SortDir
  onSort: (field: SortField) => void
}) {
  const active = sortField === field
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      {label}
      {active ? (
        sortDir === "asc" ? (
          <ArrowUp className="size-3.5" />
        ) : (
          <ArrowDown className="size-3.5" />
        )
      ) : (
        <ChevronsUpDown className="size-3.5 text-muted-foreground/40" />
      )}
    </button>
  )
}

export default function FinanceReportView() {
  const [currency, setCurrency] = useState<Currency>("VND")
  const [scope, setScope] = useState<Scope>("team")
  const [query, setQuery] = useState("")
  const [sortField, setSortField] = useState<SortField | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>("asc")
  const [rowsPerPage, setRowsPerPage] = useState<(typeof ROWS_PER_PAGE_OPTIONS)[number]>("10")
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    if (scope === "team") return financeTransactions
    return financeTransactions.filter(
      (t: FinanceTransaction) => t.assignee === CURRENT_USER_LABEL
    )
  }, [scope])

  const completed = filtered.filter((t) => t.status === "completed")
  const completedCount = completed.length
  const totalCount = filtered.length
  const pendingCount = filtered.filter((t) => t.status === "pending").length

  const inProgressCount = filtered.filter((t) => t.status === "in_progress").length

  const actualRevenue = completed.reduce((sum, t) => sum + t.revenue, 0)
  const actualCost = completed.reduce((sum, t) => sum + t.wage, 0)
  const actualProfit = actualRevenue - actualCost
  const completionRate = totalCount > 0 ? (completedCount / totalCount) * 100 : 0

  // marginRatio approximates a per-day cost/profit split from the aggregate
  // completed-task margin, since the weekly mock series only tracks total
  // revenue per day (no real per-day cost breakdown exists yet).
  const marginRatio = actualRevenue > 0 ? Math.max(0, Math.min(1, actualProfit / actualRevenue)) : 0.5

  // The weekly series is workspace-wide mock data with no per-assignee
  // breakdown. Scale it by the scoped share of team-wide completed revenue
  // so the weekly charts stay consistent with the stat cards above them
  // instead of always showing full-team numbers regardless of scope.
  const teamCompletedRevenue = financeTransactions
    .filter((t) => t.status === "completed")
    .reduce((sum, t) => sum + t.revenue, 0)
  const scopeRatio = teamCompletedRevenue > 0 ? actualRevenue / teamCompletedRevenue : 0
  const scopedWeeklyIncome = weeklyIncome.map((point) => ({
    day: point.day,
    income: point.income * scopeRatio,
  }))

  const profitBarsData = scopedWeeklyIncome.map((point) => ({
    day: point.day,
    profit: point.income * marginRatio,
    cost: point.income * (1 - marginRatio),
  }))

  const firstHalf = scopedWeeklyIncome.slice(0, 3).reduce((sum, d) => sum + d.income, 0)
  const secondHalf = scopedWeeklyIncome.slice(-3).reduce((sum, d) => sum + d.income, 0)
  const revenueTrendPct = pctChange(firstHalf, secondHalf)

  const profitFirstHalf = profitBarsData.slice(0, 3).reduce((sum, d) => sum + d.profit, 0)
  const profitSecondHalf = profitBarsData.slice(-3).reduce((sum, d) => sum + d.profit, 0)
  const profitTrendPct = pctChange(profitFirstHalf, profitSecondHalf)

  function fmt(amount: number) {
    const { main, unit } = formatMoney(amount, currency)
    return unit ? `${main} ${unit}` : main
  }

  const weeklyChartData = scopedWeeklyIncome.map((point) => ({
    day: point.day,
    income: currency === "USD" ? point.income / VND_PER_USD : point.income,
  }))

  const weeklyCombinedData = scopedWeeklyIncome.map((point) => {
    const revenue = currency === "USD" ? point.income / VND_PER_USD : point.income
    return {
      day: point.day,
      revenue,
      cost: revenue * (1 - marginRatio),
      profit: revenue * marginRatio,
    }
  })

  function yTick(value: number) {
    if (currency === "USD") return `$${Math.round(value)}`
    return `${Math.round(value / 1_000_000)}M`
  }

  const tableRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    let result = filtered.filter(
      (t) => !q || t.taskName.toLowerCase().includes(q) || (t.assignee ?? "").toLowerCase().includes(q)
    )

    if (sortField) {
      result = [...result].sort((a, b) => {
        let cmp = 0
        switch (sortField) {
          case "name":
            cmp = a.taskName.localeCompare(b.taskName)
            break
          case "revenue":
            cmp = a.revenue - b.revenue
            break
          case "wage":
            cmp = a.wage - b.wage
            break
          case "profit":
            cmp = a.revenue - a.wage - (b.revenue - b.wage)
            break
        }
        return sortDir === "asc" ? cmp : -cmp
      })
    }

    return result
  }, [filtered, query, sortField, sortDir])

  const perPage = Number(rowsPerPage)
  const pageCount = Math.max(1, Math.ceil(tableRows.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const startIndex = tableRows.length === 0 ? 0 : (currentPage - 1) * perPage + 1
  const endIndex = Math.min(currentPage * perPage, tableRows.length)
  const pageRows = tableRows.slice((currentPage - 1) * perPage, currentPage * perPage)

  function goToPage(p: number) {
    setPage(Math.min(Math.max(p, 1), pageCount))
  }

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortField(field)
      setSortDir("asc")
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <DollarSign className="size-5" />
            </span>
            <h1 className="font-heading text-2xl font-bold text-foreground sm:text-3xl">
              Financial Report
            </h1>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <CheckCircle2 className="size-3.5 text-emerald-500" />
              {completedCount} completed
            </span>
            <span className="size-1 rounded-full bg-muted-foreground/40" />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-600 dark:text-violet-400">
              <Clock3 className="size-3.5" />
              {totalCount} total ({pendingCount} pending)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle
            value={currency}
            onChange={setCurrency}
            options={[
              { value: "VND", label: "VND" },
              { value: "USD", label: "USD" },
            ]}
          />
          <SegmentedToggle
            value={scope}
            onChange={setScope}
            options={[
              { value: "team", label: "Team", icon: Users },
              { value: "individual", label: "Individual", icon: User },
            ]}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <MiniStatCard
          value={fmt(actualRevenue)}
          delta={{ pct: revenueTrendPct }}
          label="Total revenue"
        >
          <RevenueSparkline data={weeklyChartData} valueFormatter={fmt} />
        </MiniStatCard>
        <MiniStatCard
          value={fmt(actualProfit)}
          delta={{ pct: profitTrendPct }}
          label="Total profit"
        >
          <ProfitSparkline data={profitBarsData} valueFormatter={fmt} />
        </MiniStatCard>
        <MiniStatCard value={`${completionRate.toFixed(0)}%`} label="Completion rate">
          <ProgressRing percent={completionRate} />
        </MiniStatCard>
        <MiniStatCard value={`${totalCount} task`} label="By status">
          <StatusDonut
            segments={[
              { name: "Completed", value: completedCount, color: "#10b981" },
              { name: "In progress", value: inProgressCount, color: "#3b82f6" },
              { name: "Pending", value: pendingCount, color: "#f59e0b" },
            ]}
            centerValue={String(totalCount)}
          />
        </MiniStatCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card className="flex flex-col p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-bold text-foreground">Total revenue</h2>
              <p className="text-xs text-muted-foreground">Weekly overview report</p>
            </div>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Options">
              <MoreVertical className="size-4" />
            </Button>
          </div>

          <ChartContainer config={weeklyChartConfig} className="mt-4 aspect-auto h-[280px] w-full">
            <LineChart data={weeklyCombinedData} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                fontSize={11}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                fontSize={11}
                width={40}
                tickFormatter={yTick}
              />
              <ChartTooltip
                cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => {
                      const meta = weeklyChartConfig[name as keyof typeof weeklyChartConfig]
                      return (
                        <div className="flex w-full items-center justify-between gap-3">
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <span
                              className="size-2 rounded-[2px]"
                              style={{ background: `var(--color-${name})` }}
                            />
                            {meta?.label ?? name}
                          </span>
                          <span className="font-mono font-medium text-foreground">
                            {fmt(Number(value))}
                          </span>
                        </div>
                      )
                    }}
                  />
                }
              />
              <ChartLegend content={<ChartLegendContent />} />
              <Line
                dataKey="revenue"
                type="linear"
                stroke="var(--color-revenue)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
              <Line
                dataKey="cost"
                type="linear"
                stroke="var(--color-cost)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
              <Line
                dataKey="profit"
                type="linear"
                stroke="var(--color-profit)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ChartContainer>
        </Card>

        <Card className="flex flex-col p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-bold text-foreground">Report</h2>
              <p className="text-xs text-muted-foreground">Weekly activity</p>
            </div>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Options">
              <MoreVertical className="size-4" />
            </Button>
          </div>

          <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
            <ReportRow
              icon={Wallet}
              iconClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              label="Revenue"
              value={fmt(actualRevenue)}
            />
            <ReportRow
              icon={CreditCard}
              iconClassName="bg-orange-500/10 text-orange-600 dark:text-orange-400"
              label="Cost"
              value={fmt(actualCost)}
            />
            <ReportRow
              icon={DollarSign}
              iconClassName="bg-amber-500/10 text-amber-600 dark:text-amber-400"
              label="Profit"
              value={fmt(actualProfit)}
            />
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <LayoutGrid className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-bold text-foreground">Transaction log</h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCurrency((c) => (c === "VND" ? "USD" : "VND"))}
          >
            Show in {currency === "VND" ? "USD" : "VND"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Search transactions..."
              className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-5 py-3">
                  <SortableHeader label="Task & Status" field="name" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                </th>
                <th className="px-5 py-3 font-medium">Assignee</th>
                <th className="px-5 py-3">
                  <SortableHeader label="Revenue" field="revenue" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                </th>
                <th className="px-5 py-3">
                  <SortableHeader label="Wage" field="wage" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                </th>
                <th className="px-5 py-3">
                  <SortableHeader label="Net profit" field="profit" sortField={sortField} sortDir={sortDir} onSort={handleSort} />
                </th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((t, i) => {
                const profit = t.revenue - t.wage
                const status = statusMeta[t.status]
                const StatusIcon = status.icon
                return (
                  <tr
                    key={t.id}
                    className={cn(
                      "border-b border-border last:border-0",
                      i % 2 === 1 && "bg-muted/30"
                    )}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "flex size-8 shrink-0 items-center justify-center rounded-full",
                            status.iconBg
                          )}
                        >
                          <StatusIcon className={cn("size-4", status.iconColor)} />
                        </span>
                        <div>
                          <p className="font-medium text-foreground">{t.taskName}</p>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <Badge variant="secondary" size="sm">
                              {status.label}
                            </Badge>
                            {t.statusNote && (
                              <span className="text-xs text-muted-foreground">
                                {t.statusNote}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">{t.assignee ?? "—"}</td>
                    <td className="px-5 py-3 text-foreground">{fmt(t.revenue)}</td>
                    <td className="px-5 py-3 text-muted-foreground">{fmt(t.wage)}</td>
                    <td
                      className={cn(
                        "px-5 py-3 font-medium",
                        profit >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      )}
                    >
                      {fmt(profit)}
                    </td>
                  </tr>
                )
              })}

              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-muted-foreground">
                    No matching transactions.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            Rows per page
            <Select
              value={rowsPerPage}
              onValueChange={(value) => {
                setRowsPerPage(value as (typeof ROWS_PER_PAGE_OPTIONS)[number])
                setPage(1)
              }}
            >
              <SelectTrigger className="h-8 w-[68px] justify-between rounded-lg border-border px-2.5 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start">
                {ROWS_PER_PAGE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">
              {tableRows.length === 0 ? "0 of 0" : `${startIndex} - ${endIndex} of ${tableRows.length}`}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 1}
                aria-label="Previous page"
              >
                <ChevronLeft className="size-4" />
              </Button>
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => goToPage(p)}
                  className={cn(
                    "flex size-8 items-center justify-center rounded-lg text-sm font-medium transition-colors",
                    p === currentPage ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  {p}
                </button>
              ))}
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage === pageCount}
                aria-label="Next page"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
