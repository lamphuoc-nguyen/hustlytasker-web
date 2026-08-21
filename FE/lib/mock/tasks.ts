export type TaskTag = "Docs" | "Design" | "Chore" | "Feature" | "Bug"

export const TASK_STATUSES = ["todo", "in_progress", "revision", "done"] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  revision: "Needs revision",
  done: "Done",
}

export interface TaskItem {
  id: string
  name: string
  tag: TaskTag
  taskType: string
  status: TaskStatus
  /** Assignee name, or null when unassigned (sits in the task queue). */
  assignee: string | null
  amountVnd: number
  /** ISO date (yyyy-mm-dd), or null for tasks with no due date. */
  dueDate: string | null
}

export const initialTasks: TaskItem[] = [
  { id: "tk1", name: "Write release notes for v2.4.1", tag: "Docs", taskType: "Short form", status: "done", assignee: "Julia Tran", amountVnd: 280000, dueDate: "2026-06-13" },
  { id: "tk2", name: "Review onboarding copy PR", tag: "Design", taskType: "Reel", status: "done", assignee: "Minh Anh", amountVnd: 220000, dueDate: "2026-06-13" },
  { id: "tk3", name: "Audit billing page for accessibility", tag: "Chore", taskType: "Long form", status: "todo", assignee: null, amountVnd: 0, dueDate: "2026-06-11" },
  { id: "tk4", name: "Add rate-limit headers to API responses", tag: "Feature", taskType: "Short form", status: "in_progress", assignee: "Bao Phuc", amountVnd: 350000, dueDate: "2026-06-15" },
  { id: "tk5", name: "Fix pagination on mobile billing table", tag: "Bug", taskType: "Story", status: "revision", assignee: "Kevin Ng", amountVnd: 180000, dueDate: "2026-06-15" },
  { id: "tk6", name: "Investigate slow query on usage metrics", tag: "Bug", taskType: "Short form", status: "todo", assignee: null, amountVnd: 0, dueDate: "2026-06-17" },
  { id: "tk7", name: "Seat count enforcement on invite flow", tag: "Feature", taskType: "Long form", status: "in_progress", assignee: "Julia Tran", amountVnd: 400000, dueDate: "2026-06-18" },
  { id: "tk8", name: "Set up end-to-end test suite for checkout", tag: "Chore", taskType: "Carousel", status: "todo", assignee: null, amountVnd: 0, dueDate: "2026-06-19" },
  { id: "tk9", name: "Dark mode audit pass on settings pages", tag: "Design", taskType: "Reel", status: "revision", assignee: "Minh Anh", amountVnd: 260000, dueDate: "2026-06-20" },
  { id: "tk10", name: "Update Stripe webhook handler to v3", tag: "Chore", taskType: "Short form", status: "todo", assignee: null, amountVnd: 0, dueDate: "2026-06-21" },
  { id: "tk11", name: "Refresh empty-state illustrations", tag: "Design", taskType: "Story", status: "todo", assignee: "Fordes01", amountVnd: 150000, dueDate: "2026-06-22" },
]
