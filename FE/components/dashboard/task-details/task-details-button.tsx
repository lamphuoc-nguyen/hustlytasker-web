"use client"

import { useState } from "react"
import { PanelRightOpen } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Sheet, SheetTrigger } from "@/components/ui/sheet"
import { TaskDetailsPanel, type TaskDetailsPanelProps } from "./task-details-panel"

export type { TaskDetailsContext, TaskDetailsPlace } from "./task-details-panel"
export { TASK_VIEW_SHOWN_FIELDS, D10_DEFAULT_COLUMNS } from "./task-details-fields"

export interface TaskDetailsButtonProps extends TaskDetailsPanelProps {
  className?: string
}

function stop(event: React.SyntheticEvent) {
  event.stopPropagation()
}

/**
 * Escape is left alone: Base UI closes the innermost open popup with it (a tag popover first, then the panel) and
 * stops it there. Every other key stays inside — a row's drag sensor would otherwise read Space/Enter as "pick up".
 */
function stopKeys(event: React.KeyboardEvent) {
  if (event.key !== "Escape") event.stopPropagation()
}

/**
 * Files dragged over the open panel stay in it. React drag events bubble through the portal into the row's stage
 * group, whose drop zone creates new tasks from dropped files. A resource card in the panel takes files itself and
 * stops them there; anywhere else in the panel the drop is refused, so the browser doesn't open the file either.
 */
function keepDragInside(event: React.DragEvent) {
  event.stopPropagation()
  if (event.defaultPrevented || (event.type !== "dragover" && event.type !== "drop")) return
  event.preventDefault()
  if (event.type === "dragover" && event.dataTransfer) event.dataTransfer.dropEffect = "none"
}

/**
 * D10 — opens the task's Details panel. WP1.B mounts it on each list row (`variant="row"`, icon only), WP1.C in the
 * task header (`variant="header"`, "Details"). React events from the trigger and from the sheet (portaled, but still
 * this component's children) never reach the row: its thumbnail opens the task, its drag and context menu stay put.
 * While the panel is closed, a file dragged over the trigger still reaches the row like anywhere else on it.
 */
export function TaskDetailsButton({ className, variant = "row", ...panel }: TaskDetailsButtonProps) {
  const [open, setOpen] = useState(false)
  const drag = open ? keepDragInside : undefined
  return (
    <span
      className="contents"
      onClick={stop}
      onDoubleClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onContextMenu={stop}
      onKeyDown={stopKeys}
      onDragEnter={drag}
      onDragOver={drag}
      onDragLeave={drag}
      onDrop={drag}
    >
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size={variant === "header" ? "sm" : "icon-xs"}
              aria-label={`Details: ${panel.title}`}
              aria-haspopup="dialog"
              title={variant === "row" ? "Details" : undefined}
              className={cn(variant === "row" && "text-muted-foreground hover:text-foreground", className)}
            />
          }
        >
          <PanelRightOpen aria-hidden="true" className={variant === "row" ? "size-4" : undefined} />
          {variant === "header" && <span>Details</span>}
        </SheetTrigger>
        <TaskDetailsPanel {...panel} variant={variant} />
      </Sheet>
    </span>
  )
}

export default TaskDetailsButton
