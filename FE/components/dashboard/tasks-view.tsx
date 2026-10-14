"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Ban,
  BarChart3,
  Building2,
  CalendarDays,
  Columns3,
  FolderKanban,
  GanttChart,
  KanbanSquare,
  List,
  Lock,
  MessagesSquare,
  Store,
  Users,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatBytes } from "@/lib/format-bytes"
import { formatUsd } from "@/lib/format-money"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { canManageWorkspace, canWritePayroll } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { taskPlace, useClientTree } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useCommentUnreadCounts } from "@/lib/hooks/use-comment-unread-counts"
import { useMarketplaceStatus } from "@/lib/hooks/use-marketplace-status"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import type { TaskColumn } from "@/lib/task-status"
import { NO_SORT, sortTasks, type TaskSort } from "@/lib/task-sort"
import {
  assignTask,
  claimTask,
  getMarketplaceTasks,
  getTaskMediaSummary,
  getTasks,
  getUsage,
  returnTask,
  unassignTask,
  updateTaskPricing,
  updateTask,
} from "@/lib/api"
import type { TaskListItemResponse, TaskMediaSummaryResponse, UsageResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SortPopover,
  ToolbarCount,
  ToolbarSearch,
  ViewIconButton,
  ViewIcons,
} from "@/components/dashboard/task-toolbar"
import FirstBrandCard from "@/components/dashboard/first-brand-card"
import GettingStartedCard from "@/components/dashboard/getting-started-card"
import ProjectsOverview from "@/components/dashboard/projects-overview"
import ProjectTimelineSheet from "@/components/dashboard/project-timeline-sheet"
import ProjectLevelBoard from "@/components/dashboard/project-level-board"
import DiscussionDock from "@/components/dashboard/project/discussion-dock"
import ImportCloudFolderDialog from "@/components/dashboard/import-cloud-folder-dialog"
import CancelledTasksPanel from "@/components/dashboard/cancelled-tasks-panel"
import {
  createTasksInScope,
  moveTasksToStage,
  NewTaskMenu,
  SelectProjectDialog,
  UNTITLED_TASK,
} from "@/components/dashboard/create-task/new-task-menu"
import ProjectBulkBar from "@/components/dashboard/project/project-bulk-bar"
import { useTaskStatusMove } from "@/components/dashboard/project/use-task-status-move"
import { createTasksFromFiles } from "@/components/dashboard/create-task/create-from-files"
import { ProgressRing } from "@/components/dashboard/project/project-progress"
import ProjectKanban, {
  ALL_CARD_FIELDS,
  BOARD_DENSITIES,
  type CardField,
} from "@/components/dashboard/project/project-kanban"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import ProjectTaskList, {
  GLOBAL_LIST_COLUMNS,
  LIST_COLUMN_LABELS,
  type ListColumn,
} from "@/components/dashboard/project/project-task-list"
import type { TaskPricing } from "@/components/dashboard/project/pricing-cell"
import TaskFilterPopover, {
  EMPTY_TASK_FILTERS,
  filtersForAnotherWorkspace,
  matchesTaskFilters,
  type TaskFilters,
} from "@/components/dashboard/project/task-filter-popover"
import { TASK_PARAM, useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { useTaskChat } from "@/components/dashboard/chat/chat-dock"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

// Fetched in one page — there's no pagination UI yet, so this is the practical
// ceiling on how many of a workspace's tasks show up here at once.
const TASKS_PAGE_SIZE = 200

const TASKS_PATH = "/dashboard/tasks"
const GLOBAL_LAYOUT_KEY = "velox-global-task-columns"
const DEFAULT_COLUMNS: ListColumn[] = [
  "chat",
  "brand",
  "project",
  "subfolder",
  "due",
  "assignee",
  "pricing",
  "status",
  "revisions",
]
const VIEWS = ["list", "kanban", "folders", "workload", "calendar", "analytics"] as const
type View = (typeof VIEWS)[number]
/** Views that show the workspace's own pages in place, as the reference does, rather than the task list. */
const PAGE_VIEWS = new Set<View>(["workload", "calendar", "analytics"])
/** Workspace admins only — the pages behind them are guarded the same way. */
// "folders" (the project folders) is open to editors too: the server lists only the folders holding their tasks.
const ADMIN_VIEWS = new Set<View>(["workload", "analytics"])

// Loaded only when their view is picked: each is a whole page of its own.
const TeamPerformanceView = dynamic(() => import("@/components/dashboard/team-performance-view"))
const CalendarView = dynamic(() => import("@/components/dashboard/calendar-view"))
const ReportsView = dynamic(() => import("@/components/dashboard/reports/reports-view"))

const dueDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

/**
 * Late, as the server says (spec v2 §9.6/§13): status Overdue, or past due while the agency's switch C3 is on — a
 * review-stage task keeps its status and only carries the flag. Never worked out from the date here: the server knows
 * C3, Vietnam time and the "date-only = end of day" rule.
 */
const isOverdue = (task: TaskListItemResponse) => task.overdue === true

/**
 * Global View, laid out like the reference: a header card for the agency (Timeline, Discussion, overdue work,
 * storage), one toolbar (New Task, search, filter, sort, columns, views), then every task in the workspace grouped by
 * stage — with the Brand / Project / Sub-folder it belongs to. Velox keeps its own additions around it: the first-brand
 * and getting-started cards, the marketplace, batch creation (in New Task) and the cancelled-task archive.
 *
 * `initialTaskId` is the old `/dashboard/tasks/<id>` address notifications link to: it opens that task in the task
 * view over this page.
 */
export default function TasksView({
  initialTaskId,
  projectLevel = false,
}: {
  initialTaskId?: string
  /** The Project Level View: projects on a board by where they stand, instead of tasks. */
  projectLevel?: boolean
} = {}) {
  const router = useRouter()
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
  const clientTree = useClientTree()
  const { byId, foldersByClient } = clientTree
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])
  const openTaskView = useOpenTask()

  useEffect(() => {
    if (initialTaskId) router.replace(`${TASKS_PATH}?${TASK_PARAM}=${encodeURIComponent(initialTaskId)}`)
  }, [initialTaskId, router])

  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [media, setMedia] = useState<Record<string, TaskMediaSummaryResponse>>({})
  const [usage, setUsage] = useState<UsageResponse | null>(null)

  const [storedView, setView] = useStoredPreference<View>("velox-global-view", "list", VIEWS)
  // A view remembered from an admin session falls back to the list for anyone who can't open it.
  const view: View = ADMIN_VIEWS.has(storedView) && !isWorkspaceAdmin ? "list" : storedView
  const pageView = PAGE_VIEWS.has(view)
  const [showCancelled, setShowCancelled] = useState(false)
  const [timelineOpen, setTimelineOpen] = useState(false)
  // The agency's Global channel, docked over the page as on the reference.
  const [discussionOpen, setDiscussionOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<TaskSort>(NO_SORT)
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_TASK_FILTERS)
  // Switching workspace (the page stays mounted) drops the period and people filters of the last one, before the list
  // is read again. Set during render — React's "adjusting state when a prop changes" pattern.
  const [filtersWorkspaceId, setFiltersWorkspaceId] = useState(workspaceId)
  if (filtersWorkspaceId !== workspaceId) {
    setFiltersWorkspaceId(workspaceId)
    setFilters(filtersForAnotherWorkspace)
  }
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [columns, setColumns] = useState<ListColumn[]>(DEFAULT_COLUMNS)
  const [cardFields] = useState<CardField[]>(ALL_CARD_FIELDS)
  // Shared with the project board: whoever reviews by thumbnail keeps comfortable, whoever triages keeps compact.
  const [density, setDensity] = useStoredPreference("velox-board-density", "comfortable", BOARD_DENSITIES)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  /** A stage's "+" (or files dropped on it) on Global View asks which project first, like New Task does. */
  const [addToStage, setAddToStage] = useState<{ column: TaskColumn; files?: File[] } | null>(null)

  const { open: marketplaceOpen, toggle: toggleMarketplaceOpen } = useMarketplaceStatus(workspaceId)
  const [poolTasks, setPoolTasks] = useState<TaskListItemResponse[]>([])
  const [poolLoading, setPoolLoading] = useState(false)
  const [dismissedPoolIds, setDismissedPoolIds] = useState<Set<string>>(new Set())
  const [claimingId, setClaimingId] = useState<string | null>(null)

  const loadTasks = useCallback(async () => {
    if (!workspaceId) return
    setError(null)
    try {
      const res = await getTasks(workspaceId, {
        size: TASKS_PAGE_SIZE,
        assigneeIds: [...filters.assignees],
        kinds: [...filters.kinds],
        // Payroll period round C: one period id, "none" (tasks without a period), or any.
        periodId: filters.period ?? undefined,
      })
      setTasks(res.data.content)
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load tasks."))
    } finally {
      setTasksLoading(false)
    }
  }, [workspaceId, filters.assignees, filters.kinds, filters.period])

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

  // Tasks changed elsewhere (the task view closing, board widgets) — see lib/task-events.ts.
  useEffect(() => {
    const onChanged = () => void loadTasks()
    window.addEventListener(TASKS_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, onChanged)
  }, [loadTasks])

  const taskIds = useMemo(() => tasks.map((t) => t.id), [tasks])
  const taskIdsKey = taskIds.join(",")
  const { counts: unreadComments, clearTask: clearUnreadComments } = useCommentUnreadCounts(workspaceId, taskIds)

  // Bumped when a file lands on a task the list already shows (dropped files), so its poster and version appear.
  const [mediaNonce, setMediaNonce] = useState(0)
  // Posters, outputs and the latest version come from the review side, one call per page of tasks.
  useEffect(() => {
    if (!workspaceId || !taskIdsKey) return
    let cancelled = false
    getTaskMediaSummary(workspaceId, taskIdsKey.split(","))
      .then((summaries) => {
        if (!cancelled) setMedia(Object.fromEntries(summaries.map((m) => [m.taskId, m])))
      })
      .catch(() => {
        // Rows fall back to the type icon and no version.
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, taskIdsKey, mediaNonce])

  // The header's storage figure — the agency's plan usage; hidden when it can't be read (not the owner, no plan).
  const profileId = profile?.id ?? null
  useEffect(() => {
    if (!profileId || !isWorkspaceAdmin) return
    let cancelled = false
    getUsage(profileId)
      .then(({ data }) => {
        if (!cancelled) setUsage(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [profileId, isWorkspaceAdmin])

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

  const visiblePoolTasks = useMemo(
    () => (isWorkspaceAdmin || !marketplaceOpen ? [] : poolTasks.filter((t) => !dismissedPoolIds.has(t.id))),
    [isWorkspaceAdmin, marketplaceOpen, poolTasks, dismissedPoolIds]
  )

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
                description: apiErrorMessage(err, "Please try again."),
              })
            }
          },
        },
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't claim task",
        description: apiErrorMessage(err, "Someone may have already claimed it."),
      })
      loadPool()
    } finally {
      setClaimingId(null)
    }
  }

  // The filter's "Created today / last 7 days" is measured from when the page opened — near enough, and stable.
  const [now] = useState(() => Date.now())
  const overdueCount = useMemo(() => tasks.filter(isOverdue).length, [tasks])
  const taskTypes = useMemo(() => [...new Set(tasks.map((t) => t.type).filter(Boolean))].sort(), [tasks])

  const visibleTasks = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = tasks.filter(
      (t) =>
        (!needle || t.title.toLowerCase().includes(needle)) &&
        (!overdueOnly || isOverdue(t)) &&
        matchesTaskFilters(t, media[t.id], filters, now)
    )
    return sortTasks(filtered, sort)
  }, [tasks, query, overdueOnly, now, sort, filters, media])

  const selectedTasks = visibleTasks.filter((t) => selected.has(t.id))

  const openTask = (taskId: string) => {
    clearUnreadComments(taskId)
    openTaskView(taskId)
  }

  // The list's Chat button: the task's chat docks in the corner, Messenger-style; the list stays usable.
  const openChat = useTaskChat()
  const openTaskChat = (taskId: string) => {
    clearUnreadComments(taskId)
    openChat(taskId)
  }

  // Status moves from the board, the list's status menus and row drags (spec v2 §10): the rules, T4, the send
  // confirmation and the error texts live in the hook.
  const statusMove = useTaskStatusMove({
    workspaceId,
    isAdmin: isWorkspaceAdmin,
    userId: currentUser?.id,
    onChanged: loadTasks,
  })
  const setStatus = statusMove.setStatus

  async function setAssignee(task: TaskListItemResponse, assigneeId: string | null) {
    try {
      if (assigneeId) await assignTask(task.id, { assigneeId, version: task.version })
      else await unassignTask(task.id, task.version)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't change the assignee",
        description: assigneeErrorMessage(err, "") || undefined,
      })
    }
    await loadTasks()
  }

  async function renameTask(task: TaskListItemResponse, title: string) {
    try {
      await updateTask(task.id, { title, version: task.version })
      await loadTasks()
      return null
    } catch (err) {
      if (apiErrorCode(err) === 1128) {
        await loadTasks()
        return "Changed by someone else — reloaded. Press Enter to save your name anyway."
      }
      return apiErrorMessage(err, "Couldn't rename the task.")
    }
  }

  /** Pricing: the client's price and the editor's pay, each in its own currency. The server converts both at its live
   * rate, writes the pay in dong to value and wageVND (payroll counts value), recomputes profit, and locks money once
   * payroll closes. */
  async function setPricing(task: TaskListItemResponse, pricing: TaskPricing) {
    try {
      await updateTaskPricing(task.id, {
        clientCurrency: pricing.clientCurrency,
        clientPrice: pricing.clientPrice,
        editorCurrency: pricing.editorCurrency,
        editorAmount: pricing.editorAmount,
        version: task.version,
      })
      await loadTasks()
      return null
    } catch (err) {
      if (apiErrorCode(err) === 1128) {
        await loadTasks()
        return "Changed by someone else — reloaded. Save again to keep your prices."
      }
      // A task in a locked or closed payroll period (1197), or whose editor is paid there (1348): English, by action.
      return payrollErrorMessage(err, "taskMoney", "Couldn't save the prices.")
    }
  }

  /** Deadline from the list's calendar: an ISO date-time, or null to clear it. */
  async function setDeadline(task: TaskListItemResponse, deadline: string | null) {
    try {
      await updateTask(task.id, deadline ? { deadline, version: task.version } : { clearDeadline: true, version: task.version })
      await loadTasks()
      return null
    } catch (err) {
      if (apiErrorCode(err) === 1128) {
        await loadTasks()
        return "Changed by someone else — reloaded. Pick the date again."
      }
      return apiErrorMessage(err, "Please try again.")
    }
  }

  async function addToProjectStage(clientId: number, column: TaskColumn) {
    if (!workspaceId) return
    const result = await createTasksInScope(workspaceId, { clientId }, { kind: "MEDIA", titles: [UNTITLED_TASK] })
    if ("error" in result) {
      toast.add({ type: "error", title: result.error })
      return
    }
    await moveTasksToStage(workspaceId, result.ids, column)
    await loadTasks()
  }

  function pickView(next: View) {
    setShowCancelled(false)
    setView(next)
  }

  async function handleMarketplaceToggle(open: boolean) {
    const message = await toggleMarketplaceOpen(open)
    if (message) setError(message)
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  const storagePercent =
    usage?.storageLimitBytes && usage.storageLimitBytes > 0
      ? Math.min(100, Math.round((usage.storageUsedBytes / usage.storageLimitBytes) * 100))
      : null
  const placeOf = (task: TaskListItemResponse) => taskPlace(byId, foldersByClient, task.clientId, task.projectFolderId)

  return (
    <div className="flex flex-col gap-4">
      {/* The agency at a glance. */}
      <section
        aria-label="Global"
        className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card px-4 py-3"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground">
          <Building2 className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">Global</p>
          <h1 className="truncate font-heading text-xl font-semibold text-foreground">{profile.name}</h1>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {isWorkspaceAdmin && clientTree.enabled && (
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setTimelineOpen(true)}>
              <GanttChart className="size-4" aria-hidden="true" />
              Timeline
            </Button>
          )}
          <Button
            variant={discussionOpen ? "secondary" : "outline"}
            size="sm"
            className="gap-1.5"
            aria-pressed={discussionOpen}
            onClick={() => setDiscussionOpen((open) => !open)}
          >
            <MessagesSquare className="size-4" aria-hidden="true" />
            Discussion
          </Button>
          {overdueCount > 0 && (
            <button
              type="button"
              aria-pressed={overdueOnly}
              onClick={() => setOverdueOnly((on) => !on)}
              title={overdueOnly ? "Show every task" : "Show only overdue tasks"}
              className={cn(
                "flex h-8 items-center gap-2 rounded-lg px-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase transition-colors hover:bg-muted",
                overdueOnly && "bg-destructive/10 text-destructive"
              )}
            >
              Overdue
              <span className="rounded-full bg-destructive/15 px-1.5 text-xs text-destructive tabular-nums">
                {overdueCount}
              </span>
            </button>
          )}
          {usage && (
            <Link
              href="/dashboard/files"
              className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase hover:bg-muted"
            >
              Storage
              <span className="text-xs font-semibold text-foreground normal-case tabular-nums">
                {formatBytes(usage.storageUsedBytes)}
                {usage.storageLimitBytes ? ` / ${formatBytes(usage.storageLimitBytes)}` : ""}
              </span>
              {storagePercent !== null && (
                <span className="flex items-center gap-1 text-xs font-semibold text-foreground normal-case tabular-nums">
                  <ProgressRing percent={storagePercent} />
                  {storagePercent}%
                </span>
              )}
            </Link>
          )}
          {isWorkspaceAdmin ? (
            <label
              className={cn(
                "flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium",
                marketplaceOpen ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400" : "border-border text-muted-foreground"
              )}
              title={marketplaceOpen ? "Open — team members can claim tasks" : "Closed — team members can't claim tasks"}
            >
              <Store className="size-3.5" aria-hidden="true" />
              Marketplace
              <Switch checked={marketplaceOpen} onCheckedChange={(on) => void handleMarketplaceToggle(on)} />
            </label>
          ) : (
            <span
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium",
                marketplaceOpen
                  ? "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-600 dark:text-emerald-400"
                  : "border-border bg-muted/30 text-muted-foreground"
              )}
            >
              {marketplaceOpen ? <Store className="size-3.5" /> : <Lock className="size-3.5" />}
              Marketplace {marketplaceOpen ? "open" : "closed"}
            </span>
          )}
        </div>
      </section>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {/* VX-E01/E02: before the first (real) brand, Global View starts there; after it, the getting-started checklist. */}
      {isWorkspaceAdmin &&
        clientTree.enabled &&
        !clientTree.loading &&
        !clientTree.error &&
        (clientTree.roots.every((r) => r.raw.sample) ? (
          <FirstBrandCard workspaceId={workspaceId} />
        ) : (
          <GettingStartedCard profileId={profile.id} workspaceId={workspaceId} />
        ))}

      {!isWorkspaceAdmin && marketplaceOpen && (
        <MarketplacePool
          loading={poolLoading}
          tasks={visiblePoolTasks}
          claimingId={claimingId}
          onPass={(id) => setDismissedPoolIds((prev) => new Set(prev).add(id))}
          onClaim={(task) => void claimPoolTask(task)}
        />
      )}

      {projectLevel && clientTree.enabled ? (
        <ProjectLevelBoard
          workspaceId={workspaceId}
          tasks={tasks}
          members={members}
          // Stage moves are admin work: both the agency role and the workspace role.
          canEdit={isWorkspaceAdmin && (profile.role === "OWNER" || profile.role === "ADMIN")}
        />
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2">
        {isWorkspaceAdmin && (
          <NewTaskMenu
            workspaceId={workspaceId}
            members={members}
            onCreated={() => loadTasks()}
            canCreatePeriod={canWritePayroll(workspaceRole, profile?.role)}
          />
        )}
        {!pageView && (
          <>
        <ToolbarSearch value={query} onChange={setQuery} />
        <TaskFilterPopover
          value={filters}
          onApply={setFilters}
          people={members.map((m) => ({ id: m.userId, name: memberDisplayName(m) }))}
          formats={taskTypes}
          showPeople={isWorkspaceAdmin}
          periodWorkspaceId={workspaceId}
        />
        <SortPopover value={sort} onChange={setSort} />
        {view === "list" && !showCancelled && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
              <Columns3 className="size-3.5" />
              Columns
              <ToolbarCount count={columns.length} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {GLOBAL_LIST_COLUMNS.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column}
                  checked={columns.includes(column)}
                  onCheckedChange={(on) =>
                    setColumns(GLOBAL_LIST_COLUMNS.filter((c) => (c === column ? on : columns.includes(c))))
                  }
                >
                  {LIST_COLUMN_LABELS[column]}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {isWorkspaceAdmin && (
          <ImportCloudFolderDialog compact workspaceId={workspaceId} onImported={() => void loadTasks()} />
        )}
          </>
        )}

        <div className="ml-auto flex items-center gap-1">
          {view === "kanban" && !showCancelled && (
            <SegmentedToggle
              value={density}
              onChange={setDensity}
              options={[
                { value: "comfortable", label: "Comfortable" },
                { value: "compact", label: "Compact" },
              ]}
            />
          )}
          {isWorkspaceAdmin && !pageView && (
            <Button
              variant={showCancelled ? "secondary" : "ghost"}
              size="sm"
              className="gap-1.5"
              aria-pressed={showCancelled}
              onClick={() => setShowCancelled((on) => !on)}
            >
              <Ban className="size-3.5" aria-hidden="true" />
              Cancelled
            </Button>
          )}
          <ViewIcons>
            <ViewIconButton
              label="List"
              icon={List}
              active={!showCancelled && view === "list"}
              onClick={() => pickView("list")}
            />
            <ViewIconButton
              label="Kanban"
              icon={KanbanSquare}
              active={!showCancelled && view === "kanban"}
              onClick={() => pickView("kanban")}
            />
            {clientTree.enabled && (
              <ViewIconButton
                label="Folders"
                icon={FolderKanban}
                active={!showCancelled && view === "folders"}
                onClick={() => pickView("folders")}
              />
            )}
            {isWorkspaceAdmin && (
              <ViewIconButton
                label="Workload"
                icon={Users}
                active={!showCancelled && view === "workload"}
                onClick={() => pickView("workload")}
              />
            )}
            <ViewIconButton
              label="Calendar"
              icon={CalendarDays}
              active={!showCancelled && view === "calendar"}
              onClick={() => pickView("calendar")}
            />
            {isWorkspaceAdmin && (
              <ViewIconButton
                label="Analytics"
                icon={BarChart3}
                active={!showCancelled && view === "analytics"}
                onClick={() => pickView("analytics")}
              />
            )}
          </ViewIcons>
        </div>
      </div>

      {pageView && !showCancelled ? (
        view === "workload" ? (
          <TeamPerformanceView />
        ) : view === "calendar" ? (
          <CalendarView />
        ) : (
          <ReportsView tab="production" />
        )
      ) : showCancelled && isWorkspaceAdmin ? (
        <CancelledTasksPanel
          key={workspaceId}
          workspaceId={workspaceId}
          members={members}
          onOpenTask={openTask}
          onRestored={loadTasks}
        />
      ) : view === "folders" && clientTree.enabled ? (
        <ProjectsOverview workspaceId={workspaceId} />
      ) : tasksLoading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading tasks...</p>
      ) : view === "kanban" ? (
        <ProjectKanban
          tasks={visibleTasks}
          membersById={membersById}
          projectNameOf={(id) => byId.get(id)?.name ?? null}
          media={media}
          unreadComments={unreadComments}
          density={density}
          fields={cardFields}
          canManage={isWorkspaceAdmin}
          moveActor={statusMove.actor}
          onOpen={openTask}
          onSetStatus={setStatus}
          onCancel={(task) => void setStatus(task, "Đã huỷ")}
          onStart={(task) => void statusMove.start(task)}
          onSubmit={(task) => void statusMove.submit(task)}
          onAddTask={(column) => setAddToStage({ column })}
        />
      ) : (
        <>
          {selectedTasks.length > 0 && (
            <ProjectBulkBar
              workspaceId={workspaceId}
              tasks={selectedTasks}
              members={members}
              currentUserId={currentUser?.id}
              onDone={() => {
                setSelected(new Set())
                void loadTasks()
              }}
              onClear={() => setSelected(new Set())}
            />
          )}
          <ProjectTaskList
            tasks={visibleTasks}
            members={members}
            currentUserId={currentUser?.id}
            unreadComments={unreadComments}
            media={media}
            columns={columns}
            canManage={isWorkspaceAdmin}
            moveActor={statusMove.actor}
            selected={selected}
            onSelectedChange={setSelected}
            onOpen={openTask}
            onOpenChat={openTaskChat}
            onRename={renameTask}
            onSetStatus={setStatus}
            onStart={(task) => void statusMove.start(task)}
            onSubmit={(task) => void statusMove.submit(task)}
            onSetAssignee={setAssignee}
            onCancel={(task) => void setStatus(task, "Đã huỷ")}
            onSetPricing={isWorkspaceAdmin ? setPricing : undefined}
            onSetDeadline={setDeadline}
            workspaceId={workspaceId}
            layoutKey={GLOBAL_LAYOUT_KEY}
            placeOf={placeOf}
            onReloadTasks={() => void loadTasks()}
            onAddToGroup={isWorkspaceAdmin ? (column) => setAddToStage({ column }) : undefined}
            onDropFiles={isWorkspaceAdmin ? (column, files) => setAddToStage({ column, files }) : undefined}
          />
        </>
      )}

      </>
      )}

      <SelectProjectDialog
        open={addToStage !== null}
        onOpenChange={(open) => !open && setAddToStage(null)}
        workspaceId={workspaceId}
        onContinue={async (scope) => {
          const pending = addToStage
          setAddToStage(null)
          if (!pending) return
          if (pending.files && currentUser) {
            await createTasksFromFiles({
              workspaceId,
              scope,
              column: pending.column,
              files: pending.files,
              assigneeId: currentUser.id,
              onEach: async () => {
                await loadTasks()
                setMediaNonce((n) => n + 1)
              },
            })
          } else {
            await addToProjectStage(scope.clientId, pending.column)
          }
        }}
      />

      {isWorkspaceAdmin && clientTree.enabled && (
        <ProjectTimelineSheet open={timelineOpen} onOpenChange={setTimelineOpen} workspaceId={workspaceId} />
      )}

      {/* "Send to the client?" — an admin's drop on Client Approval (or pick of Sent to client) is the real send. */}
      {statusMove.dialog}

      {discussionOpen && (
        <DiscussionDock
          profileId={profile.id}
          channelKey="global"
          projectName="Global"
          subtitle="Synced with Discussions"
          emptyHint="Talk to the whole team — everyone on it reads Global."
          members={members}
          currentUserId={currentUser?.id ?? null}
          tasks={tasks}
          onOpenTask={openTask}
          onClose={() => setDiscussionOpen(false)}
          onRead={() => {}}
        />
      )}
    </div>
  )
}


/** A member's view of the marketplace: work posted for anyone to claim. */
function MarketplacePool({
  loading,
  tasks,
  claimingId,
  onPass,
  onClaim,
}: {
  loading: boolean
  tasks: TaskListItemResponse[]
  claimingId: string | null
  onPass: (taskId: string) => void
  onClaim: (task: TaskListItemResponse) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-foreground">Open for claim</h2>
        <span className="text-xs text-muted-foreground">{loading ? "Loading..." : `${tasks.length} open`}</span>
      </div>
      {!loading && tasks.length === 0 ? (
        <Card className="border-dashed p-6 text-center text-sm text-muted-foreground">
          Nothing left to claim right now — new tasks show up here as soon as they&apos;re posted.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((task) => {
            const claiming = claimingId === task.id
            return (
              <Card key={task.id} className="flex flex-col gap-2.5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="truncate rounded-full px-2.5 py-1">
                    {task.type}
                  </Badge>
                  {task.deadline && (
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      Due {dueDateFormatter.format(new Date(task.deadline))}
                    </span>
                  )}
                </div>
                <p className="text-sm leading-snug font-semibold text-foreground">{task.title}</p>
                <span className="font-heading text-lg font-bold text-foreground tabular-nums">
                  {task.jobPriceUSD != null && task.jobPriceUSD > 0 ? formatUsd(task.jobPriceUSD) : "—"}
                </span>
                <div className="mt-1 flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 gap-1.5"
                    disabled={claiming}
                    onClick={() => onPass(task.id)}
                  >
                    <X className="size-3.5" />
                    Pass
                  </Button>
                  <Button size="sm" className="flex-1 gap-1.5" disabled={claiming} onClick={() => onClaim(task)}>
                    {claiming ? "Claiming..." : "Claim"}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
