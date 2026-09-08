import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import TeamPerformanceView from "@/components/dashboard/team-performance-view"

export default function TeamPerformancePage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <TeamPerformanceView />
    </AdminOnlyGate>
  )
}
