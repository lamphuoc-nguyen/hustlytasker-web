import ProjectView from "@/components/dashboard/project/project-view"

/** A project is a client or sub-client for now — see ProjectView. */
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>
  searchParams: Promise<{ view?: string; folder?: string; discussion?: string }>
}) {
  const { clientId } = await params
  const { view, folder, discussion } = await searchParams
  // Keyed so moving between projects starts each one fresh (view, search, open task). The folder is not in the key:
  // moving between a project's subfolders keeps the page's search and filters.
  return (
    <ProjectView
      key={clientId}
      clientId={Number(clientId)}
      folderView={view === "folders" || folder !== undefined}
      initialView={view === "kanban" || view === "list" ? view : undefined}
      folderId={folder ?? null}
      openDiscussion={discussion === "1"}
    />
  )
}
