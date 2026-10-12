import type { TaskListItemResponse } from "@/lib/api"

/** What the list is sorted by — "none" is the order tasks were made in, so a new one lands at the end of its stage. */
export type TaskSortKey = "none" | "title" | "deadline" | "createdAt" | "updatedAt"
export type SortDirection = "asc" | "desc"

export interface TaskSort {
  key: TaskSortKey
  dir: SortDirection
}

export const NO_SORT: TaskSort = { key: "none", dir: "asc" }

export const TASK_SORT_LABELS: Record<Exclude<TaskSortKey, "none">, string> = {
  title: "Task name",
  deadline: "Deadline",
  createdAt: "Created",
  updatedAt: "Last updated",
}

/** Sorted by the chosen column; a task without a deadline sorts last either way. */
export function sortTasks(tasks: TaskListItemResponse[], sort: TaskSort) {
  const copy = [...tasks]
  if (sort.key === "none") return copy.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const sign = sort.dir === "asc" ? 1 : -1
  if (sort.key === "title") return copy.sort((a, b) => sign * a.title.localeCompare(b.title))
  if (sort.key === "deadline") {
    return copy.sort((a, b) => {
      if (!a.deadline) return b.deadline ? 1 : 0
      if (!b.deadline) return -1
      return sign * a.deadline.localeCompare(b.deadline)
    })
  }
  const key = sort.key
  return copy.sort((a, b) => sign * a[key].localeCompare(b[key]))
}
