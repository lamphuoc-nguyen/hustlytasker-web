import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import AuditLogView from "@/components/dashboard/audit-log-view"

// Team owners/admins read the whole team's log; workspace owners/admins read their workspace's.
export default function AuditLogPage() {
  return (
    <AdminOnlyGate allowTeamAdmin allowWorkspaceManager>
      <AuditLogView />
    </AdminOnlyGate>
  )
}
