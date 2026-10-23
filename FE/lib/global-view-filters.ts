import type { TaskListItemResponse } from "@/lib/api"
import { NO_PERIOD, UNASSIGNED, type TaskFilters } from "@/components/dashboard/project/task-filter-popover"

/**
 * WP0.4 (S3) — the half of the task filters that a board's task list leaves to the server (`TaskListFilter`: assignees
 * plus "nobody", task kinds, one payroll period), which `matchesTaskFilters` therefore skips. Global View reads every
 * page of the agency aggregate without those parameters (`getAllProfileTasks`), so it applies them here, over the rows
 * it already holds, with the server's meaning (`TaskRepository` VX-D27 query):
 * - assignees: the task's assignee is ticked, or UNASSIGNED is ticked and nobody holds it;
 * - kinds: the task's kind is ticked;
 * - period: NO_PERIOD = tasks without a period, an id = that period, null = any.
 * Empty sets mean "any". Rows the server did not send never appear: this only narrows.
 */
export function matchesGlobalOnlyFilters(
  task: Pick<TaskListItemResponse, "assigneeId" | "kind" | "payrollPeriodId">,
  filters: TaskFilters
): boolean {
  if (filters.assignees.size > 0) {
    const held = task.assigneeId ? filters.assignees.has(task.assigneeId) : filters.assignees.has(UNASSIGNED)
    if (!held) return false
  }
  if (filters.kinds.size > 0 && !filters.kinds.has(task.kind)) return false
  if (filters.period === NO_PERIOD) return task.payrollPeriodId == null
  if (filters.period !== null && task.payrollPeriodId !== filters.period) return false
  return true
}

/**
 * The filters as applied for a viewer who is not offered the Editor column (they manage no board in this agency): a
 * people choice left from before their access changed would narrow the list with nothing on screen to undo it.
 */
export function withoutPeopleFilter(filters: TaskFilters): TaskFilters {
  return filters.assignees.size === 0 ? filters : { ...filters, assignees: new Set() }
}

/** "1 board", "2 boards", "0 tasks" — the noun is singular only for exactly one. */
export function countLabel(count: number, noun: string): string {
  return `${count} ${count === 1 ? noun : `${noun}s`}`
}
