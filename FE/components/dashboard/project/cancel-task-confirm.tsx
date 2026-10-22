"use client"

import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { TaskListItemResponse } from "@/lib/api"

/**
 * BUG-S3-012 — "Cancel task" in a row's or card's menu asks first, like "Cancel tasks" in the selection bar does. A page
 * passes `ask` as the menu's `onCancel` and renders `dialog` once; `cancel` is what it already did on the click.
 */
export function useCancelTaskConfirm(cancel: (task: TaskListItemResponse) => void | Promise<void>): {
  ask: (task: TaskListItemResponse) => void
  dialog: ReactNode
} {
  const [task, setTask] = useState<TaskListItemResponse | null>(null)
  const dialog = (
    <Dialog open={task !== null} onOpenChange={(open) => !open && setTask(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this task?</DialogTitle>
          <DialogDescription>
            “{task?.title}” leaves the list and the board. You can restore it later from Trash › Tasks.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setTask(null)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              const target = task
              setTask(null)
              if (target) void cancel(target)
            }}
          >
            Cancel task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
  return { ask: setTask, dialog }
}
