/**
 * A window-level "the workspace's tasks changed outside the board" signal — fired by board-widgets-panel.tsx
 * widgets after they create or claim a task (accepting a guest request, claiming a marketplace task).
 *
 * Why an event rather than the board's own external-drop handler: the widgets and the kanban live in separate
 * React trees with no shared state, and on a drag the drop fires *before* the widget's `dragend` runs the API call.
 * A refetch on drop alone races the write and usually misses the new task.
 */
export const TASKS_CHANGED_EVENT = "hustlytasker:tasks-changed"

export function notifyTasksChanged(): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new Event(TASKS_CHANGED_EVENT))
}

/** Fired after a client request is accepted or declined, so the sidebar's pending-request badge refreshes right away. */
export const CLIENT_REQUESTS_CHANGED_EVENT = "hustlytasker:client-requests-changed"

export function notifyClientRequestsChanged(): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new Event(CLIENT_REQUESTS_CHANGED_EVENT))
}
