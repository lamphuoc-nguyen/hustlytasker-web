import TasksView from "@/components/dashboard/tasks-view"

/** The task board with one task's detail open — where notifications link to. */
export default async function TaskPage({
  params,
}: {
  params: Promise<{ taskId: string }>
}) {
  const { taskId } = await params
  // Keyed so following a link from one task to another reopens with the new task.
  return <TasksView key={taskId} initialTaskId={taskId} />
}
