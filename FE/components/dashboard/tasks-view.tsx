"use client"

import { useMemo, useState } from "react"
import { User } from "lucide-react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import CreateTaskDialog from "@/components/dashboard/create-task/create-task-dialog"
import { getVideoNames, type CreateTaskFormData } from "@/components/dashboard/create-task/types"
import { mockClients } from "@/lib/mock/create-task"
import { initialTasks, type TaskItem } from "@/lib/mock/tasks"

const dueDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

function formatDueDate(dueDate: string | null) {
  if (!dueDate) return null
  return dueDateFormatter.format(new Date(`${dueDate}T00:00:00`))
}

export default function TasksView() {
  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks)

  const doneCount = tasks.filter((t) => t.done).length

  // Tasks without a due date sink to the bottom; order is otherwise preserved.
  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => Number(!a.dueDate) - Number(!b.dueDate)),
    [tasks]
  )

  function toggleTask(id: string) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
  }

  function addTaskFromWizard(form: CreateTaskFormData) {
    const videoNames = getVideoNames(form.videoNames)
    const clientName = mockClients.find((c) => c.id === form.clientId)?.name
    const name =
      videoNames.length > 0
        ? videoNames[0] + (videoNames.length > 1 ? ` +${videoNames.length - 1} more` : "")
        : `${form.taskType}${clientName ? ` for ${clientName}` : ""}`

    setTasks((prev) => [
      ...prev,
      {
        id: `tk-${Date.now()}`,
        name,
        tag: "Feature",
        dueDate: form.deadline || null,
        done: false,
      },
    ])
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-bold text-foreground">Tasks</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {doneCount} of {tasks.length} done
          </p>
        </div>
        <CreateTaskDialog onCreate={addTaskFromWizard} />
      </div>

      <Card className="flex flex-col divide-y divide-border p-0">
        {sortedTasks.map((task) => {
          const dueDateLabel = formatDueDate(task.dueDate)

          return (
            <label
              key={task.id}
              className="flex cursor-pointer items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/40"
            >
              <Checkbox checked={task.done} onCheckedChange={() => toggleTask(task.id)} />

              <span
                className={cn(
                  "flex-1 truncate text-sm",
                  task.done ? "text-muted-foreground line-through" : "text-foreground"
                )}
              >
                {task.name}
              </span>

              <Badge variant="secondary" className="rounded-full px-2.5 py-1">
                {task.tag}
              </Badge>

              <span
                title="Assignee"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
              >
                <User className="size-3.5" />
              </span>

              <span className="w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {dueDateLabel ?? ""}
              </span>
            </label>
          )
        })}
      </Card>

      <p className="text-xs text-muted-foreground">
        Tasks without a due date appear at the bottom of the list.
      </p>
    </div>
  )
}
