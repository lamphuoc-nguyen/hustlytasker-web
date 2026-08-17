"use client"

import { useState } from "react"
import { Plus } from "lucide-react"

import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { mockTasks } from "@/lib/mock/dashboard"

const WIDGET_TASK_IDS = ["t2", "t4", "t8"]

const widgetTasks = mockTasks.filter((task) => WIDGET_TASK_IDS.includes(task.id))

export default function TotalTasksCard() {
  const [doneIds, setDoneIds] = useState<Set<string>>(
    () => new Set(widgetTasks.filter((task) => task.status === "Done").map((task) => task.id))
  )

  function toggleTask(id: string) {
    setDoneIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-foreground">Total Tasks</h3>
          <p className="text-xs text-muted-foreground">
            {doneIds.size} of {widgetTasks.length} done
          </p>
        </div>
        <Button size="sm" variant="secondary" className="gap-1 rounded-full">
          <Plus className="size-3.5" />
          Add task
        </Button>
      </div>

      <div className="flex flex-col gap-0.5">
        {widgetTasks.map((task) => {
          const isDone = doneIds.has(task.id)

          return (
            <label
              key={task.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60"
            >
              <Checkbox
                checked={isDone}
                onCheckedChange={() => toggleTask(task.id)}
                className="mt-0.5"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span
                  className={cn(
                    "truncate text-sm",
                    isDone ? "text-muted-foreground line-through" : "text-foreground"
                  )}
                >
                  {task.name}
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="rounded-full border border-border px-1.5 py-0.5">
                    {task.type}
                  </span>
                  {task.deadline}
                </span>
              </div>
            </label>
          )
        })}
      </div>
    </Card>
  )
}
