"use client"

import { useRouter } from "next/navigation"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import FinanceReportView from "@/components/dashboard/finance-report-view"
import MonthlyRankView from "@/components/dashboard/reports/monthly-rank-view"
import ProductionAnalyticsView from "@/components/dashboard/reports/production-analytics-view"
import { reportsTabHref, type ReportsTab } from "@/components/dashboard/reports/reports-tab"

export type { ReportsTab } from "@/components/dashboard/reports/reports-tab"

/**
 * Reports & analytics: Production (the pipeline in numbers), Finance (the existing financial report) and Monthly rank
 * (each payroll period's ranking of editors, taken when its bonuses are calculated), switched at the top and kept in
 * the URL so a link opens the same view.
 */
export default function ReportsView({ tab }: { tab: ReportsTab }) {
  const router = useRouter()
  const { workspaces, workspaceId } = useActiveWorkspace()
  const workspace = workspaces.find((w) => w.id === workspaceId)
  const switcher = (
    <SegmentedToggle
      value={tab}
      onChange={(next) => router.replace(reportsTabHref(next))}
      options={[
        { value: "production", label: "Production" },
        { value: "finance", label: "Finance" },
        { value: "rank", label: "Monthly rank" },
      ]}
    />
  )

  if (tab === "finance") {
    return (
      // Same width as the Production tab, with the switch on the title row as there.
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        <FinanceReportView headerAction={switcher} />
      </div>
    )
  }
  if (tab === "rank") {
    return (
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-semibold text-foreground">Monthly rank</h1>
            <p className="text-xs text-muted-foreground">
              {workspace?.name ?? "This workspace"} · editors ranked when a period&apos;s bonuses are calculated
            </p>
          </div>
          {switcher}
        </div>
        <MonthlyRankView />
      </div>
    )
  }
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">Production analytics</h1>
          <p className="text-xs text-muted-foreground">{workspace?.name ?? "This workspace"} · live data</p>
        </div>
        {switcher}
      </div>
      <ProductionAnalyticsView />
    </div>
  )
}
