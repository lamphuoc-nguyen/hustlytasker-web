import WorkspaceGlobalView from "@/components/dashboard/workspace-global-view"

/** The task board with one task's detail open — where notifications link to. */
export default async function TaskPage({
  params,
}: {
  params: Promise<{ taskId: string }>
}) {
  const { taskId } = await params
  // Keyed so following a link from one task to another reopens with the new task.
  return <WorkspaceGlobalView key={taskId} initialTaskId={taskId} />
}
