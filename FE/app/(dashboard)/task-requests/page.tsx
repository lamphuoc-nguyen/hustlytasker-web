import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import TaskRequestsView from "@/components/dashboard/task-requests-view"

export default function TaskRequestsPage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <TaskRequestsView />
    </AdminOnlyGate>
  )
}
