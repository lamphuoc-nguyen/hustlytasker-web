import ReportsView from "@/components/dashboard/reports/reports-view"
import { reportsTabOf } from "@/components/dashboard/reports/reports-tab"

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams
  return (
      <ReportsView tab={reportsTabOf(view)} />
  )
}
