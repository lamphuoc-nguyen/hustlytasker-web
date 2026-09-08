import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import FinanceReportView from "@/components/dashboard/finance-report-view"

export default function ReportsPage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <FinanceReportView />
    </AdminOnlyGate>
  )
}
