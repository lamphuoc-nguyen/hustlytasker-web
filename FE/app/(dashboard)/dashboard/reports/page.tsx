import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import ReportsView from "@/components/dashboard/reports/reports-view"
import { reportsTabOf } from "@/components/dashboard/reports/reports-tab"

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <ReportsView tab={reportsTabOf(view)} />
    </AdminOnlyGate>
  )
}
