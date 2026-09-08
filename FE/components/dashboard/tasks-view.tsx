"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  Ban,
  EllipsisVerticalIcon,
  Eye,
  Filter,
  Lock,
  RotateCcw,
  Search,
  Store,
  User,
  Users,
  Video,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatUsd } from "@/lib/format-money"
import {
  EDITABLE_STATUS_ITEMS,
  MEMBER_STATUS_ITEMS,
  REVIEW_PIPELINE_STATUSES,
  STATUS_ITEMS,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  isKnownTaskStatus,
} from "@/lib/constants/task"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useMarketplaceStatus } from "@/lib/hooks/use-marketplace-status"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import {
  ApiError,
  assignTask,
  claimTask,
  getMarketplaceTasks,
  getTasks,
  restoreCancelledTask,
  returnTask,
  unassignTask,
  updateTaskStatus,
} from "@/lib/api"
import type { TaskListItemResponse, TaskStatusValue } from "@/lib/api"
import { Filters } from "@/components/reui/filters/filters"
import { createFilterQuery, flattenFilterRules } from "@/components/reui/filters/filters-query"
import type { FilterField, FilterOption, FilterQuery } from "@/components/reui/filters/filters-types"
import { Frame, FrameHeader, FramePanel } from "@/components/reui/frame"
import { Badge as ReuiBadge } from "@/components/reui/badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import CreateTaskDialog from "@/components/dashboard/create-task/create-task-dialog"
import { submitTaskWizard } from "@/components/dashboard/create-task/submit-wizard"
import MarketplaceSwitcher from "@/components/dashboard/marketplace-switcher"
import TaskDetailModal from "@/components/dashboard/task-detail-modal"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

// Fetched in one page — there's no pagination UI yet, so this is the practical
// ceiling on how many of a workspace's tasks show up here at once.
const TASKS_PAGE_SIZE = 200

const dueDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

// Solid-color dots for the status filter chip, one hue per `TASK_STATUS_STYLES`
// family — restyled as bordered badges the same way the Team Members page
// does for its role filter (members-view.tsx's `roleFilterTones`): the light
// tint alone reads too quiet against a chip's own border.
const statusFilterTones: Record<TaskStatusValue, { dot: string; badge: string }> = {
  "Đang đợi giao": { dot: "bg-muted-foreground/50", badge: "border-border bg-muted text-muted-foreground" },
  "Nhận task": {
    dot: "bg-sky-500",
    badge:
      "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300",
  },
  "Đang thực hiện": {
    dot: "bg-violet-500",
    badge:
      "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/15 dark:text-violet-300",
  },
  Revision: {
    dot: "bg-amber-500",
    badge:
      "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  },
  "Quá hạn": {
    dot: "bg-destructive",
    badge: "border-destructive/20 bg-destructive/10 text-destructive dark:border-destructive/25 dark:bg-destructive/15",
  },
  "Hoàn tất": {
    dot: "bg-emerald-500",
    badge:
      "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300",
  },
  "Đã huỷ": { dot: "bg-muted-foreground/50", badge: "border-border bg-muted text-muted-foreground" },
  "Đã nộp video (nội bộ)": {
    dot: "bg-blue-500",
    badge:
      "border-blue-500/20 bg-blue-500/10 text-blue-700 dark:border-blue-400/25 dark:bg-blue-400/15 dark:text-blue-300",
  },
  "Đang sửa feedback (nội bộ)": {
    dot: "bg-amber-500",
    badge:
      "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  },
  "Đã sửa feedback (nội bộ)": {
    dot: "bg-blue-500",
    badge:
      "border-blue-500/20 bg-blue-500/10 text-blue-700 dark:border-blue-400/25 dark:bg-blue-400/15 dark:text-blue-300",
  },
  "Đã gửi video (khách)": {
    dot: "bg-indigo-500",
    badge:
      "border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-400/15 dark:text-indigo-300",
  },
  "Đã nhận feedback (khách)": {
    dot: "bg-amber-500",
    badge:
      "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  },
  "Đã sửa feedback (khách)": {
    dot: "bg-indigo-500",
    badge:
      "border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-400/15 dark:text-indigo-300",
  },
}

function StatusSwatch({ status }: { status: TaskStatusValue }) {
  return <span className={cn("size-2.5 shrink-0 rounded-full", statusFilterTones[status].dot)} />
}

const statusFilterOptions: FilterOption[] = STATUS_ITEMS.map((item) => ({
  value: item.value,
  label: item.label,
  icon: <StatusSwatch status={item.value} />,
}))

const taskStatusFilterField: FilterField = {
  id: "status",
  label: "Status",
  type: "multiselect",
  defaultOperator: "is_any_of",
  options: statusFilterOptions,
  renderValue: ({ options }) => {
    if (options.length === 0) return <>any status</>
    return (
      <span className="flex items-center gap-2">
        {options.map((option) => (
          <ReuiBadge
            key={option.value}
            variant="outline"
            className={cn("px-2 py-0.5", statusFilterTones[option.value as TaskStatusValue]?.badge)}
          >
            {option.label}
          </ReuiBadge>
        ))}
      </span>
    )
  },
  icon: <Filter />,
}

// Shared column widths so the header and every row line up regardless of cell content.
// Task gets 2fr (titles run long); the rest share the remaining width evenly (1fr each)
// instead of sitting at fixed px widths, which left a big gap between Task and everything
// else on wide screens. Checkbox/row-menu stay fixed — they're icon-sized, not text.
const ROW_GRID =
  "grid grid-cols-[16px_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_28px] items-center gap-3"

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

  const { open: marketplaceOpen, toggle: toggleMarketplaceOpen } = useMarketplaceStatus(workspaceId)
  const [poolTasks, setPoolTasks] = useState<TaskListItemResponse[]>([])
  const [poolLoading, setPoolLoading] = useState(false)
  const [dismissedPoolIds, setDismissedPoolIds] = useState<Set<string>>(new Set())
  const [claimingId, setClaimingId] = useState<string | null>(null)

  const [query, setQuery] = useState("")
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery([]))
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)

  const assigneeFilterField = useMemo<FilterField>(
    () => ({
      id: "assignee",
      label: "Assignee",
      type: "multiselect",
      defaultOperator: "is_any_of",
      options: [
        { value: "UNASSIGNED", label: "Unassigned" },
        ...members.map((m) => ({ value: m.userId, label: memberDisplayName(m) })),
      ],
      icon: <Users />,
    }),
    [members]
  )

  const taskFilterFields = useMemo<FilterField[]>(
    () => [assigneeFilterField, taskStatusFilterField],
    [assigneeFilterField]
  )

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

  const loadPool = useCallback(async () => {
    if (!workspaceId) return
    setPoolLoading(true)
    try {
      const res = await getMarketplaceTasks(workspaceId, { size: 24 })
      setPoolTasks(res.data.content)
    } catch {
      // Non-fatal — the pool section just stays empty until the next refresh.
    } finally {
      setPoolLoading(false)
    }
  }, [workspaceId])

  useEffect(() => {
    if (isWorkspaceAdmin || !marketplaceOpen) return
    async function run() {
      await loadPool()
    }
    run()
  }, [isWorkspaceAdmin, marketplaceOpen, loadPool])

  // Stale pool data left over from a role/marketplace-state switch is harmless —
  // the section below only ever renders it while this same condition holds.
  const visiblePoolTasks = useMemo(
    () =>
      isWorkspaceAdmin || !marketplaceOpen ? [] : poolTasks.filter((t) => !dismissedPoolIds.has(t.id)),
    [isWorkspaceAdmin, marketplaceOpen, poolTasks, dismissedPoolIds]
  )

  function passPoolTask(taskId: string) {
    setDismissedPoolIds((prev) => new Set(prev).add(taskId))
  }

  async function claimPoolTask(task: TaskListItemResponse) {
    setClaimingId(task.id)
    try {
      const { data: claimed } = await claimTask(task.id, task.version)
      setPoolTasks((prev) => prev.filter((t) => t.id !== task.id))
      await loadTasks()
      toast.add({
        type: "success",
        title: "Task claimed",
        description: task.title,
        actionProps: {
          children: "Undo",
          onClick: async () => {
            try {
              await returnTask(claimed.id, claimed.version)
              await Promise.all([loadTasks(), loadPool()])
            } catch (err) {
              toast.add({
                type: "error",
                title: "Couldn't undo the claim",
                description: err instanceof ApiError ? err.message : "Please try again.",
              })
            }
          },
        },
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't claim task",
        description: err instanceof ApiError ? err.message : "Someone may have already claimed it.",
      })
      loadPool()
    } finally {
      setClaimingId(null)
    }
  }

  const doneCount = tasks.filter((t) => t.status === "Hoàn tất").length

  const selectedAssignees = useMemo(() => {
    const rule = flattenFilterRules(filterQuery).find((r) => r.path[0] === "assignee")
    return (rule?.value as string[] | undefined) ?? []
  }, [filterQuery])

  const selectedStatuses = useMemo(() => {
    const rule = flattenFilterRules(filterQuery).find((r) => r.path[0] === "status")
    return (rule?.value as TaskStatusValue[] | undefined) ?? []
  }, [filterQuery])

  const hasActiveFilters =
    selectedAssignees.length > 0 || selectedStatuses.length > 0 || query.trim() !== ""

  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => Number(!a.deadline) - Number(!b.deadline)),
    [tasks]
  )

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase()
    return sortedTasks.filter((t) => {
      const matchesQuery = !q || t.title.toLowerCase().includes(q)
      const matchesAssignee =
        selectedAssignees.length === 0 ||
        selectedAssignees.some((a) => (a === "UNASSIGNED" ? t.assigneeId === null : t.assigneeId === a))
      const matchesStatus = selectedStatuses.length === 0 || selectedStatuses.includes(t.status as TaskStatusValue)
      return matchesQuery && matchesAssignee && matchesStatus
    })
  }, [sortedTasks, query, selectedAssignees, selectedStatuses])

  function updateFilterQuery(next: FilterQuery) {
    setFilterQuery(next)
  }

  function clearFilters() {
    setQuery("")
    setFilterQuery(createFilterQuery([]))
  }

  async function handleMarketplaceToggle(open: boolean) {
    const message = await toggleMarketplaceOpen(open)
    if (message) setError(message)
  }

  async function setStatus(task: TaskListItemResponse, status: TaskStatusValue) {
    try {
      await updateTaskStatus(task.id, { status, version: task.version })
      await loadTasks()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update task status.")
    }
  }

  // Backend TaskTransitionGuard.ensureCallerAllowed: only OWNER/ADMIN may move
  // a task into/out of a terminal status — checkbox is gated to admins to match.
  async function toggleDone(task: TaskListItemResponse) {
    const nextStatus: TaskStatusValue = task.status === "Hoàn tất" ? "Đang thực hiện" : "Hoàn tất"
    await setStatus(task, nextStatus)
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
    const result = await submitTaskWizard(workspaceId, form)
    if (result === null) await loadTasks()
    return result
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

      {isWorkspaceAdmin ? (
        <MarketplaceSwitcher open={marketplaceOpen} onOpenChange={handleMarketplaceToggle} />
      ) : (
        <span
          className={cn(
            "inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
            marketplaceOpen
              ? "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-500"
              : "border-border bg-muted/30 text-muted-foreground"
          )}
        >
          {marketplaceOpen ? <Store className="size-3.5" /> : <Lock className="size-3.5" />}
          Marketplace {marketplaceOpen ? "open" : "closed"}
        </span>
      )}

      {!isWorkspaceAdmin && marketplaceOpen && (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-foreground">Open for claim</h2>
            <span className="text-xs text-muted-foreground">
              {poolLoading ? "Loading..." : `${visiblePoolTasks.length} open`}
            </span>
          </div>

          {!poolLoading && visiblePoolTasks.length === 0 ? (
            <Card className="border-dashed p-6 text-center text-sm text-muted-foreground">
              Nothing left to claim right now — new tasks show up here as soon as they&apos;re posted.
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visiblePoolTasks.map((task) => {
                const dueDateLabel = formatDeadline(task.deadline)
                const claiming = claimingId === task.id
                return (
                  <Card key={task.id} className="flex flex-col gap-2.5 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="truncate rounded-full px-2.5 py-1">
                        {task.type}
                      </Badge>
                      {dueDateLabel && (
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          Due {dueDateLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-sm leading-snug font-semibold text-foreground">{task.title}</p>
                    <span className="text-lg font-heading font-bold text-foreground tabular-nums">
                      {task.jobPriceUSD != null && task.jobPriceUSD > 0 ? formatUsd(task.jobPriceUSD) : "—"}
                    </span>
                    <div className="mt-1 flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 gap-1.5"
                        disabled={claiming}
                        onClick={() => passPoolTask(task.id)}
                      >
                        <X className="size-3.5" />
                        Pass
                      </Button>
                      <Button
                        size="sm"
                        className="flex-1 gap-1.5"
                        disabled={claiming}
                        onClick={() => claimPoolTask(task)}
                      >
                        {claiming ? "Claiming..." : "Claim"}
                      </Button>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      <Frame stacked dense>
        <FrameHeader className="flex flex-row flex-wrap items-center gap-3">
          <InputGroup className="bg-background h-8 w-56">
            <InputGroupAddon align="inline-start">
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Search tasks..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query.length > 0 && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton aria-label="Clear search" title="Clear" onClick={() => setQuery("")}>
                  <X />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <Filters fields={taskFilterFields} query={filterQuery} onQueryChange={updateFilterQuery} showClear />

          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-8 gap-1.5 px-3 text-sm text-muted-foreground"
              onClick={clearFilters}
            >
              <Filter className="size-3.5" />
              Clear
            </Button>
          )}
        </FrameHeader>

        <FramePanel className="overflow-x-auto border-t border-border p-0">
          <div className="min-w-[900px]">
            <div
              className={cn(
                ROW_GRID,
                "border-b border-border px-5 py-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
              )}
            >
              <span />
            <span>Task</span>
            <span className="text-center">Status</span>
            <span className="text-center">Assignee</span>
            <span className="text-center">Type</span>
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
                    <Checkbox
                      checked={done}
                      disabled={!isWorkspaceAdmin}
                      onCheckedChange={() => toggleDone(task)}
                      aria-label={done ? "Mark task not done" : "Mark task done"}
                    />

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

                    <div className="flex min-w-0 justify-center">
                      {status && canEditStatus && !isReviewPipelineStatus ? (
                        <Select
                          items={statusItems}
                          value={status}
                          onValueChange={(v) => v && setStatus(task, v as TaskStatusValue)}
                        >
                          <SelectTrigger
                            className={cn("max-w-full truncate border-0", TASK_STATUS_STYLES[status])}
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
                            "inline-flex h-7 max-w-full items-center truncate rounded-full px-2.5 text-xs font-medium",
                            status ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
                          )}
                        >
                          {status ? TASK_STATUS_LABELS[status] : task.status}
                        </span>
                      )}
                    </div>

                    <div className="flex min-w-0 justify-center">
                      {isWorkspaceAdmin ? (
                        <AssigneePicker
                          members={members}
                          value={task.assigneeId}
                          onValueChange={(userId) => setAssignee(task, userId)}
                          currentUserId={currentUser?.id}
                          triggerClassName="h-7 w-40 rounded-full px-2.5 text-xs"
                        />
                      ) : (
                        <span className="flex min-w-0 items-center gap-1.5 truncate text-sm text-muted-foreground">
                          <User className="size-3.5 shrink-0" />
                          <span className="truncate">
                            {assignee ? memberDisplayName(assignee) : "Unassigned"}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="flex min-w-0 justify-center">
                      <Badge
                        variant="outline"
                        className="h-7 max-w-full truncate rounded-full px-2.5"
                      >
                        {task.type}
                      </Badge>
                    </div>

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
                        render={<Button variant="outline" size="icon" className="ml-auto" aria-label="More actions" />}
                      >
                        <EllipsisVerticalIcon aria-hidden="true" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem onClick={() => setSelectedTaskId(task.id)}>
                          <Eye aria-hidden="true" />
                          View details
                        </DropdownMenuItem>
                        <DropdownMenuItem render={<Link href={`/dashboard/tasks/${task.id}/review`} />}>
                          <Video aria-hidden="true" />
                          Review video
                        </DropdownMenuItem>
                        {isWorkspaceAdmin && status !== "Hoàn tất" && <DropdownMenuSeparator />}
                        {isWorkspaceAdmin && status === "Đã huỷ" && (
                          <DropdownMenuItem onClick={() => restoreTask(task)}>
                            <RotateCcw aria-hidden="true" />
                            Restore task
                          </DropdownMenuItem>
                        )}
                        {isWorkspaceAdmin && status !== "Đã huỷ" && status !== "Hoàn tất" && (
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setStatus(task, "Đã huỷ")}
                          >
                            <Ban aria-hidden="true" />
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
        </FramePanel>
      </Frame>

      <p className="text-xs text-muted-foreground">
        Tasks without a deadline appear at the bottom of the list.
      </p>

      <TaskDetailModal
        taskId={selectedTaskId}
        onOpenChange={(open) => !open && setSelectedTaskId(null)}
        members={members}
        isWorkspaceAdmin={isWorkspaceAdmin}
        onUpdated={loadTasks}
      />
    </div>
  )
}
