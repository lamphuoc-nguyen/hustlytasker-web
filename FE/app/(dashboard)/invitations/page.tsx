import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import InvitationsView from "@/components/dashboard/invitations-view"

export default function InvitationsPage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <InvitationsView />
    </AdminOnlyGate>
  )
}
