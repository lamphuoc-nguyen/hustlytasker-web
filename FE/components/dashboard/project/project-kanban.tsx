"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core"
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import type { TaskListItemResponse, TaskMediaSummaryResponse, TaskStatusValue } from "@/lib/api"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import {
  COLUMN_ACCENTS,
  COLUMN_TITLES,
  CREATE_COLUMN_TO_STATUS,
  DROP_COLUMN_TO_STATUS,
  LIST_GROUPS,
  READONLY_COLUMNS,
  taskColumnOf,
  type TaskColumn,
} from "@/lib/task-status"
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
} from "@/components/reui/kanban"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { toast } from "@/components/ui/toast"
import CommentUnreadBadge from "@/components/dashboard/comment-unread-badge"
import FeedbackBadge from "@/components/dashboard/feedback-badge"
import TaskPoster from "@/components/dashboard/project/task-poster"

export type BoardDensity = "comfortable" | "compact"
export const BOARD_DENSITIES: readonly BoardDensity[] = ["comfortable", "compact"]

/** Optional card fields — the title (and, when comfortable, the thumbnail) always show. Order is display order. */
export type CardField = "type" | "due" | "version" | "assignee" | "feedback"

export const CARD_FIELD_LABELS: Record<CardField, string> = {
  type: "Type",
  due: "Due date",
  version: "Version & outputs",
  assignee: "Assignee",
  feedback: "Feedback",
}

export const ALL_CARD_FIELDS: CardField[] = ["type", "due", "version", "assignee", "feedback"]

/** A column's "+" makes a task there: To Do is where tasks start, the rest need a status to move it into. */
const canAddTo = (column: TaskColumn) => column === "todo" || CREATE_COLUMN_TO_STATUS[column] !== undefined

/** Not drop targets: the approval stages move only through the review screen, and Posted has no status yet. */
const LOCKED_COLUMNS = READONLY_COLUMNS

const dueFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

type Columns = Record<string, TaskListItemResponse[]>

function bucket(tasks: TaskListItemResponse[]): Columns {
  const columns: Columns = Object.fromEntries(LIST_GROUPS.map((c) => [c, []]))
  for (const task of tasks) {
    const column = taskColumnOf(task.status)
    if (column) columns[column].push(task)
  }
  return columns
}

function columnOf(columns: Columns, taskId: string) {
  return Object.keys(columns).find((key) => columns[key].some((t) => t.id === taskId)) ?? null
}

/** What every card reads besides its task — passed through unchanged from the page. */
interface CardContext {
  membersById: Map<string, WorkspaceMemberRow>
  media: Record<string, TaskMediaSummaryResponse>
  unreadComments: Record<string, number>
  /** The chip on compact cards — which project (brand or campaign) the task belongs to. */
  projectNameOf: (clientId: number) => string | null
  density: BoardDensity
  fields: CardField[]
}

export interface ProjectKanbanProps extends CardContext {
  /** Already searched, filtered and sorted by the page — each column keeps that order. */
  tasks: TaskListItemResponse[]
  /** Workspace ADMIN+: drag between stages, add and cancel. Everyone else reads and opens. */
  canManage: boolean
  onOpen: (taskId: string) => void
  onSetStatus: (task: TaskListItemResponse, status: TaskStatusValue) => Promise<void>
  onCancel: (task: TaskListItemResponse) => void
  /** "Add task" in a column — the page creates the task, then moves it into that column. */
  onAddTask: (column: TaskColumn) => void
}

/**
 * The project page's board: one column per pipeline stage (same buckets as the list), cards sized by
 * density. Comfortable shows the poster and its length so a QC pass can spot a video at a glance; compact
 * shrinks it to a small poster and adds the project chip so a PM sees more cards per column. A task with
 * several outputs expands in place to list them. Dragging a card writes that column's status through the same
 * single-task route as the list — review stages and "waiting" aren't drop targets.
 */
export default function ProjectKanban({
  tasks,
  membersById,
  media,
  unreadComments,
  projectNameOf,
  density,
  fields,
  canManage,
  onOpen,
  onSetStatus,
  onCancel,
  onAddTask,
}: ProjectKanbanProps) {
  const sourceColumns = useMemo(() => bucket(tasks), [tasks])
  // Board-local copy for the drag's own mid-move visuals; reset whenever the page's tasks change
  // (adjusted during render, not in an effect).
  const [columns, setColumns] = useState(sourceColumns)
  const [syncedSource, setSyncedSource] = useState(sourceColumns)
  if (sourceColumns !== syncedSource) {
    setSyncedSource(sourceColumns)
    setColumns(sourceColumns)
  }

  const dragStartColumn = useRef<string | null>(null)

  function handleDragStart(event: DragStartEvent) {
    dragStartColumn.current = columnOf(columns, String(event.active.id))
  }

  function handleDragEnd(event: DragEndEvent) {
    const taskId = String(event.active.id)
    const from = dragStartColumn.current
    dragStartColumn.current = null
    const to = columnOf(columns, taskId)
    const task = tasks.find((t) => t.id === taskId)
    const status = to ? DROP_COLUMN_TO_STATUS[to] : undefined
    if (!from || !to || from === to || !task) {
      // A reorder inside a column: the page's sort decides order, so put the card back.
      setColumns(sourceColumns)
      return
    }
    if (LOCKED_COLUMNS.has(from) || LOCKED_COLUMNS.has(to) || !status) {
      setColumns(sourceColumns)
      toast.add({
        type: "error",
        title: "Can't move this task here",
        description:
          from === "posted" || to === "posted"
            ? "Posting isn't tracked as a status yet."
            : "Approval stages change from the task's review screen.",
      })
      return
    }
    // The card stays in its new column until the page reloads tasks — success or not, that resyncs the board.
    void onSetStatus(task, status)
  }

  const cardProps: CardContext = { media, unreadComments, membersById, projectNameOf, density, fields }

  return (
    <Kanban
      value={columns}
      onValueChange={setColumns}
      getItemValue={(task) => task.id}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      disabled={!canManage}
    >
      <KanbanBoard className="flex items-start gap-3 overflow-x-auto pb-3">
        {LIST_GROUPS.map((column) => (
          <KanbanColumn
            key={column}
            value={column}
            // Columns stay in pipeline order; only cards move.
            locked
            className="flex max-h-[calc(100dvh-16rem)] min-h-40 w-[264px] shrink-0 flex-col rounded-xl bg-muted/60 p-2.5"
          >
            {/* As on the reference: "+", the stage's dot and name, its count — and its colour as a line underneath. */}
            <div className={cn("mb-2.5 flex items-center gap-2 border-b-2 px-1 pb-2", COLUMN_ACCENTS[column].underline)}>
              {canManage && canAddTo(column) && (
                <button
                  type="button"
                  onClick={() => onAddTask(column)}
                  aria-label={`Add a task to ${COLUMN_TITLES[column]}`}
                  className="flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
                >
                  <Plus className="size-3.5" />
                </button>
              )}
              <span className={cn("size-2 shrink-0 rounded-full", COLUMN_ACCENTS[column].dot)} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{COLUMN_TITLES[column]}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{columns[column]?.length ?? 0}</span>
            </div>
            <KanbanColumnContent value={column} className="min-h-0 flex-1 gap-2.5 overflow-y-auto p-0.5">
              {(columns[column] ?? []).map((task) => (
                <KanbanItem key={task.id} value={task.id}>
                  <KanbanItemHandle>
                    <BoardCard task={task} {...cardProps} canManage={canManage} onOpen={onOpen} onCancel={onCancel} />
                  </KanbanItemHandle>
                </KanbanItem>
              ))}
            </KanbanColumnContent>
            {canManage && canAddTo(column) && (
              <button
                type="button"
                onClick={() => onAddTask(column)}
                className="mt-2 flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
              >
                <Plus className="size-3.5" />
                Add task
              </button>
            )}
          </KanbanColumn>
        ))}
      </KanbanBoard>
      <KanbanOverlay>
        {({ value, variant }) => {
          if (variant !== "item") return null
          const task = tasks.find((t) => t.id === value)
          return task ? <BoardCard task={task} {...cardProps} canManage={false} overlay /> : null
        }}
      </KanbanOverlay>
    </Kanban>
  )
}

function BoardCard({
  task,
  media,
  unreadComments,
  membersById,
  projectNameOf,
  density,
  fields,
  canManage,
  overlay = false,
  onOpen,
  onCancel,
}: CardContext & {
  task: TaskListItemResponse
  canManage: boolean
  overlay?: boolean
  onOpen?: (taskId: string) => void
  onCancel?: (task: TaskListItemResponse) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const summary = media[task.id]
  const comfortable = density === "comfortable"
  const show = (field: CardField) => fields.includes(field)
  const assignee = task.assigneeId ? membersById.get(task.assigneeId) : undefined
  const assigneeName = assignee ? memberDisplayName(assignee) : null
  const openFeedback = summary?.openFeedbackCount ?? 0
  const outputs = summary?.outputs ?? []
  const canExpand = show("version") && outputs.length > 1 && !overlay
  const projectName = task.clientId != null ? projectNameOf(task.clientId) : null

  // "Sep 22 · V2" — the version is the latest delivered cut, not the task's lock counter. With several outputs the
  // expand toggle below says how many; a single output needs no toggle.
  const meta = [
    show("type") && !comfortable ? task.type : null,
    show("due") && task.deadline ? dueFormatter.format(new Date(task.deadline)) : null,
    show("version") && summary?.latestVersion ? `V${summary.latestVersion}` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  const badges = (
    <div className="flex shrink-0 items-center gap-1">
      <CommentUnreadBadge count={unreadComments[task.id]} />
      {show("feedback") && <FeedbackBadge count={openFeedback} />}
    </div>
  )

  const avatar = show("assignee") && assigneeName && (
    <Avatar className={cn("shrink-0", comfortable ? "size-6" : "size-5")} title={assigneeName}>
      <AvatarImage src={assignee?.avatarUrl ?? undefined} />
      <AvatarFallback className="text-[10px]">{getInitials(assigneeName)}</AvatarFallback>
    </Avatar>
  )

  const card = (
    <div
      role={overlay || !onOpen ? undefined : "button"}
      tabIndex={overlay || !onOpen ? undefined : 0}
      onClick={overlay ? undefined : () => onOpen?.(task.id)}
      onKeyDown={
        overlay
          ? undefined
          : (e) => {
              if (e.target !== e.currentTarget) return
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onOpen?.(task.id)
              }
            }
      }
      className={cn(
        "flex flex-col rounded-lg border border-border bg-card text-left shadow-xs transition-colors",
        comfortable ? "gap-2.5 p-2" : "gap-1.5 p-2",
        !overlay && "cursor-pointer hover:border-ring",
        overlay && "rotate-1 shadow-lg"
      )}
    >
      {comfortable ? (
        <>
          <div className="relative">
            <TaskPoster
              type={task.type}
              kind={task.kind}
              summary={summary}
              showDuration
              className="aspect-video w-full rounded-md"
              iconClassName="size-5"
            />
            {show("type") && (
              <span className="absolute top-1.5 left-1.5 rounded bg-background/90 px-1.5 py-px text-[10px] font-medium">
                {task.type}
              </span>
            )}
          </div>
          <div className="flex items-start gap-2 px-0.5">
            <p className="line-clamp-2 min-w-0 flex-1 text-sm font-medium">{task.title}</p>
            {badges}
          </div>
        </>
      ) : (
        // Compact: the same signals in one short block — a small poster instead of the full thumbnail.
        <div className="flex items-start gap-2">
          <TaskPoster type={task.type} kind={task.kind} summary={summary} className="h-8 w-12 rounded" iconClassName="size-3.5" />
          <p className="line-clamp-2 min-w-0 flex-1 text-[13px] leading-snug font-medium">{task.title}</p>
          {badges}
        </div>
      )}

      {(meta || avatar || (!comfortable && projectName)) && (
        <div className={cn("flex items-center gap-2", comfortable && "px-0.5")}>
          <span className="min-w-0 truncate text-xs text-muted-foreground tabular-nums">{meta}</span>
          {!comfortable && projectName && (
            <span className="max-w-24 shrink-0 truncate rounded-full bg-secondary px-1.5 py-px text-[10px] text-secondary-foreground">
              {projectName}
            </span>
          )}
          <span className="ml-auto" />
          {avatar}
        </div>
      )}

      {canExpand && (
        <div className={cn(comfortable && "px-0.5")}>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={(e) => {
              e.stopPropagation()
              setExpanded(!expanded)
            }}
            className="flex items-center gap-1 rounded px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            {outputs.length} outputs
          </button>
          {expanded && (
            <ul className="mt-1 flex flex-col gap-1 border-l border-border pl-2">
              {outputs.map((output) => (
                <li key={output.assetId}>
                  {/* Same destination as opening a video in Files: the task's review page. */}
                  <Link
                    href={`/dashboard/tasks/${task.id}/review`}
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-2 rounded px-1 py-1 text-xs transition-colors hover:bg-muted"
                  >
                    <TaskPoster
                      type={output.mediaKind === "VIDEO" ? "Video" : "Document"}
                      summary={output}
                      className="h-6 w-9 rounded-sm"
                      iconClassName="size-3"
                    />
                    <span className="min-w-0 flex-1 truncate">{output.name}</span>
                    {output.versionNumber != null && (
                      <span className="shrink-0 text-muted-foreground tabular-nums">V{output.versionNumber}</span>
                    )}
                    {show("feedback") && <FeedbackBadge count={output.openFeedbackCount} />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )

  if (overlay || !canManage || !onCancel) return card
  return (
    <ContextMenu>
      <ContextMenuTrigger>{card}</ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem variant="destructive" onClick={() => onCancel(task)}>
          <Trash2 />
          Cancel task
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
