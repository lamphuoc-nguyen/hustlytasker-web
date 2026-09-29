import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import SalaryView from "@/components/dashboard/salary-view"

export default function SalaryPage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <SalaryView />
    </AdminOnlyGate>
  )
}
