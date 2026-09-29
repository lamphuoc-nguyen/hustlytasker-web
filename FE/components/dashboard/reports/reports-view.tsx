"use client"

import { useRouter } from "next/navigation"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import FinanceReportView from "@/components/dashboard/finance-report-view"
import ProductionAnalyticsView from "@/components/dashboard/reports/production-analytics-view"

export type ReportsTab = "production" | "finance"

/**
 * Reports & analytics: Production (the pipeline in numbers) and Finance (the existing financial report), switched at
 * the top and kept in the URL so a link opens the same view — unless the caller owns the tab (`onTabChange`), as the
 * Settings modal does: there the page behind the modal must stay where it is.
 */
export default function ReportsView({ tab, onTabChange }: { tab: ReportsTab; onTabChange?: (tab: ReportsTab) => void }) {
  const router = useRouter()
  const { workspaces, workspaceId } = useActiveWorkspace()
  const workspace = workspaces.find((w) => w.id === workspaceId)
  const switcher = (
    <SegmentedToggle
      value={tab}
      onChange={(next) =>
        onTabChange
          ? onTabChange(next)
          : router.replace(next === "production" ? "/reports" : `/reports?view=${next}`)
      }
      options={[
        { value: "production", label: "Production" },
        { value: "finance", label: "Finance" },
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
