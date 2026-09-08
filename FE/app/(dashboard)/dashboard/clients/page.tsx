import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import ClientsView from "@/components/dashboard/clients-view"

export default function ClientsPage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <ClientsView />
    </AdminOnlyGate>
  )
}
