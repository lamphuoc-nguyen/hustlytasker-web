import FolderTasksView from "@/components/dashboard/folder-tasks-view"

export default async function FolderPage({ params, searchParams }: {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<{ level?: string }>
}) {
  const [{ workspaceId }, { level }] = await Promise.all([params, searchParams])
  return <FolderTasksView workspaceId={workspaceId} projectLevel={level === "project"} />
}
