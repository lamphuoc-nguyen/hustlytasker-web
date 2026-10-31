"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core"
import { ChevronDown, ChevronRight, Copy, Play, Plus, Send, Trash2 } from "lucide-react"

import { cn } from "@/lib/utils"
import type { TaskListItemResponse, TaskMediaSummaryResponse, TaskStatusChangeVia, TaskStatusValue } from "@/lib/api"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { COLUMN_ACCENTS, COLUMN_TITLES, LIST_GROUPS, taskColumnOf, type TaskColumn } from "@/lib/task-status"
import {
  canCreateEmptyIn,
  canDragOnBoard,
  canDragTask,
  checkColumnDrop,
  guidedActions,
  type TransitionActor,
} from "@/lib/task-transition-rules"
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
} from "@/components/reui/kanban"
import OnScreen from "@/components/dashboard/project/on-screen"
import { TaskContextMenu, TaskMoreMenu, type TaskMenuAction } from "@/components/dashboard/project/task-row-menu"
import { toast } from "@/components/ui/toast"
import CommentUnreadBadge from "@/components/dashboard/comment-unread-badge"
import FeedbackBadge from "@/components/dashboard/feedback-badge"
import TaskPoster from "@/components/dashboard/project/task-poster"
import TaskOverdueBadge from "@/components/dashboard/task-overdue-badge"
import { PersonChip } from "@/components/ui/person-chip"
import { removedPerson } from "@/lib/removed-member"
import { StatusChip } from "@/components/ui/status-chip"
import type { TurnSettings } from "@/lib/task-turn"
import {
  WRAPPING_STATUS_CHIP,
  dueText,
  rowTurnLabel,
  useBoardTurnSettings,
  type TaskRowContext,
} from "@/components/dashboard/project/project-task-list"
import { hasDeadline } from "@/lib/deadline"

export type BoardDensity = "comfortable" | "compact"
export const BOARD_DENSITIES: readonly BoardDensity[] = ["comfortable", "compact"]
/** A card's usual height, held until the card has been measured. */
const CARD_HEIGHT_ESTIMATES: Record<BoardDensity, number> = { comfortable: 230, compact: 100 }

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

/** A column's "+" makes an Untitled task with nobody on it — and such a task can only wait in To Do (spec v2 R4). */
const canAddTo = canCreateEmptyIn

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
  /** Workspace ADMIN+: add and cancel. Everyone else reads and opens. */
  canManage: boolean
  /**
   * Who is dragging (lib/task-transition-rules.ts): admins move any card; editors their own, within Production and
   * Internal review, and not at all while T4 is on. Without it only `canManage` drags, as before.
   */
  moveActor?: TransitionActor
  taskContextOf?: (task: TaskListItemResponse) => TaskRowContext
  onOpen: (taskId: string) => void
  /** A drop sends `via: "DRAG"`; the page handles the send confirmation and errors. */
  onSetStatus: (task: TaskListItemResponse, status: TaskStatusValue, via?: TaskStatusChangeVia) => void | Promise<void>
  onCancel: (task: TaskListItemResponse) => void
  /**
   * "Duplicate…" in a card's menus, for a card whose folder lets the viewer create tasks (its `canManage`, the same check
   * as New Task). Without it no card offers it.
   */
  onDuplicate?: (task: TaskListItemResponse) => void
  /** The task's editor: guided Start (Assigned → In progress) in the card's menu. */
  onStart?: (task: TaskListItemResponse) => void
  /** The task's editor: guided Submit for review with the uploaded cut. */
  onSubmit?: (task: TaskListItemResponse) => void
  /** "Add task" in a column — the page creates the task, then moves it into that column. */
  onAddTask: (column: TaskColumn) => void
  /**
   * The signed-in viewer, for "with you" and "You" on the cards. Without it the dragging actor's `userId` (the same
   * person: `useTaskStatusMove`) stands in.
   */
  currentUserId?: string | null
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
  moveActor,
  taskContextOf,
  onOpen,
  onSetStatus,
  onCancel,
  onDuplicate,
  onStart,
  onSubmit,
  onAddTask,
  currentUserId,
}: ProjectKanbanProps) {
  const actor: TransitionActor = moveActor ?? { isAdmin: canManage, userId: null, editorsLocked: !canManage }
  const actorOf = (task: TaskListItemResponse) => taskContextOf?.(task).moveActor ?? actor
  // Each card's board's review switches, for the turn words on its status chip (read once per board shown).
  const turnSettings = useBoardTurnSettings(tasks.map((task) => task.workspaceId))
  const rowCardProps = (task: TaskListItemResponse) => {
    const context = taskContextOf?.(task)
    return {
      canManage: context?.canManage ?? canManage,
      membersById: context ? new Map(context.members.map(member => [member.userId, member])) : membersById,
      viewerId: currentUserId ?? actorOf(task).userId ?? null,
      turnSettings: turnSettings.get(task.workspaceId),
    }
  }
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
  // The card being dragged — columns that won't take it dim while it's in the air.
  const [dragging, setDragging] = useState<{ task: TaskListItemResponse; from: string } | null>(null)

  function handleDragStart(event: DragStartEvent) {
    const from = columnOf(columns, String(event.active.id))
    dragStartColumn.current = from
    const task = tasks.find((t) => t.id === String(event.active.id))
    setDragging(task && from ? { task, from } : null)
  }

  function handleDragEnd(event: DragEndEvent) {
    const taskId = String(event.active.id)
    const from = dragStartColumn.current
    dragStartColumn.current = null
    setDragging(null)
    const to = columnOf(columns, taskId) as TaskColumn | null
    const task = tasks.find((t) => t.id === taskId)
    if (!from || !to || from === to || !task) {
      // A reorder inside a column: the page's sort decides order, so put the card back.
      setColumns(sourceColumns)
      return
    }
    const drop = checkColumnDrop(task, to, actorOf(task))
    if (!drop.ok) {
      setColumns(sourceColumns)
      toast.add({ type: "error", title: "Can't move this task here", description: drop.reason })
      return
    }
    // The card stays in its new column until the page reloads tasks — success, failure or a cancelled send, that
    // resyncs the board. A drop on Client Approval is a real send: the page asks first.
    void onSetStatus(task, drop.status, "DRAG")
  }

  function handleDragCancel() {
    dragStartColumn.current = null
    setDragging(null)
  }

  const cardProps: CardContext = { media, unreadComments, membersById, projectNameOf, density, fields }

  return (
    <Kanban
      value={columns}
      onValueChange={setColumns}
      getItemValue={(task) => task.id}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      disabled={!tasks.some(task => canDragOnBoard(actorOf(task)))}
    >
      <KanbanBoard className="flex items-start gap-3 overflow-x-auto pb-3">
        {LIST_GROUPS.map((column) => (
          <KanbanColumn
            key={column}
            value={column}
            // Columns stay in pipeline order; only cards move.
            locked
            data-refuses-drop={
              dragging && column !== dragging.from && !checkColumnDrop(dragging.task, column, actorOf(dragging.task)).ok ? "" : undefined
            }
            className="flex max-h-[calc(100dvh-16rem)] min-h-40 w-[264px] shrink-0 flex-col rounded-xl bg-muted/60 p-2.5 transition-opacity data-[refuses-drop]:opacity-50"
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
              {(columns[column] ?? []).map((task) => {
                const guided = guidedActions(task, actorOf(task).userId)
                return (
                  <KanbanItem key={task.id} value={task.id} disabled={!canDragTask(task, actorOf(task))}>
                    <KanbanItemHandle>
                      <OnScreen estimate={CARD_HEIGHT_ESTIMATES[density]}>
                        <BoardCard
                          task={task}
                          {...cardProps}
                          {...rowCardProps(task)}
                          onOpen={onOpen}
                          onCancel={onCancel}
                          onDuplicate={onDuplicate}
                          onStart={guided.start ? onStart : undefined}
                          onSubmit={guided.submit ? onSubmit : undefined}
                        />
                      </OnScreen>
                    </KanbanItemHandle>
                  </KanbanItem>
                )
              })}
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
          // The overlay has no menu (BoardCard returns the bare card), so the real `canManage` only keeps its turn words
          // the same as the card it lifts.
          return task ? <BoardCard task={task} {...cardProps} {...rowCardProps(task)} overlay /> : null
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
  viewerId,
  turnSettings,
  overlay = false,
  onOpen,
  onCancel,
  onDuplicate,
  onStart,
  onSubmit,
}: CardContext & {
  task: TaskListItemResponse
  canManage: boolean
  /** The signed-in viewer: "with you" on the chip, "You" on the assignee. */
  viewerId: string | null
  /** The card's board's review switches; undefined while unknown. */
  turnSettings?: TurnSettings
  overlay?: boolean
  onOpen?: (taskId: string) => void
  onCancel?: (task: TaskListItemResponse) => void
  onDuplicate?: (task: TaskListItemResponse) => void
  onStart?: (task: TaskListItemResponse) => void
  onSubmit?: (task: TaskListItemResponse) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const summary = media[task.id]
  const comfortable = density === "comfortable"
  const show = (field: CardField) => fields.includes(field)
  // D13: a removed assignee keeps their name (the server's) with the marker; the roster is not asked for them.
  const removedAssignee = removedPerson(task, "assignee")
  const assignee = task.assigneeId && !removedAssignee ? membersById.get(task.assigneeId) : undefined
  const assigneeName = assignee ? memberDisplayName(assignee) : null
  const openFeedback = summary?.openFeedbackCount ?? 0
  const outputs = summary?.outputs ?? []
  const canExpand = show("version") && outputs.length > 1 && !overlay
  const projectName = task.clientId != null ? projectNameOf(task.clientId) : null
  // D9: the exact status plus who acts next — the same words as the list row, on the column's own hue.
  const turn = rowTurnLabel(task, { viewerId, membersById, settings: turnSettings, viewerManagesBoard: canManage })

  // "Due Sep 22 · V2" — the date says what it is; the version is the latest delivered cut, not the task's lock
  // counter. With several outputs the expand toggle below says how many; a single output needs no toggle.
  const meta = [
    show("type") && !comfortable ? task.type : null,
    show("due") && hasDeadline(task) ? dueText(task) : null,
    show("version") && summary?.latestVersion ? `V${summary.latestVersion}` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  // The card's menu: right-click on the card, or its "⋯" button. The lifted copy while dragging has neither.
  const menuActions: TaskMenuAction[] = overlay
    ? []
    : [
        ...(onStart ? [{ id: "start", label: "Start", icon: <Play aria-hidden="true" />, onSelect: () => onStart(task) }] : []),
        ...(onSubmit
          ? [{
              id: "submit",
              label: "Submit for review",
              icon: <Send aria-hidden="true" />,
              // Nothing uploaded yet: the task view has the form to submit a link instead. A Document task submits from
              // its own review screen, which saves the draft as a version first.
              onSelect: () => (summary?.latestVersion && task.kind !== "DOCUMENT" ? onSubmit(task) : onOpen?.(task.id)),
            }]
          : []),
        // `canManage` is the card's folder's "may create tasks here" — the same check as New Task.
        ...(canManage && onDuplicate
          ? [{ id: "duplicate", label: "Duplicate…", icon: <Copy aria-hidden="true" />, onSelect: () => onDuplicate(task) }]
          : []),
        ...(canManage && onCancel
          ? [{ id: "cancel", label: "Cancel task", icon: <Trash2 />, onSelect: () => onCancel(task), destructive: true }]
          : []),
      ]

  const badges = (
    <div className="flex shrink-0 items-center gap-1">
      <CommentUnreadBadge count={unreadComments[task.id]} />
      {show("feedback") && <FeedbackBadge count={openFeedback} />}
      <TaskMoreMenu
        title={task.title}
        actions={menuActions}
        className="-my-1 md:opacity-0 md:group-focus-within/card:opacity-100 md:group-hover/card:opacity-100 md:focus-visible:opacity-100 md:data-[popup-open]:opacity-100"
      />
    </div>
  )

  // The assignee by name (not a bare avatar with a tooltip); the viewer reads "You". A removed one (D13) keeps the
  // name, with the marker on its own line under the chip (a card is too narrow for both on one line).
  const person =
    show("assignee") &&
    (removedAssignee ? (
      <PersonChip
        name={removedAssignee.name}
        removedFrom={removedAssignee.from}
        markerPlacement="below"
        isYou={!!viewerId && task.assigneeId === viewerId}
        className="max-w-[60%] shrink items-end text-right"
      />
    ) : (
      assigneeName && (
        <PersonChip
          name={assigneeName}
          avatarUrl={assignee?.avatarUrl}
          isYou={!!viewerId && task.assigneeId === viewerId}
          className="max-w-[60%] shrink"
        />
      )
    ))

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
        "group/card flex flex-col rounded-lg border border-border bg-card text-left shadow-xs transition-colors",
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
              <span className="absolute top-1.5 left-1.5 rounded bg-background/90 px-1.5 py-px text-xs font-medium">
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

      <div className={cn("flex min-w-0", comfortable && "px-0.5")}>
        {/* A card is too narrow for the longest status with its turn on one line: the chip wraps rather than cut it. */}
        <StatusChip status={task.status} turn={turn} className={WRAPPING_STATUS_CHIP} />
      </div>

      {(meta || person || task.overdue || (!comfortable && projectName)) && (
        <div className={cn("flex min-w-0 items-center gap-2", comfortable && "px-0.5")}>
          {/* The server's flag (status Overdue, or past due while C3 is on) — never worked out from the date here.
              Default size: "Overdue" is a status, so it keeps the 12 px floor. */}
          <TaskOverdueBadge overdue={task.overdue} status={task.status} />
          {meta && <span className="min-w-0 truncate text-xs text-muted-foreground tabular-nums">{meta}</span>}
          {!comfortable && projectName && (
            <span className="max-w-24 shrink-0 truncate rounded-full bg-secondary px-1.5 py-px text-xs text-secondary-foreground">
              {projectName}
            </span>
          )}
          <span className="ml-auto" />
          {person}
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

  return <TaskContextMenu actions={menuActions}>{card}</TaskContextMenu>
}
