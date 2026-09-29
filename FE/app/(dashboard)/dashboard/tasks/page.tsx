import TasksView from "@/components/dashboard/tasks-view"

/** Global View. `?level=project` is its Project Level View (the tree's footer toggles it). */
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const { level } = await searchParams
  return <TasksView projectLevel={level === "project"} />
}
