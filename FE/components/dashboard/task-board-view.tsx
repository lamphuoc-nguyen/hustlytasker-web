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
import { InboxIcon, Trash2Icon } from "lucide-react"

import { Badge } from "@/components/reui/badge"
import { canManageWorkspace } from "@/lib/access"
import { isKnownTaskStatus } from "@/lib/constants/task"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { memberDisplayName, useWorkspaceMembers, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { useCommentUnreadCounts } from "@/lib/hooks/use-comment-unread-counts"
import { ApiError, getTasks, updateTaskStatus } from "@/lib/api"
import type { TaskListItemResponse, TaskStatusValue } from "@/lib/api"
import {
  EXTERNAL_TASK_DRAG_TYPE,
  GUEST_REQUEST_DRAG_TYPE,
  type ExternalTaskDragPayload,
} from "@/lib/kanban-drop"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import {
  COLUMN_BADGE_STYLES,
  COLUMN_TITLES,
  DROP_COLUMN_TO_STATUS,
  READ_STATUS_TO_COLUMN,
  READONLY_COLUMNS,
  type TaskColumn,
} from "@/lib/task-status"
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
import TaskDetailModal from "@/components/dashboard/task-detail-modal-lazy"
import CommentUnreadBadge from "@/components/dashboard/comment-unread-badge"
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
    if (!column || column === "waiting") continue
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




interface TaskCardProps
  extends Omit<ComponentProps<typeof KanbanItem>, "value" | "children"> {
  task: BoardTask
  asHandle?: boolean
  isOverlay?: boolean
  canCancel?: boolean
  onOpen?: (taskId: string) => void
  onCancel?: (taskId: string) => void
  unreadComments?: number
}

function TaskCard({
  task,
  asHandle,
  isOverlay,
  canCancel,
  onOpen,
  onCancel,
  unreadComments,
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
          <div className="flex shrink-0 items-center gap-1">
            <CommentUnreadBadge count={unreadComments} />
            <Badge
              variant="default"
              className="pointer-events-none h-5 shrink-0 rounded-sm px-1.5 text-[11px]"
            >
              {task.type}
            </Badge>
          </div>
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
  /** A guest request is being dragged over the board — this is the column it will land in. */
  isGuestDropTarget?: boolean
  /** Unread comment count per task id. Kept out of BoardTask so a poll doesn't reset the board mid-drag. */
  unreadCounts?: Record<string, number>
}

/**
 * Column drops are for marketplace tasks. A guest request bubbles past the
 * column to the board itself, which takes it anywhere (see GUEST_REQUEST_DRAG_TYPE).
 */
function isColumnDrag(e: DragEvent): boolean {
  const { types } = e.dataTransfer
  return types.includes(EXTERNAL_TASK_DRAG_TYPE) && !types.includes(GUEST_REQUEST_DRAG_TYPE)
}

function TaskColumn({
  value,
  tasks,
  isOverlay,
  canCancel,
  onOpen,
  onCancel,
  onDropExternalTask,
  isGuestDropTarget = false,
  unreadCounts,
  ...props
}: TaskColumnProps) {
  // Accepts a marketplace task dragged in from board-widgets-panel.tsx (see
  // lib/kanban-drop.ts) — a separate concern from this column's own dnd-kit
  // sortable drop target, so it's plain native DnD state rather than anything
  // routed through <Kanban>.
  const [isExternalDropTarget, setIsExternalDropTarget] = useState(false)

  function handleDragEnter(e: DragEvent) {
    if (!isColumnDrag(e)) return
    e.preventDefault()
    setIsExternalDropTarget(true)
  }

  function handleDragOver(e: DragEvent) {
    if (!isColumnDrag(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
  }

  function handleDragLeave(e: DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setIsExternalDropTarget(false)
  }

  function handleDrop(e: DragEvent) {
    if (!isColumnDrag(e)) return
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
          (isExternalDropTarget || isGuestDropTarget) && "ring-2 ring-primary/50 bg-primary/[0.03]"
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
                    COLUMN_BADGE_STYLES[value as TaskColumn]
                  )}
                >
                  {COLUMN_TITLES[value as TaskColumn]}
                </Badge>
                <Badge variant="outline">{tasks.length}</Badge>
              </div>
            )}
          />
        </CardHeader>
        <CardContent>
          {isGuestDropTarget && (
            <div className="mb-2.5 flex h-16 items-center justify-center rounded-lg border border-dashed border-primary/50 bg-primary/5 text-xs font-medium text-primary duration-150 animate-in fade-in-0">
              New task lands here
            </div>
          )}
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
                unreadComments={unreadCounts?.[task.id]}
              />
            ))}
          </KanbanColumnContent>
        </CardContent>
      </Card>
    </KanbanColumn>
  )
}

/** `clientId` narrows the board to one project (a brand includes its campaigns) — the project page's Kanban view. */
export default function TaskBoardView({ clientId }: { clientId?: number } = {}) {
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
  const taskIds = useMemo(() => tasks.map((t) => t.id), [tasks])
  const { counts: unreadComments, clearTask: clearUnreadComments } = useCommentUnreadCounts(workspaceId, taskIds)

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
      const res = await getTasks(workspaceId, { size: TASKS_PAGE_SIZE, clientId })
      setTasks(res.data.content)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't load tasks",
        description: err instanceof ApiError ? err.message : "Failed to load tasks.",
      })
    }
  }, [workspaceId, clientId])

  useEffect(() => {
    async function run() {
      if (!workspaceId) return
      await loadTasks()
    }
    run()
  }, [workspaceId, loadTasks])

  // A board widget just created or claimed a task (see lib/task-events.ts) — pick it up.
  useEffect(() => {
    const onTasksChanged = () => void loadTasks()
    window.addEventListener(TASKS_CHANGED_EVENT, onTasksChanged)
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, onTasksChanged)
  }, [loadTasks])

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
  // The claim/accept API call and removal from the source widget's own
  // list happen over there, in that widget's `onDragEnd` — which runs after
  // this drop, so this early refetch can miss the new task; the widget's
  // TASKS_CHANGED_EVENT (listener above) is what reliably places it.
  const handleDropExternalTask = useCallback(() => {
    void loadTasks()
  }, [loadTasks])

  // A guest request can be dropped anywhere on the board, not just on a column: accepting it always assigns the
  // new task to whoever dragged it, which puts it in Assigned no matter where it was let go (see
  // GUEST_REQUEST_DRAG_TYPE). The accept itself still runs in the widget's `onDragEnd`.
  const [guestDropActive, setGuestDropActive] = useState(false)

  function isGuestRequestDrag(e: DragEvent): boolean {
    return e.dataTransfer.types.includes(GUEST_REQUEST_DRAG_TYPE)
  }

  function handleBoardDragOver(e: DragEvent) {
    if (!isGuestRequestDrag(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    setGuestDropActive(true)
  }

  function handleBoardDragLeave(e: DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setGuestDropActive(false)
  }

  function handleBoardDrop(e: DragEvent) {
    if (!isGuestRequestDrag(e)) return
    e.preventDefault()
    setGuestDropActive(false)
    handleDropExternalTask()
  }

  // dragleave doesn't reliably fire when a drag is cancelled (Esc) or released over the board edge, so clear the
  // highlight whenever any drag finishes.
  useEffect(() => {
    if (!guestDropActive) return
    const clear = () => setGuestDropActive(false)
    window.addEventListener("dragend", clear)
    window.addEventListener("drop", clear)
    return () => {
      window.removeEventListener("dragend", clear)
      window.removeEventListener("drop", clear)
    }
  }, [guestDropActive])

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
      <div
        onDragEnter={handleBoardDragOver}
        onDragOver={handleBoardDragOver}
        onDragLeave={handleBoardDragLeave}
        onDrop={handleBoardDrop}
        className={cn(
          "relative h-full rounded-xl transition-[background-color,box-shadow] duration-150",
          guestDropActive && "bg-primary/[0.03] ring-2 ring-primary/40 ring-inset"
        )}
      >
        {guestDropActive && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4">
            <div className="flex items-center gap-2 rounded-full border border-primary/30 bg-background/95 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-lg backdrop-blur duration-150 animate-in fade-in-0 slide-in-from-bottom-2">
              <InboxIcon className="size-3.5 text-primary" />
              Drop anywhere to accept — it lands in Assigned, on you
            </div>
          </div>
        )}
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
              isGuestDropTarget={guestDropActive && columnValue === "assigned"}
              unreadCounts={unreadComments}
            />
          ))}
        </KanbanBoard>
      </div>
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
        onOpenChange={(open) => {
          if (open) return
          // Opening the task marked its comments read server-side.
          if (selectedTaskId) clearUnreadComments(selectedTaskId)
          setSelectedTaskId(null)
        }}
        members={members}
        isWorkspaceAdmin={isWorkspaceAdmin}
        onUpdated={loadTasks}
      />
    </Kanban>
  )
}
