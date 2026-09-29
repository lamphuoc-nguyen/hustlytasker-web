import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import TrashView from "@/components/dashboard/trash-view"

// Every tab reads a workspace-ADMIN+ endpoint (cancelled tasks, client trash, file trash).
export default function TrashPage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <TrashView />
    </AdminOnlyGate>
  )
}
