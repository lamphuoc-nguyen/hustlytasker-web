import AdminOnlyGate from "@/components/dashboard/admin-only-gate"
import FilesView from "@/components/dashboard/files-view"

export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string; section?: string; asset?: string }>
}) {
  const { folder, section, asset } = await searchParams
  const trash = section === "trash"
  return (
    <AdminOnlyGate allowWorkspaceManager>
      {/* Keyed so following a folder or trash link from inside Files reopens on that place. `asset` comes from a
          task's Raw footage cell: open the folder with that file already picked out. */}
      <FilesView
        key={folder ?? (trash ? "trash" : "root")}
        initialFolderId={folder}
        initialAssetId={asset}
        initialTrash={trash}
      />
    </AdminOnlyGate>
  )
}
