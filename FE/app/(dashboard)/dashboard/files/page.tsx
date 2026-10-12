import FilesView from "@/components/dashboard/files-view"

// Every workspace member opens Storage: admins manage it, an editor reads the files of their own projects and tasks
// (the server cuts their tree and refuses their writes; FilesView hides the controls that would write).
export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string; section?: string; asset?: string }>
}) {
  const { folder, section, asset } = await searchParams
  const trash = section === "trash"
  return (
    // Keyed so following a folder or trash link from inside Files reopens on that place. `asset` comes from a task's
    // Raw footage cell: open the folder with that file already picked out.
    <FilesView
      key={folder ?? (trash ? "trash" : "root")}
      initialFolderId={folder}
      initialAssetId={asset}
      initialTrash={trash}
    />
  )
}
