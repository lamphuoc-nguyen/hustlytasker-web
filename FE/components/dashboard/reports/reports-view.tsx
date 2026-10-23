"use client"

import { useRouter } from "next/navigation"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { canManageWorkspace, canSeeMoney, canSeeView } from "@/lib/access"
import ScopedViewGate from "@/components/dashboard/scoped-view-gate"
import { HelpTip } from "@/components/ui/help-tip"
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
  const { workspaces, workspaceId, workspaceRole, profile, access } = useActiveWorkspace()
  const financeAllowed = canManageWorkspace(workspaceRole) && canSeeMoney(access)
  const rankAllowed = canSeeMoney(access) && (profile?.role === "OWNER" || profile?.role === "ADMIN")
  const workspace = workspaces.find((w) => w.id === workspaceId)
  const switcher = (
    <SegmentedToggle
      value={tab}
      onChange={(next) => router.replace(reportsTabHref(next))}
      options={[
        ...(canSeeView(access, "ANALYTICS") ? [{ value: "production" as const, label: "Production" }] : []),
        ...(financeAllowed ? [{ value: "finance" as const, label: "Finance" }] : []),
        ...(rankAllowed ? [{ value: "rank" as const, label: "Monthly rank" }] : []),
      ]}
    />
  )

  if (tab === "finance") {
    if (!financeAllowed) return <p role="alert">You do not have access to this folder&apos;s financial reports.</p>
    return (
      // Same width as the Production tab, with the switch on the title row as there.
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        <FinanceReportView headerAction={switcher} />
      </div>
    )
  }
  if (tab === "rank") {
    if (!rankAllowed) return <p role="alert">You do not have access to payroll rankings.</p>
    return (
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-heading text-2xl font-semibold text-foreground">Monthly rank</h1>
              <HelpTip topic="Monthly rank" content="Editors ranked when a period's bonuses are calculated." />
            </div>
            <p className="text-xs text-muted-foreground">{workspace?.name ?? "This folder"}</p>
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
          <p className="text-xs text-muted-foreground">{workspace?.name ?? "This folder"} · live data</p>
        </div>
        {switcher}
      </div>
      <ScopedViewGate view="ANALYTICS"><ProductionAnalyticsView /></ScopedViewGate>
    </div>
  )
}
