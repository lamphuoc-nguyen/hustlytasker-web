"use client"

import {
  ComponentProps,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react"
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core"
import { Trash2Icon } from "lucide-react"

import { Badge } from "@/components/reui/badge"
import { canManageWorkspace } from "@/lib/access"
import { isKnownTaskStatus } from "@/lib/constants/task"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { memberDisplayName, useWorkspaceMembers, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { ApiError, getTasks, updateTaskStatus } from "@/lib/api"
import type { TaskListItemResponse, TaskStatusValue } from "@/lib/api"
import { EXTERNAL_TASK_DRAG_TYPE, type ExternalTaskDragPayload } from "@/lib/kanban-drop"
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanColumnHandle,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
} from "@/components/reui/kanban"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { toast } from "@/components/ui/toast"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import TaskDetailModal from "@/components/dashboard/task-detail-modal"
import {
  NoProfile,
  NoWorkspace,
  WorkspaceError,
  WorkspaceLoading,
} from "@/components/dashboard/workspace-gate"
import { cn } from "@/lib/utils"

interface BoardTask {
  id: string
  title: string
  type: string
  status: TaskStatusValue
  version: number
  assignee?: string
  assigneeAvatar?: string
  dueDate?: string
}

const TASKS_PAGE_SIZE = 200

/**
 * Mirrors the dashboard's real task pipeline (see TASK_STATUS_LABELS in
 * lib/constants/task.ts): "assigned" is the "Nhận task" status, "review" and
 * "clientReview" each roll up several internal/client review sub-statuses
 * into one column, matching the 6-column board shown on the dashboard home.
 * "Đang đợi giao" (unassigned/waiting) tasks live in the Marketplace widget
 * instead of a board column, and "Đã huỷ" (cancelled) tasks drop off the
 * board entirely — neither has a column here.
 */
const READ_STATUS_TO_COLUMN: Partial<Record<TaskStatusValue, string>> = {
  "Nhận task": "assigned",
  "Đang thực hiện": "inProgress",
  Revision: "inProgress",
  "Đã nộp video (nội bộ)": "review",
  "Đang sửa feedback (nội bộ)": "review",
  "Đã sửa feedback (nội bộ)": "review",
  "Đã gửi video (khách)": "clientReview",
  "Đã nhận feedback (khách)": "clientReview",
  "Đã sửa feedback (khách)": "clientReview",
  "Quá hạn": "overdue",
  "Hoàn tất": "completed",
}

/**
 * The status a plain drag-to-column move writes. Only the 4 "plain" columns
 * are valid drop targets — "review"/"clientReview" map to several guarded
 * review-pipeline sub-statuses each (see REVIEW_PIPELINE_STATUSES in
 * lib/constants/task.ts) that trigger side effects (client share links,
 * notifications) only their own dedicated flow on the Video Review page
 * triggers correctly, so a plain status write must not target them.
 */
const DROP_COLUMN_TO_STATUS: Partial<Record<string, TaskStatusValue>> = {
  assigned: "Nhận task",
  inProgress: "Đang thực hiện",
  overdue: "Quá hạn",
  completed: "Hoàn tất",
}

function bucketTasks(
  tasks: TaskListItemResponse[],
  membersById: Map<string, WorkspaceMemberRow>
): Record<string, BoardTask[]> {
  const columns: Record<string, BoardTask[]> = {
    assigned: [],
    inProgress: [],
    review: [],
    clientReview: [],
    overdue: [],
    completed: [],
  }
  for (const task of tasks) {
    if (!isKnownTaskStatus(task.status)) continue
    const column = READ_STATUS_TO_COLUMN[task.status]
    if (!column) continue
    const member = task.assigneeId ? membersById.get(task.assigneeId) : undefined
    columns[column].push({
      id: task.id,
      title: task.title,
      type: task.type,
      status: task.status,
      version: task.version,
      assignee: member ? memberDisplayName(member) : undefined,
      assigneeAvatar: member?.avatarUrl ?? undefined,
      dueDate: task.deadline ? dueDateFormatter.format(new Date(task.deadline)) : undefined,
    })
  }
  return columns
}

function findColumnOf(columns: Record<string, BoardTask[]>, taskId: string): string | null {
  return Object.entries(columns).find(([, tasks]) => tasks.some((t) => t.id === taskId))?.[0] ?? null
}

const dueDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
})

const COLUMN_TITLES: Record<string, string> = {
  assigned: "Assigned",
  inProgress: "In Progress",
  review: "Internal Review",
  clientReview: "Client Review",
  overdue: "Overdue",
  completed: "Completed",
}

/**
 * Same bordered-tint pattern as `roleFilterTones` in members-view.tsx: a
 * status pill needs a border (not just a tint) to read at this small a size,
 * and violet/indigo have no theme token so they're raw Tailwind hues here too.
 */
const COLUMN_BADGE_STYLES: Record<string, string> = {
  assigned:
    "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300",
  inProgress:
    "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  review:
    "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/15 dark:text-violet-300",
  clientReview:
    "border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-400/15 dark:text-indigo-300",
  overdue:
    "border-destructive/20 bg-destructive/10 text-destructive dark:border-destructive/40 dark:bg-destructive/15",
  completed:
    "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300",
}

/** Review-pipeline columns aren't valid drag targets — see DROP_COLUMN_TO_STATUS. */
const READONLY_COLUMNS = new Set(["review", "clientReview"])

interface TaskCardProps
  extends Omit<ComponentProps<typeof KanbanItem>, "value" | "children"> {
  task: BoardTask
  asHandle?: boolean
  isOverlay?: boolean
  canCancel?: boolean
  onOpen?: (taskId: string) => void
  onCancel?: (taskId: string) => void
}

function TaskCard({
  task,
  asHandle,
  isOverlay,
  canCancel,
  onOpen,
  onCancel,
  ...props
}: TaskCardProps) {
  const card = (
    <Card
      role={isOverlay || !onOpen ? undefined : "button"}
      tabIndex={isOverlay || !onOpen ? undefined : 0}
      onClick={isOverlay || !onOpen ? undefined : () => onOpen(task.id)}
      onKeyDown={
        isOverlay || !onOpen
          ? undefined
          : (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onOpen(task.id)
              }
            }
      }
      className={cn(!isOverlay && onOpen && "cursor-pointer transition-colors hover:bg-muted/40")}
    >
      <CardContent className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <Tooltip>
            <TooltipTrigger render={<span className="line-clamp-1 text-sm font-medium" />}>
              {task.title}
            </TooltipTrigger>
            <TooltipContent>{task.title}</TooltipContent>
          </Tooltip>
          <Badge
            variant="default"
            className="pointer-events-none h-5 shrink-0 rounded-sm px-1.5 text-[11px]"
          >
            {task.type}
          </Badge>
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          {task.assignee && (
            <div className="flex items-center gap-1">
              <Avatar className="size-4">
                <AvatarImage src={task.assigneeAvatar} />
                <AvatarFallback>{task.assignee.charAt(0)}</AvatarFallback>
              </Avatar>
              <span className="line-clamp-1">{task.assignee}</span>
            </div>
          )}
          {task.dueDate && (
            <time className="text-[10px] whitespace-nowrap tabular-nums">
              {task.dueDate}
            </time>
          )}
        </div>
      </CardContent>
    </Card>
  )

  const cardContent =
    isOverlay || !canCancel ? (
      card
    ) : (
      <ContextMenu>
        <ContextMenuTrigger>{card}</ContextMenuTrigger>
        <ContextMenuContent className="w-48">
          <ContextMenuItem variant="destructive" onClick={() => onCancel?.(task.id)}>
            <Trash2Icon />
            Cancel task
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    )

  return (
    <KanbanItem value={task.id} {...props}>
      {asHandle && !isOverlay ? (
        <KanbanItemHandle>{cardContent}</KanbanItemHandle>
      ) : (
        cardContent
      )}
    </KanbanItem>
  )
}

interface TaskColumnProps
  extends Omit<ComponentProps<typeof KanbanColumn>, "children"> {
  tasks: BoardTask[]
  isOverlay?: boolean
  canCancel?: boolean
  onOpen?: (taskId: string) => void
  onCancel?: (taskId: string) => void
  onDropExternalTask?: (columnValue: string, payload: ExternalTaskDragPayload) => void
}

function TaskColumn({
  value,
  tasks,
  isOverlay,
  canCancel,
  onOpen,
  onCancel,
  onDropExternalTask,
  ...props
}: TaskColumnProps) {
  // Accepts a marketplace task or guest request dragged in from
  // board-widgets-panel.tsx (see lib/kanban-drop.ts) — a separate concern
  // from this column's own dnd-kit sortable drop target, so it's plain
  // native DnD state rather than anything routed through <Kanban>.
  const [isExternalDropTarget, setIsExternalDropTarget] = useState(false)

  function handleDragEnter(e: DragEvent) {
    if (!e.dataTransfer.types.includes(EXTERNAL_TASK_DRAG_TYPE)) return
    e.preventDefault()
    setIsExternalDropTarget(true)
  }

  function handleDragOver(e: DragEvent) {
    if (!e.dataTransfer.types.includes(EXTERNAL_TASK_DRAG_TYPE)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
  }

  function handleDragLeave(e: DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setIsExternalDropTarget(false)
  }

  function handleDrop(e: DragEvent) {
    const raw = e.dataTransfer.getData(EXTERNAL_TASK_DRAG_TYPE)
    if (!raw) return
    e.preventDefault()
    setIsExternalDropTarget(false)
    try {
      onDropExternalTask?.(value, JSON.parse(raw) as ExternalTaskDragPayload)
    } catch {
      // Malformed payload — nothing to recover, just drop it silently.
    }
  }

  return (
    <KanbanColumn value={value} {...props}>
      <Card
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "mb-2.5 transition-colors",
          isExternalDropTarget && "ring-2 ring-primary/50 bg-primary/[0.03]"
        )}
      >
        <CardHeader className="p-0">
          <KanbanColumnHandle
            render={(props) => (
              <div
                {...props}
                className="flex w-full cursor-grab items-center gap-2 p-5 active:cursor-grabbing"
              >
                <Badge
                  variant="outline"
                  radius="full"
                  className={cn(
                    "h-6 px-2.5 text-xs font-semibold",
                    COLUMN_BADGE_STYLES[value]
                  )}
                >
                  {COLUMN_TITLES[value]}
                </Badge>
                <Badge variant="outline">{tasks.length}</Badge>
              </div>
            )}
          />
        </CardHeader>
        <CardContent>
          <KanbanColumnContent
            value={value}
            className="flex flex-col gap-2.5 p-0.5"
          >
            {tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                asHandle={!isOverlay}
                canCancel={canCancel}
                onOpen={onOpen}
                onCancel={onCancel}
              />
            ))}
          </KanbanColumnContent>
        </CardContent>
      </Card>
    </KanbanColumn>
  )
}

export default function TaskBoardView() {
  const {
    profile,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)

  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])

  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])

  // The board's single source of truth: whatever the last fetch/mutation
  // returned, bucketed by real status. A drag's own mid-move visuals are
  // handled by <Kanban> itself via the separate `columns` state below; once a
  // move settles (handleDragEnd) it's persisted through the API and `tasks`
  // is refetched, which recomputes this and resyncs the board to the
  // server's answer, overwriting whatever the drag gesture guessed.
  const sourceColumns = useMemo(() => bucketTasks(tasks, membersById), [tasks, membersById])

  const [columns, setColumns] = useState<Record<string, BoardTask[]>>(sourceColumns)
  // Mirrors `sourceColumns` so the render-time check below can tell whether
  // it changed — the React-recommended way to reset state from a computed
  // value without an Effect (see "Adjusting state when a prop changes" in
  // the React docs), which also sidesteps the no-set-state-in-effect lint
  // rule an actual Effect here would trip.
  const [syncedSourceColumns, setSyncedSourceColumns] = useState(sourceColumns)
  if (sourceColumns !== syncedSourceColumns) {
    setSyncedSourceColumns(sourceColumns)
    setColumns(sourceColumns)
  }

  const loadTasks = useCallback(async () => {
    if (!workspaceId) return
    try {
      const res = await getTasks(workspaceId, { size: TASKS_PAGE_SIZE })
      setTasks(res.data.content)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't load tasks",
        description: err instanceof ApiError ? err.message : "Failed to load tasks.",
      })
    }
  }, [workspaceId])

  useEffect(() => {
    async function run() {
      if (!workspaceId) return
      await loadTasks()
    }
    run()
  }, [workspaceId, loadTasks])

  const dragStartColumnRef = useRef<string | null>(null)

  function handleDragStart(event: DragStartEvent) {
    dragStartColumnRef.current = findColumnOf(columns, String(event.active.id))
  }

  const handleColumnMove = useCallback(
    async (taskId: string, startColumn: string, endColumn: string) => {
      const targetStatus = DROP_COLUMN_TO_STATUS[endColumn]
      if (READONLY_COLUMNS.has(startColumn) || READONLY_COLUMNS.has(endColumn) || !targetStatus) {
        toast.add({
          type: "error",
          title: "Can't move this task here",
          description: "Internal/Client Review stages change from the Video Review page.",
        })
        await loadTasks()
        return
      }
      const task = tasks.find((t) => t.id === taskId)
      if (!task) {
        await loadTasks()
        return
      }
      try {
        await updateTaskStatus(taskId, { status: targetStatus, version: task.version })
        await loadTasks()
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't update task status",
          description: err instanceof ApiError ? err.message : "Failed to update task status.",
        })
        await loadTasks()
      }
    },
    [tasks, loadTasks]
  )

  function handleDragEnd(event: DragEndEvent) {
    const activeId = String(event.active.id)
    const startColumn = dragStartColumnRef.current
    dragStartColumnRef.current = null
    const endColumn = findColumnOf(columns, activeId)
    if (!startColumn || !endColumn || startColumn === endColumn) return
    void handleColumnMove(activeId, startColumn, endColumn)
  }

  const handleCancel = useCallback(
    async (taskId: string) => {
      const task = tasks.find((t) => t.id === taskId)
      if (!task) return
      try {
        await updateTaskStatus(taskId, { status: "Đã huỷ", version: task.version })
        await loadTasks()
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't cancel task",
          description: err instanceof ApiError ? err.message : "Failed to cancel task.",
        })
      }
    },
    [tasks, loadTasks]
  )

  // Turns a dragged-in marketplace task or guest request (see
  // lib/kanban-drop.ts) into a card on whichever column it was dropped on.
  // The claim/approve API call and removal from the source widget's own
  // list happen over there, in that widget's `onDragEnd` — this just
  // refetches so the newly-claimed task's real status places it correctly.
  const handleDropExternalTask = useCallback(() => {
    void loadTasks()
  }, [loadTasks])

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <Kanban
      value={columns}
      onValueChange={setColumns}
      getItemValue={(item) => item.id}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <KanbanBoard
        className={cn(
          "grid h-full items-start overflow-auto pb-2",
          // Auto-fit: as many 200px-min columns as fit per row, each stretched
          // to share the leftover width evenly — extra columns wrap to a new
          // row instead of forcing endless horizontal scroll. 200px (not the
          // app's usual min-w-72 ≈ 253px) so all 6 statuses have a realistic
          // shot at fitting in one row on a wide screen; a literal rem value
          // rather than a spacing-var multiple, since this track size isn't
          // meant to track the app's global --spacing scale.
          "grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))]"
        )}
      >
        {Object.entries(columns).map(([columnValue, columnTasks]) => (
          <TaskColumn
            key={columnValue}
            value={columnValue}
            tasks={columnTasks}
            canCancel={isWorkspaceAdmin}
            onOpen={setSelectedTaskId}
            onCancel={handleCancel}
            onDropExternalTask={handleDropExternalTask}
          />
        ))}
      </KanbanBoard>
      <KanbanOverlay>
        {({ value, variant }) => {
          if (variant === "column") {
            const columnTasks = columns[value] ?? []
            return <TaskColumn value={String(value)} tasks={columnTasks} isOverlay />
          }

          const task = Object.values(columns)
            .flat()
            .find((task) => task.id === value)

          if (!task) return null

          return <TaskCard task={task} isOverlay />
        }}
      </KanbanOverlay>

      <TaskDetailModal
        taskId={selectedTaskId}
        onOpenChange={(open) => !open && setSelectedTaskId(null)}
        members={members}
        isWorkspaceAdmin={isWorkspaceAdmin}
        onUpdated={loadTasks}
      />
    </Kanban>
  )
}
