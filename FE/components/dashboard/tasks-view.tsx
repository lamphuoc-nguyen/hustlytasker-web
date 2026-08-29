"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Filter, MoreHorizontal, Search, User, Users } from "lucide-react"

import { cn } from "@/lib/utils"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { formatUsd } from "@/lib/format-money"
import {
  DEFAULT_USD_TO_VND_RATE,
  REVIEW_PIPELINE_STATUSES,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  isKnownTaskStatus,
} from "@/lib/constants/task"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import {
  ApiError,
  assignTask,
  createTask,
  createTaskBatch,
  getMarketplaceStatus,
  getTasks,
  restoreCancelledTask,
  toggleMarketplace,
  unassignTask,
  updateTaskStatus,
  TASK_STATUSES,
} from "@/lib/api"
import type { CreateTaskBatchRow, TaskListItemResponse, TaskStatusValue } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { FormAlert } from "@/components/ui/form-alert"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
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
import TaskDetailModal from "@/components/dashboard/task-detail-modal"
import { getVideoNames, type CreateTaskFormData } from "@/components/dashboard/create-task/types"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

type AssigneeFilter = "ALL" | "UNASSIGNED" | string
type StatusFilter = "ALL" | TaskStatusValue

// Fetched in one page — there's no pagination UI yet, so this is the practical
// ceiling on how many of a workspace's tasks show up here at once.
const TASKS_PAGE_SIZE = 200

const dueDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

const STATUS_ITEMS = TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] }))
const STATUS_FILTER_ITEMS = [{ value: "ALL", label: "All statuses" }, ...STATUS_ITEMS]

// The review pipeline's own statuses move through the review page's guarded actions
// (submit/approve-send/confirm-fix) instead — several of them trigger side effects
// (client share link + notification, resolving open comments) that a plain status
// write here would silently skip. Excluded from the editable dropdown, but still
// selectable in the filter above so tasks already in review stay findable.
const EDITABLE_STATUS_ITEMS = STATUS_ITEMS.filter(
  (item) => !REVIEW_PIPELINE_STATUSES.includes(item.value)
)

// Backend `TaskTransitionGuard.ensureCallerAllowed`: non-admin workspace members can
// never move a task into a terminal (or client-facing) status — only OWNER/ADMIN can.
const TERMINAL_STATUSES: TaskStatusValue[] = ["Hoàn tất", "Đã huỷ"]
const MEMBER_STATUS_ITEMS = EDITABLE_STATUS_ITEMS.filter((item) => !TERMINAL_STATUSES.includes(item.value))

// Shared column widths so the header and every row line up regardless of cell content.
const ROW_GRID =
  "grid grid-cols-[16px_minmax(0,1fr)_150px_144px_92px_60px_92px_28px] items-center gap-3"

function formatDeadline(deadline: string | null) {
  if (!deadline) return null
  return dueDateFormatter.format(new Date(deadline))
}

export default function TasksView() {
  const { user: currentUser } = useCurrentUser()

  const {
    profile,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)

  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [marketplaceOpen, setMarketplaceOpen] = useState(false)

  const [query, setQuery] = useState("")
  const [assigneeFilter, setAssigneeFilter] = useState<AssigneeFilter>("ALL")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL")
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)

  const loadTasks = useCallback(async () => {
    if (!workspaceId) return
    setTasksLoading(true)
    setError(null)
    try {
      const res = await getTasks(workspaceId, { size: TASKS_PAGE_SIZE })
      setTasks(res.data.content)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tasks.")
    } finally {
      setTasksLoading(false)
    }
  }, [workspaceId])

  useEffect(() => {
    async function run() {
      if (!workspaceId) {
        if (!workspaceLoading) setTasksLoading(false)
        return
      }
      await loadTasks()
    }
    run()
  }, [workspaceId, workspaceLoading, loadTasks])

  useEffect(() => {
    if (!workspaceId || !isWorkspaceAdmin) return
    let cancelled = false
    getMarketplaceStatus(workspaceId)
      .then((res) => {
        if (!cancelled) setMarketplaceOpen(res.data.marketplaceOpen)
      })
      .catch(() => {
        // Non-fatal — leave the switcher at its default state.
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, isWorkspaceAdmin])

  const doneCount = tasks.filter((t) => t.status === "Hoàn tất").length
  const hasActiveFilters = assigneeFilter !== "ALL" || statusFilter !== "ALL" || query.trim() !== ""

  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => Number(!a.deadline) - Number(!b.deadline)),
    [tasks]
  )

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase()
    return sortedTasks.filter((t) => {
      const matchesQuery = !q || t.title.toLowerCase().includes(q)
      const matchesAssignee =
        assigneeFilter === "ALL" ||
        (assigneeFilter === "UNASSIGNED" ? t.assigneeId === null : t.assigneeId === assigneeFilter)
      const matchesStatus = statusFilter === "ALL" || t.status === statusFilter
      return matchesQuery && matchesAssignee && matchesStatus
    })
  }, [sortedTasks, query, assigneeFilter, statusFilter])

  function clearFilters() {
    setQuery("")
    setAssigneeFilter("ALL")
    setStatusFilter("ALL")
  }

  async function handleMarketplaceToggle(open: boolean) {
    if (!workspaceId) return
    setMarketplaceOpen(open)
    try {
      await toggleMarketplace(workspaceId, { open })
    } catch (err) {
      setMarketplaceOpen(!open)
      setError(err instanceof ApiError ? err.message : "Failed to update the marketplace.")
    }
  }

  async function setStatus(task: TaskListItemResponse, status: TaskStatusValue) {
    try {
      await updateTaskStatus(task.id, { status, version: task.version })
      await loadTasks()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update task status.")
    }
  }

  async function setAssignee(task: TaskListItemResponse, assigneeId: string | null) {
    try {
      if (assigneeId) {
        await assignTask(task.id, { assigneeId, version: task.version })
      } else {
        await unassignTask(task.id, task.version)
      }
      await loadTasks()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update assignee.")
    }
  }

  async function restoreTask(task: TaskListItemResponse) {
    try {
      await restoreCancelledTask(task.id, task.version)
      await loadTasks()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to restore task.")
    }
  }

  async function createTasksFromWizard(form: CreateTaskFormData): Promise<string | null> {
    if (!workspaceId) return "No active workspace."
    const videoNames = getVideoNames(form.videoNames)
    if (videoNames.length === 0) return "Add at least one video name."

    const clientId = form.clientId.trim() ? Number(form.clientId) : undefined
    const deadline = form.deadline ? `${form.deadline}T00:00:00` : undefined
    const jobPriceUSD = form.jobPriceUsd ? Number(form.jobPriceUsd) : undefined
    const wageVND = form.editorRewardVnd ? Number(form.editorRewardVnd) : undefined
    const assigneeId = form.assigneeId || undefined

    try {
      if (videoNames.length === 1) {
        // Single task — the batch endpoint doesn't accept asset links/notes, so
        // only go through here when there's exactly one video to carry them.
        const resources = [
          form.rawFootage,
          form.bRolls && `B-rolls: ${form.bRolls}`,
          form.script && `Script: ${form.script}`,
        ]
          .filter(Boolean)
          .join("\n")

        await createTask(workspaceId, {
          title: videoNames[0],
          clientId,
          assigneeId,
          deadline,
          type: form.taskType,
          jobPriceUSD,
          wageVND,
          exchangeRate: DEFAULT_USD_TO_VND_RATE,
          references: form.references || undefined,
          resources: resources || undefined,
          collectFilesLink: form.collectedFile || undefined,
          fileLink: form.submission || undefined,
          notesEn: form.notes ? sanitizeNotesHtml(form.notes) : undefined,
        })
      } else {
        // Velox batch — one Task per video name, sharing client/type/deadline/price.
        // Asset links and notes aren't part of the batch DTO, so they're dropped here.
        const rows: CreateTaskBatchRow[] = videoNames.map((title) => ({
          title,
          clientId,
          assigneeId,
          deadline,
          type: form.taskType,
          jobPriceUSD,
          wageVND,
          exchangeRate: DEFAULT_USD_TO_VND_RATE,
        }))
        await createTaskBatch(workspaceId, { rows, skipInvalid: false })
      }
      await loadTasks()
      return null
    } catch (err) {
      return err instanceof ApiError ? err.message : "Failed to create task(s)."
    }
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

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
        {isWorkspaceAdmin && <CreateTaskDialog onCreate={createTasksFromWizard} members={members} />}
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {isWorkspaceAdmin && (
        <MarketplaceSwitcher open={marketplaceOpen} onOpenChange={handleMarketplaceToggle} />
      )}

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
                  : (members.find((m) => m.userId === assigneeFilter) &&
                      memberDisplayName(members.find((m) => m.userId === assigneeFilter)!)) ||
                    "Unknown"}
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
              {members.map((m) => (
                <DropdownMenuCheckboxItem
                  key={m.userId}
                  checked={assigneeFilter === m.userId}
                  onCheckedChange={() => setAssigneeFilter(m.userId)}
                >
                  {memberDisplayName(m)}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Select
            items={STATUS_FILTER_ITEMS}
            value={statusFilter}
            onValueChange={(v) => v && setStatusFilter(v as StatusFilter)}
          >
            <SelectTrigger className="!h-9 w-44 justify-between rounded-lg border-border px-3 text-sm font-medium text-foreground">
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
        <div className="min-w-[900px]">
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
            <span />
          </div>

          <div className="flex flex-col divide-y divide-border">
            {tasksLoading ? (
              <p className="px-5 py-6 text-center text-sm text-muted-foreground">Loading tasks...</p>
            ) : visibleTasks.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-muted-foreground">
                {hasActiveFilters ? "No tasks match your filters." : "No tasks yet."}
              </p>
            ) : (
              visibleTasks.map((task) => {
                const dueDateLabel = formatDeadline(task.deadline)
                const overdue = task.status === "Quá hạn"
                const done = task.status === "Hoàn tất"
                const status = isKnownTaskStatus(task.status) ? task.status : null
                // Backend: non-admin members may only edit the status of a task
                // assigned to them, and never into a terminal status (assignTask
                // itself is admin-only, so assignee is always admin-editable-only).
                const canEditStatus = isWorkspaceAdmin || task.assigneeId === currentUser?.id
                const isReviewPipelineStatus = status !== null && REVIEW_PIPELINE_STATUSES.includes(status)
                const statusItems = isWorkspaceAdmin ? EDITABLE_STATUS_ITEMS : MEMBER_STATUS_ITEMS
                const assignee = members.find((m) => m.userId === task.assigneeId)

                return (
                  <div
                    key={task.id}
                    className={cn(ROW_GRID, "px-5 py-3.5 transition-colors hover:bg-muted/40")}
                  >
                    <Checkbox checked={done} disabled aria-label="Task completed" />

                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedTaskId(task.id)}
                        className={cn(
                          "block truncate text-sm hover:underline",
                          done ? "text-muted-foreground line-through" : "text-foreground"
                        )}
                      >
                        {task.title}
                      </button>
                      {overdue && (
                        <span className="text-[11px] font-semibold tracking-wide text-destructive uppercase">
                          Overdue
                        </span>
                      )}
                    </div>

                    {status && canEditStatus && !isReviewPipelineStatus ? (
                      <Select
                        items={statusItems}
                        value={status}
                        onValueChange={(v) => v && setStatus(task, v as TaskStatusValue)}
                      >
                        <SelectTrigger
                          className={cn(
                            "w-full justify-between rounded-full border-0",
                            TASK_STATUS_STYLES[status]
                          )}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {statusItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span
                        className={cn(
                          "flex w-full items-center justify-center truncate rounded-full px-2.5 py-1 text-xs font-medium",
                          status ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
                        )}
                      >
                        {status ? TASK_STATUS_LABELS[status] : task.status}
                      </span>
                    )}

                    {isWorkspaceAdmin ? (
                      <Select
                        items={members.map((m) => ({ value: m.userId, label: memberDisplayName(m) }))}
                        value={task.assigneeId ?? ""}
                        onValueChange={(v) => setAssignee(task, v || null)}
                      >
                        <SelectTrigger className="w-full min-w-0 justify-between">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <User className="size-3.5 shrink-0" />
                            <SelectValue placeholder="Unassigned" className="truncate" />
                          </span>
                        </SelectTrigger>
                        <SelectContent>
                          {members.map((m) => (
                            <SelectItem key={m.userId} value={m.userId}>
                              {memberDisplayName(m)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-sm text-muted-foreground">
                        <User className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {assignee ? memberDisplayName(assignee) : "Unassigned"}
                        </span>
                      </span>
                    )}

                    <Badge
                      variant="outline"
                      className="w-full justify-center truncate rounded-full px-2.5 py-1"
                    >
                      {task.type}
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
                      {task.jobPriceUSD != null && task.jobPriceUSD > 0
                        ? formatUsd(task.jobPriceUSD)
                        : "—"}
                    </span>

                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <button
                            type="button"
                            title="More actions"
                            className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          />
                        }
                      >
                        <MoreHorizontal className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem onClick={() => setSelectedTaskId(task.id)}>
                          View details
                        </DropdownMenuItem>
                        <DropdownMenuItem render={<Link href={`/dashboard/tasks/${task.id}/review`} />}>
                          Review video
                        </DropdownMenuItem>
                        {isWorkspaceAdmin && status === "Đã huỷ" && (
                          <DropdownMenuItem onClick={() => restoreTask(task)}>
                            Restore task
                          </DropdownMenuItem>
                        )}
                        {isWorkspaceAdmin && status !== "Đã huỷ" && status !== "Hoàn tất" && (
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setStatus(task, "Đã huỷ")}
                          >
                            Cancel task
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </Card>

      <p className="text-xs text-muted-foreground">
        Tasks without a deadline appear at the bottom of the list.
      </p>

      <TaskDetailModal
        taskId={selectedTaskId}
        onOpenChange={(open) => !open && setSelectedTaskId(null)}
        members={members}
        isWorkspaceAdmin={isWorkspaceAdmin}
      />
    </div>
  )
}
