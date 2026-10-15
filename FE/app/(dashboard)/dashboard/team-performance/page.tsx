import ScopedViewGate from "@/components/dashboard/scoped-view-gate"
import TeamPerformanceView from "@/components/dashboard/team-performance-view"

export default function TeamPerformancePage() {
  return (
    <ScopedViewGate view="WORKLOAD">
      <TeamPerformanceView />
    </ScopedViewGate>
  )
}
