"use client"

import { useEffect, useState } from "react"
import { Plus } from "lucide-react"

import { cn } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { getTasks } from "@/lib/api"
import type { TaskListItemResponse } from "@/lib/api"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"

const dueDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
const WIDGET_TASK_COUNT = 5

export default function TotalTasksCard() {
  const { workspaceId } = useActiveWorkspace()
  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getTasks(workspaceId, { size: WIDGET_TASK_COUNT, sort: "createdAt,desc" })
      .then((res) => {
        if (!cancelled) setTasks(res.data.content)
      })
      .catch(() => {
        // Non-fatal for a dashboard widget — leave the list empty.
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  const doneCount = tasks.filter((t) => t.status === "Hoàn tất").length

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-foreground">Total Tasks</h3>
          <p className="text-xs text-muted-foreground">
            {doneCount} of {tasks.length} done
          </p>
        </div>
        <Button size="sm" variant="secondary" className="gap-1 rounded-full" render={<a href="/dashboard/tasks" />}>
          <Plus className="size-3.5" />
          Add task
        </Button>
      </div>

      <div className="flex flex-col gap-0.5">
        {tasks.length === 0 ? (
          <p className="px-1.5 py-1.5 text-sm text-muted-foreground">No tasks yet.</p>
        ) : (
          tasks.map((task) => {
            const isDone = task.status === "Hoàn tất"

            return (
              <div
                key={task.id}
                className="flex items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60"
              >
                <Checkbox checked={isDone} disabled className="mt-0.5" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      "truncate text-sm",
                      isDone ? "text-muted-foreground line-through" : "text-foreground"
                    )}
                  >
                    {task.title}
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="rounded-full border border-border px-1.5 py-0.5">
                      {task.type}
                    </span>
                    {task.deadline ? dueDateFormatter.format(new Date(task.deadline)) : ""}
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>
    </Card>
  )
}
