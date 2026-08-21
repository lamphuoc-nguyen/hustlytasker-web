"use client"

import { useMemo, useState } from "react"
import { Filter, Search, User, Users } from "lucide-react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import CreateTaskDialog from "@/components/dashboard/create-task/create-task-dialog"
import MarketplaceSwitcher from "@/components/dashboard/marketplace-switcher"
import { getVideoNames, type CreateTaskFormData } from "@/components/dashboard/create-task/types"
import { mockAssignees, mockClients } from "@/lib/mock/create-task"
import {
  initialTasks,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type TaskItem,
  type TaskStatus,
} from "@/lib/mock/tasks"

// "ALL" = every task, "UNASSIGNED" = tasks in the task queue, otherwise an assignee name.
type AssigneeFilter = "ALL" | "UNASSIGNED" | string
type StatusFilter = "ALL" | TaskStatus

const dueDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
const amountFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

const STATUS_STYLES: Record<TaskStatus, string> = {
  todo: "bg-muted text-muted-foreground",
  in_progress: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  revision: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  done: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
}

const STATUS_ITEMS = TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] }))
const STATUS_FILTER_ITEMS = [{ value: "ALL", label: "All statuses" }, ...STATUS_ITEMS]

// Shared column widths so the header and every row line up regardless of cell content.
const ROW_GRID =
  "grid grid-cols-[16px_minmax(0,1fr)_136px_144px_92px_60px_92px] items-center gap-3"

function formatDueDate(dueDate: string | null) {
  if (!dueDate) return null
  return dueDateFormatter.format(new Date(`${dueDate}T00:00:00`))
}

function isOverdue(task: TaskItem) {
  if (!task.dueDate || task.status === "done") return false
  return new Date(`${task.dueDate}T00:00:00`) < new Date(new Date().toDateString())
}

export default function TasksView() {
  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks)
  const [query, setQuery] = useState("")
  const [assigneeFilter, setAssigneeFilter] = useState<AssigneeFilter>("ALL")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL")

  const doneCount = tasks.filter((t) => t.status === "done").length
  const hasActiveFilters = assigneeFilter !== "ALL" || statusFilter !== "ALL" || query.trim() !== ""

  // Tasks without a due date sink to the bottom; order is otherwise preserved.
  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => Number(!a.dueDate) - Number(!b.dueDate)),
    [tasks]
  )

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase()
    return sortedTasks.filter((t) => {
      const matchesQuery = !q || t.name.toLowerCase().includes(q)
      const matchesAssignee =
        assigneeFilter === "ALL" ||
        (assigneeFilter === "UNASSIGNED" ? t.assignee === null : t.assignee === assigneeFilter)
      const matchesStatus = statusFilter === "ALL" || t.status === statusFilter
      return matchesQuery && matchesAssignee && matchesStatus
    })
  }, [sortedTasks, query, assigneeFilter, statusFilter])

  function clearFilters() {
    setQuery("")
    setAssigneeFilter("ALL")
    setStatusFilter("ALL")
  }

  function setStatus(id: string, status: TaskStatus) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)))
  }

  function toggleTask(id: string) {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status: t.status === "done" ? "todo" : "done" } : t))
    )
  }

  function setAssignee(id: string, assignee: string | null) {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, assignee } : t)))
  }

  function addTaskFromWizard(form: CreateTaskFormData) {
    const videoNames = getVideoNames(form.videoNames)
    const clientName = mockClients.find((c) => c.id === form.clientId)?.name
    const assignee = mockAssignees.find((a) => a.id === form.assigneeId)?.name ?? null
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
        taskType: form.taskType,
        status: "todo",
        assignee,
        amountVnd: Number(form.editorRewardVnd) || 0,
        dueDate: form.deadline || null,
      },
    ])
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-heading text-3xl font-bold text-foreground">Tasks</h1>
            <Badge variant="secondary" className="translate-y-px rounded-full px-2.5 py-1">
              {tasks.length} Task
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {doneCount} of {tasks.length} done
          </p>
        </div>
        <CreateTaskDialog onCreate={addTaskFromWizard} />
      </div>

      <MarketplaceSwitcher />

      <Card className="flex flex-wrap items-center gap-2 p-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks..."
            className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        <div className="hidden h-6 w-px shrink-0 bg-border sm:block" />

        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" size="sm" className="h-9 gap-1.5 px-3 text-sm" />}
            >
              <Users className="size-3.5" />
              {assigneeFilter === "ALL"
                ? "All assignees"
                : assigneeFilter === "UNASSIGNED"
                  ? "Unassigned"
                  : assigneeFilter}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuCheckboxItem
                checked={assigneeFilter === "ALL"}
                onCheckedChange={() => setAssigneeFilter("ALL")}
              >
                All assignees
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={assigneeFilter === "UNASSIGNED"}
                onCheckedChange={() => setAssigneeFilter("UNASSIGNED")}
              >
                Unassigned
              </DropdownMenuCheckboxItem>
              {mockAssignees.map((a) => (
                <DropdownMenuCheckboxItem
                  key={a.id}
                  checked={assigneeFilter === a.name}
                  onCheckedChange={() => setAssigneeFilter(a.name)}
                >
                  {a.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Select
            items={STATUS_FILTER_ITEMS}
            value={statusFilter}
            onValueChange={(v) => v && setStatusFilter(v as StatusFilter)}
          >
            <SelectTrigger className="!h-9 w-40 justify-between rounded-lg border-border px-3 text-sm font-medium text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {TASK_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {TASK_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-9 gap-1.5 px-3 text-sm text-muted-foreground"
            onClick={clearFilters}
          >
            <Filter className="size-3.5" />
            Clear
          </Button>
        )}
      </Card>

      <Card className="flex flex-col overflow-x-auto p-0">
        <div className="min-w-[860px]">
          <div
            className={cn(
              ROW_GRID,
              "border-b border-border px-5 py-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
            )}
          >
            <span />
            <span>Task</span>
            <span>Status</span>
            <span>Assignee</span>
            <span>Type</span>
            <span className="text-right">Deadline</span>
            <span className="text-right">Amount</span>
          </div>

          <div className="flex flex-col divide-y divide-border">
            {visibleTasks.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-muted-foreground">
                {hasActiveFilters
                  ? "No tasks match your filters."
                  : "No tasks yet."}
              </p>
            ) : (
              visibleTasks.map((task) => {
                const dueDateLabel = formatDueDate(task.dueDate)
                const overdue = isOverdue(task)
                const done = task.status === "done"

                return (
                  <div
                    key={task.id}
                    className={cn(ROW_GRID, "px-5 py-3.5 transition-colors hover:bg-muted/40")}
                  >
                    <Checkbox checked={done} onCheckedChange={() => toggleTask(task.id)} />

                    <div className="min-w-0">
                      <span
                        className={cn(
                          "block truncate text-sm",
                          done ? "text-muted-foreground line-through" : "text-foreground"
                        )}
                      >
                        {task.name}
                      </span>
                      {overdue && (
                        <span className="text-[11px] font-semibold tracking-wide text-destructive uppercase">
                          Overdue
                        </span>
                      )}
                    </div>

                    <Select
                      items={STATUS_ITEMS}
                      value={task.status}
                      onValueChange={(v) => v && setStatus(task.id, v as TaskStatus)}
                    >
                      <SelectTrigger
                        className={cn(
                          "w-full justify-between rounded-full border-0",
                          STATUS_STYLES[task.status]
                        )}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TASK_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {TASK_STATUS_LABELS[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      items={mockAssignees.map((a) => ({ value: a.name, label: a.name }))}
                      value={task.assignee ?? ""}
                      onValueChange={(v) => setAssignee(task.id, v || null)}
                    >
                      <SelectTrigger className="w-full min-w-0 justify-between">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <User className="size-3.5 shrink-0" />
                          <SelectValue placeholder="Unassigned" className="truncate" />
                        </span>
                      </SelectTrigger>
                      <SelectContent>
                        {mockAssignees.map((a) => (
                          <SelectItem key={a.id} value={a.name}>
                            {a.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Badge
                      variant="outline"
                      className="w-full justify-center truncate rounded-full px-2.5 py-1"
                    >
                      {task.taskType}
                    </Badge>

                    <span
                      className={cn(
                        "text-right text-xs tabular-nums",
                        overdue ? "font-semibold text-destructive" : "text-muted-foreground"
                      )}
                    >
                      {dueDateLabel ?? ""}
                    </span>

                    <span className="text-right text-xs font-medium text-foreground tabular-nums">
                      {task.amountVnd > 0 ? `₫ ${amountFormatter.format(task.amountVnd)}` : "—"}
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </Card>

      <p className="text-xs text-muted-foreground">
        Tasks without a due date appear at the bottom of the list.
      </p>
    </div>
  )
}
