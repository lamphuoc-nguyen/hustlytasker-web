import FilesView from "@/components/dashboard/files-view"

// Every workspace member opens Storage: admins manage it, an editor reads the files of their own projects and tasks
// (the server cuts their tree and refuses their writes; FilesView hides the controls that would write).
export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string; section?: string; asset?: string }>
}) {
  const { section, asset } = await searchParams
  const trash = section === "trash"
  return (
    // Keyed by trash/files only (video review R1, V11): the folder on screen lives in the address, so opening a video
    // over Storage (`?task=`) and closing it must not remount the page and lose its state — FilesView reads `?folder=` /
    // `?section=` from the address itself (useSearchParams, which follows its own replaceState and Back/Forward).
    // `asset` comes from a task's Raw footage cell: open the folder with that file already picked out.
    <FilesView key={trash ? "trash" : "files"} initialAssetId={asset} />
  )
}
