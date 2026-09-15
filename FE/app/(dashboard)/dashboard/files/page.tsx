import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import FilesView from "@/components/dashboard/files-view"

export default function FilesPage() {
  return (
    <AdminOnlyGate allowWorkspaceManager>
      <FilesView />
    </AdminOnlyGate>
  )
}
