import BrandFolderView from "@/components/dashboard/brand-folder-view"

/** VX-NAV-FOLDER-SAVED-001 — one brand folder's own Global View. */
export default async function BrandFolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>
}) {
  const { folderId } = await params
  // Keyed so moving between folders starts the page fresh rather than carrying the previous folder's dialogs.
  return <BrandFolderView key={folderId} folderId={folderId} />
}
