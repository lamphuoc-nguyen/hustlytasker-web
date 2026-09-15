/**
 * Payload carried over the browser's native HTML5 drag-and-drop (not
 * dnd-kit) when a marketplace task or guest request is dragged out of
 * board-widgets-panel.tsx and dropped onto a column in task-board-view.tsx.
 * Native DnD is used here specifically because the two live in separate
 * `DndContext` trees (the kanban's own, and the widgets panel's own for
 * widget reordering) — dnd-kit only coordinates drags within a single
 * context, but a plain `dataTransfer` payload crosses between any two DOM
 * nodes regardless of which React tree they're in.
 */
export const EXTERNAL_TASK_DRAG_TYPE = "application/x-hustlytasker-task"

export interface ExternalTaskDragPayload {
  source: "marketplace" | "guest"
  id: string
  title: string
  deadline?: string | null
  assignee?: string
  assigneeAvatar?: string | null
}
