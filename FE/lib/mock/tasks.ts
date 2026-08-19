export type TaskTag = "Docs" | "Design" | "Chore" | "Feature" | "Bug"

export interface TaskItem {
  id: string
  name: string
  tag: TaskTag
  /** ISO date (yyyy-mm-dd), or null for tasks with no due date. */
  dueDate: string | null
  done: boolean
}

export const initialTasks: TaskItem[] = [
  { id: "tk1", name: "Write release notes for v2.4.1", tag: "Docs", dueDate: "2026-06-13", done: true },
  { id: "tk2", name: "Review onboarding copy PR", tag: "Design", dueDate: "2026-06-13", done: true },
  { id: "tk3", name: "Audit billing page for accessibility", tag: "Chore", dueDate: "2026-06-11", done: false },
  { id: "tk4", name: "Add rate-limit headers to API responses", tag: "Feature", dueDate: "2026-06-15", done: false },
  { id: "tk5", name: "Fix pagination on mobile billing table", tag: "Bug", dueDate: "2026-06-15", done: false },
  { id: "tk6", name: "Investigate slow query on usage metrics", tag: "Bug", dueDate: "2026-06-17", done: false },
  { id: "tk7", name: "Seat count enforcement on invite flow", tag: "Feature", dueDate: "2026-06-18", done: false },
  { id: "tk8", name: "Set up end-to-end test suite for checkout", tag: "Chore", dueDate: "2026-06-19", done: false },
  { id: "tk9", name: "Dark mode audit pass on settings pages", tag: "Design", dueDate: "2026-06-20", done: false },
  { id: "tk10", name: "Update Stripe webhook handler to v3", tag: "Chore", dueDate: "2026-06-21", done: false },
  { id: "tk11", name: "Refresh empty-state illustrations", tag: "Design", dueDate: "2026-06-22", done: false },
]
