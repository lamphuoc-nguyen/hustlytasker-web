import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import ReportsView from "@/components/dashboard/reports/reports-view"

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <ReportsView tab={view === "finance" ? "finance" : "production"} />
    </AdminOnlyGate>
  )
}
