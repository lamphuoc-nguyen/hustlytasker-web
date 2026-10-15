import ProjectView from "@/components/dashboard/project/project-view"
import { requestedProjectView } from "@/components/dashboard/project/project-scope"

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
  // moving between a project's subfolders keeps the page's search and filters. Video review R1 (V08): the folder is the
  // task scope and the view is separate — `?folder=X&view=kanban` is subfolder X as a board.
  return (
    <ProjectView
      key={clientId}
      clientId={Number(clientId)}
      folderView={view === "folders"}
      initialView={requestedProjectView(view)}
      folderId={folder ?? null}
      openDiscussion={discussion === "1"}
    />
  )
}
