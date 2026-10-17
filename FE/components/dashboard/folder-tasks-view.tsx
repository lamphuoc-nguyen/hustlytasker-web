"use client"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import TasksView from "@/components/dashboard/tasks-view"
import { WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

export default function FolderTasksView({ workspaceId, projectLevel = false }: { workspaceId: string; projectLevel?: boolean }) {
  const active = useActiveWorkspace()
  if (active.loading || active.accessLoading) return <WorkspaceLoading />
  if (active.error || active.selectedFolderId !== workspaceId || active.workspaceId !== workspaceId || !active.access) {
    return <WorkspaceError message={active.error ?? "This folder is unavailable or you no longer have access."} onRetry={active.reload} />
  }
  const folder = active.profileFolders.find(item => item.id === workspaceId)
  if (!folder) return <WorkspaceError message="This folder is unavailable." />
  return <TasksView key={workspaceId} folderName={folder.name} projectLevel={projectLevel} />
}
