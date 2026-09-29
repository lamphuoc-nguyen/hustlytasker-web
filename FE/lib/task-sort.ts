import type { TaskListItemResponse } from "@/lib/api"

export type TaskSortKey = "deadline" | "title" | "created"

export const TASK_SORT_LABELS: Record<TaskSortKey, string> = {
  deadline: "Due date",
  title: "Name",
  created: "Newest",
}

export function sortTasks(tasks: TaskListItemResponse[], key: TaskSortKey) {
  const copy = [...tasks]
  if (key === "title") return copy.sort((a, b) => a.title.localeCompare(b.title))
  if (key === "created") return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  // No deadline sorts last, not first.
  return copy.sort((a, b) => {
    if (!a.deadline) return b.deadline ? 1 : 0
    if (!b.deadline) return -1
    return a.deadline.localeCompare(b.deadline)
  })
}
