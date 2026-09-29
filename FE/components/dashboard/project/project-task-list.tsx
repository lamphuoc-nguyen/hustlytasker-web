"use client"

import { useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { format, isValid, parse } from "date-fns"
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import { DROP_ANIMATION, KANBAN_ACTIVATION, useMounted } from "@/components/reui/kanban"
import {
  useColumnLayout,
  type ColumnLayout,
  type ColumnSpec,
} from "@/lib/hooks/use-column-layout"
import DataTableHeader from "@/components/dashboard/data-table-header"
import {
  TASK_COLUMN_TYPES,
  TASK_COLUMN_TYPE_LABELS,
} from "@/components/dashboard/project/task-column-dialog"
import {
  CalendarIcon,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  Upload,
  FolderOpen,
  Link2,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import type {
  TaskColumnType,
  TaskColumnView,
  TaskListItemResponse,
  TaskMediaOutput,
  TaskMediaSummaryResponse,
  TaskStatusValue,
} from "@/lib/api"
import {
  EDITABLE_STATUS_ITEMS,
  REVIEW_PIPELINE_STATUSES,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  isKnownTaskStatus,
} from "@/lib/constants/task"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { COLUMN_TITLES, LIST_GROUPS, taskColumnOf, type TaskColumn } from "@/lib/task-status"
import { planColumns, type DropPlan } from "@/lib/task-drop"
import { TaskDropHint, dropColumnClass, useTaskDropActions } from "@/components/dashboard/task-drop"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Checkbox } from "@/components/ui/checkbox"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import CommentUnreadBadge from "@/components/dashboard/comment-unread-badge"
import FeedbackBadge from "@/components/dashboard/feedback-badge"
import TaskPoster from "@/components/dashboard/project/task-poster"
import TaskColumnCell from "@/components/dashboard/project/task-column-cell"
import FootageCell, { type CellSaveFailure } from "@/components/dashboard/project/footage-cell"

/** Optional columns — Task is always shown. Order here is display order. */
export type ListColumn = "type" | "assignee" | "due" | "status" | "revisions" | "raw"

export const LIST_COLUMN_LABELS: Record<ListColumn, string> = {
  type: "Type",
  assignee: "Assignee",
  due: "Due date",
  status: "Status",
  revisions: "Revisions",
  raw: "Raw footage",
}

export const ALL_LIST_COLUMNS: ListColumn[] = ["type", "assignee", "due", "status", "revisions", "raw"]

const COLUMN_WIDTHS: Record<ListColumn, number> = {
  type: 96,
  assignee: 168,
  due: 88,
  status: 168,
  revisions: 112,
  raw: 160,
}

/** A custom column's starting width — the same for all of them, until someone drags one. */
const CUSTOM_COLUMN_WIDTH = 140

/** Per project, so a layout arranged for one project's columns doesn't follow you to another. */
const columnsStorageKey = (clientId: number) => `velox-project-task-columns:${clientId}`

/** The dot on each group heading — one hue per bucket, matching the board's badge colours. */
const GROUP_ACCENTS: Record<TaskColumn, string> = {
  waiting: "bg-muted-foreground/40",
  assigned: "bg-sky-500",
  inProgress: "bg-violet-500",
  review: "bg-blue-600",
  clientReview: "bg-indigo-500",
  overdue: "bg-destructive",
  completed: "bg-emerald-500",
}

/**
 * The stage box's outline, in the stage's own hue (the same as its heading dot): the full colour down the left
 * rule, a softer tint for the rest, so each stage reads as its colour at a glance.
 */
const GROUP_OUTLINES: Record<TaskColumn, string> = {
  waiting: "border-muted-foreground/30 border-l-muted-foreground/60",
  assigned: "border-sky-500/30 border-l-sky-500",
  inProgress: "border-violet-500/30 border-l-violet-500",
  review: "border-blue-600/30 border-l-blue-600",
  clientReview: "border-indigo-500/30 border-l-indigo-500",
  overdue: "border-destructive/30 border-l-destructive",
  completed: "border-emerald-500/30 border-l-emerald-500",
}

/** VX-E12 — whose move a review stage is waiting for. */
const WAITING_ON: Partial<Record<TaskColumn, string>> = {
  review: "Waiting on the team",
  clientReview: "Waiting on the client — not done yet",
}

/**
 * What an empty stage says. Every stage is on the list whether or not it has anything in it, so each
 * one needs a line explaining its emptiness rather than looking like a rendering fault.
 */
const EMPTY_GROUP_NOTES: Partial<Record<TaskColumn, string>> = {
  waiting: "Everything here has an owner.",
  review: "Nothing waiting for the team's review.",
  clientReview: "Nothing with the client right now.",
  overdue: "Nothing has run past its deadline.",
  completed: "Nothing delivered yet.",
}

const dueFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

export interface ProjectTaskListProps {
  tasks: TaskListItemResponse[]
  /**
   * The project has tasks, even if the search or filters hid them all. An empty `tasks` then means "nothing
   * matches"; without it the project is simply new, and every stage still shows.
   */
  projectHasTasks: boolean
  members: WorkspaceMemberRow[]
  currentUserId?: string | null
  unreadComments: Record<string, number>
  /** Review-side facts per task (outputs, latest version, poster); a task with no outputs has no entry. */
  media: Record<string, TaskMediaSummaryResponse>
  columns: ListColumn[]
  /** Workspace ADMIN+: selection, inline status/assignee, rename and cancel. Everyone else reads. */
  canManage: boolean
  selected: Set<string>
  onSelectedChange: (next: Set<string>) => void
  onOpen: (taskId: string) => void
  /** Resolves to an error message, or null once saved. */
  onRename: (task: TaskListItemResponse, title: string) => Promise<string | null>
  /** Moves the deadline to `date` ("yyyy-MM-dd"). Resolves to an error message, or null once saved. */
  onSetDeadline: (task: TaskListItemResponse, date: string) => Promise<string | null>
  onSetStatus: (task: TaskListItemResponse, status: TaskStatusValue) => void
  onSetAssignee: (task: TaskListItemResponse, assigneeId: string | null) => void
  onCancel: (task: TaskListItemResponse) => void
  /** Resolves to what went wrong, or null once saved. */
  onSetRawFootage: (task: TaskListItemResponse, url: string) => Promise<CellSaveFailure | null>
  /**
   * VX-TASK-LIST-001 — "Choose raw files": opens the project's storage folders for this task. `columnId` names a
   * custom Link column; without it the built-in Raw footage column is the target.
   */
  onPickRawFiles: (task: TaskListItemResponse, columnId?: string, link?: { folderId: string; assetId: string | null; label: string }) => void
  /** The active workspace — the footage cell's "Download all" needs it. */
  workspaceId: string | null
  /** The project these tasks belong to — its column layout is remembered per project. */
  clientId: number
  /** VX-TASK-COLUMN-MENU-001 — opens the "new column" dialog for one of the six types. */
  onAddColumn?: (type: TaskColumnType) => void
  /** VX-TASK-COLUMN-MENU-001 — the project's custom columns, in their saved order. */
  customColumns: TaskColumnView[]
  /** `taskId -> columnId -> value`; a missing entry is an empty cell. */
  customValues: Map<string, Map<string, string>>
  /** Resolves to what went wrong, or null once saved. An empty value clears the cell. */
  onSetColumnValue: (
    task: TaskListItemResponse,
    column: TaskColumnView,
    value: string
  ) => Promise<CellSaveFailure | null>
  /** VX-RESOURCE-CONFLICT-001 — re-reads the list after a save lost a race. */
  onReloadTasks: () => void
  /** Reload the page's tasks after a drop onto another stage — confirms the move, or puts the row back. */
  onMoved: () => unknown
  onRenameColumn: (column: TaskColumnView) => void
  onDeleteColumn: (column: TaskColumnView) => void
}

/**
 * The project page's list view: tasks grouped by pipeline stage (same buckets as the board), one row per
 * task. Two separate hit targets on purpose — the row opens the task, the title renames it — so nobody
 * renames a task by trying to open it. Inline controls (checkbox, assignee, status) stop the row's click.
 */
export default function ProjectTaskList(props: ProjectTaskListProps) {
  const { tasks, members, columns, canManage, selected, onSelectedChange } = props
  const [collapsed, setCollapsed] = useState<Set<TaskColumn>>(new Set())
  // One lookup table for every row, instead of each row scanning the roster.
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])
  // VX-TASK-COLUMN-RESIZE-001 — the same resizable, reorderable header the global task list uses.
  // Built from props because which built-in columns show is the page's choice and the custom ones
  // are the project's own.
  const specs = useMemo<ColumnSpec[]>(
    () => [
      ...(canManage ? [{ id: "select", label: "", width: 36, fixed: true } satisfies ColumnSpec] : []),
      { id: "task", label: "Task", width: 320, minWidth: 180 },
      ...columns.map((c) => ({ id: c, label: LIST_COLUMN_LABELS[c], width: COLUMN_WIDTHS[c], minWidth: 72 })),
      ...props.customColumns.map((column) => ({
        id: `custom:${column.id}`,
        label: column.name,
        width: CUSTOM_COLUMN_WIDTH,
        minWidth: 90,
      })),
      // The slack lives at the end, so dragging a seam moves that seam (see ColumnSpec.spacer).
      { id: "filler", label: "", width: 48, spacer: true },
    ],
    [canManage, columns, props.customColumns]
  )
  const layout = useColumnLayout(columnsStorageKey(props.clientId), specs)
  const customById = useMemo(
    () => new Map(props.customColumns.map((c) => [`custom:${c.id}`, c])),
    [props.customColumns]
  )

  // Dragging a row onto another stage runs what that stage means for it — the same rules and actions as the
  // board (lib/task-drop.ts), so the two views never disagree about a move. Admins only, like the board.
  const { perform, dialogs } = useTaskDropActions(props.onMoved)
  const [dragging, setDragging] = useState<{
    task: TaskListItemResponse
    plans: Record<TaskColumn, DropPlan | null>
  } | null>(null)
  // Where a dropped row waits while its move is saved. Tied to the task list it was dropped on: the reload
  // that follows every drop brings a new list, which drops this and shows where the server put the task.
  const [landed, setLanded] = useState<{
    taskId: string
    column: TaskColumn
    tasks: TaskListItemResponse[]
  } | null>(null)
  const placed = landed?.tasks === tasks ? landed : null
  const mounted = useMounted()
  // Same activation as the board: a few pixels of travel before a drag starts, so clicking a row still opens it.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: KANBAN_ACTIVATION.moveDistancePx } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: KANBAN_ACTIVATION.touchDelayMs, tolerance: KANBAN_ACTIVATION.touchTolerancePx },
    })
  )

  function handleDragStart(event: DragStartEvent) {
    const task = tasks.find((t) => t.id === String(event.active.id))
    if (!task) return
    // Only admins drag here (`canManage`), so the plan is an admin's.
    setDragging({ task, plans: planColumns(task, LIST_GROUPS, { userId: null, isAdmin: true }) })
  }

  function handleDragEnd(event: DragEndEvent) {
    const current = dragging
    setDragging(null)
    const to = event.over ? (String(event.over.id) as TaskColumn) : null
    const plan = current && to ? current.plans[to] : null
    if (!current || !to || !plan || plan.kind === "blocked") return
    setLanded({ taskId: current.task.id, column: to, tasks })
    void perform(current.task, plan)
  }

  // VX-E11, widened: every stage of the pipeline gets its own list and stays on it whether or not it
  // holds anything. A stage that only appeared once it had work in it made the list a different shape
  // every time something moved, and left no way to see that a stage was empty rather than missing.
  // Cancelled work is archived server-side and never reaches this list, so these buckets are the lot.
  const groups = LIST_GROUPS.map((column) => ({
    column,
    // Stages keep their shape while a row is in the air — the row only changes stage once it's dropped.
    tasks: tasks.filter((t) => (placed?.taskId === t.id ? placed.column : taskColumnOf(t.status)) === column),
  }))

  const noMatches = tasks.length === 0 && props.projectHasTasks
  const allIds = tasks.map((t) => t.id)
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id))

  function setGroupSelected(ids: string[], on: boolean) {
    const next = new Set(selected)
    for (const id of ids) {
      if (on) next.add(id)
      else next.delete(id)
    }
    onSelectedChange(next)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDragging(null)}
    >
    {/* On a phone the columns don't fit: the list scrolls sideways inside itself instead of widening the page.
        `relative` makes this the containing block for absolutely positioned bits in the rows (an sr-only button):
        without it they escaped the scroll box and stretched a 375px page to ~800px. */}
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex min-w-[640px] flex-col gap-4">
        <DataTableHeader
          layout={layout}
          className={cn("overflow-hidden rounded-lg border-b-0 bg-muted normal-case", STAGE_INSET)}
          fixedCell={(column) =>
            column.id === "select" ? (
              <Checkbox
                aria-label="Select all tasks"
                checked={allSelected}
                onCheckedChange={(checked) => onSelectedChange(checked ? new Set(allIds) : new Set())}
              />
            ) : null
          }
          addColumnMenu={
            canManage && props.onAddColumn
              ? TASK_COLUMN_TYPES.map((type) => (
                  <ContextMenuItem key={type} onClick={() => props.onAddColumn?.(type)}>
                    {TASK_COLUMN_TYPE_LABELS[type]}
                  </ContextMenuItem>
                ))
              : undefined
          }
          columnMenuExtra={(column) => {
            const custom = customById.get(column.id)
            if (!custom || !canManage) return null
            return (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem onClick={() => props.onRenameColumn(custom)}>
                  <Pencil aria-hidden="true" />
                  {custom.type === "SELECT" ? "Rename or edit choices" : "Rename column"}
                </ContextMenuItem>
                <ContextMenuItem variant="destructive" onClick={() => props.onDeleteColumn(custom)}>
                  <Trash2 aria-hidden="true" />
                  Delete column
                </ContextMenuItem>
              </>
            )
          }}
        />

        {/* A search or filter that hides everything says so, rather than showing seven empty stages. A brand-new
            project with no tasks yet still lays out its stages, so it looks like the pipeline it is. */}
        {noMatches && <p className="py-10 text-center text-sm text-muted-foreground">No tasks match.</p>}

        {!noMatches &&
          groups.map(({ column, tasks: groupTasks }) => {
            const isCollapsed = collapsed.has(column)
            const groupIds = groupTasks.map((t) => t.id)
            const groupAllSelected = groupIds.length > 0 && groupIds.every((id) => selected.has(id))
            const title = COLUMN_TITLES[column]
            const toggle = () => {
              const next = new Set(collapsed)
              if (next.has(column)) next.delete(column)
              else next.add(column)
              setCollapsed(next)
            }
            return (
              <StageSection key={column} column={column} canDrop={canManage} plan={dragging?.plans[column]}>
                {/* The stage's own bar across the table: collapse, select the stage, then the dot,
                    its name and how many are in it. */}
                {/* Inside the stage's box, so the heading needs no strip of its own. */}
                <div className="flex items-center gap-2 px-1 py-1">
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={!isCollapsed}
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${title}`}
                    className="flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                  >
                    {isCollapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                  </button>
                  {canManage && (
                    <Checkbox
                      aria-label={`Select every task in ${title}`}
                      disabled={groupIds.length === 0}
                      checked={groupAllSelected}
                      onCheckedChange={(checked) => setGroupSelected(groupIds, checked === true)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={toggle}
                    aria-hidden="true"
                    tabIndex={-1}
                    className="flex min-w-0 items-center gap-2 text-sm font-semibold"
                  >
                    <span className={cn("size-2 shrink-0 rounded-full", GROUP_ACCENTS[column])} />
                    <span className="truncate">{title}</span>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                      {groupTasks.length}
                    </span>
                  </button>
                  {/* VX-E12: a stage says whose move it is — sent to the client is waiting, not done. */}
                  {WAITING_ON[column] && (
                    <span className="truncate text-xs text-muted-foreground">{WAITING_ON[column]}</span>
                  )}
                  {/* While a row is in the air, what dropping it here does — or why it can't land here. On the
                      heading's own line, so the stage never grows while you drag. */}
                  <TaskDropHint plan={dragging?.plans[column]} inline />
                </div>

                {!isCollapsed && groupTasks.length === 0 && (
                  <p className="px-2 pb-1 text-xs text-muted-foreground">
                    {EMPTY_GROUP_NOTES[column] ?? "Nothing at this stage."}
                  </p>
                )}
                {!isCollapsed &&
                  groupTasks.map((task) => (
                    <TaskRow key={task.id} {...props} membersById={membersById} task={task} layout={layout} />
                  ))}
              </StageSection>
            )
          })}
      </div>
    </div>
    {/* The copy under the cursor — the whole row, at the row's own size, so it stays where it was grabbed. Portaled
        to the body like the board's, so no ancestor's transform or overflow can shift or clip it. On a drop it
        settles into the row's new place (or back to its old one) with the board's animation. */}
    {mounted &&
      createPortal(
        <DragOverlay dropAnimation={DROP_ANIMATION}>
          {dragging && (
            <div className="cursor-grabbing drop-shadow-xl">
              <TaskRow {...props} membersById={membersById} task={dragging.task} layout={layout} overlay />
            </div>
          )}
        </DragOverlay>,
        document.body
      )}
    {dialogs}
    </DndContext>
  )
}

/** One stage of the list — and, for admins, somewhere to drop a row. */
function StageSection({
  column,
  canDrop,
  plan,
  children,
}: {
  column: TaskColumn
  canDrop: boolean
  plan: DropPlan | null | undefined
  children: React.ReactNode
}) {
  // The whole section takes the drop — heading included — so a collapsed or empty stage is still a target.
  const { setNodeRef, isOver } = useDroppable({ id: column, disabled: !canDrop })
  return (
    <section
      ref={setNodeRef}
      className={cn(
        // Each stage is its own outlined box, a heavier rule down its left edge, rows inset inside it. The inset
        // is 11px each side — 3px rule + 8px on the left, 1px border + 10px on the right — and the column header
        // above the stages takes the same margin (STAGE_INSET), so every cell stays under its own heading.
        "flex flex-col gap-2 rounded-xl border border-l-[3px] bg-muted/20 py-2 ps-2 pe-2.5",
        GROUP_OUTLINES[column],
        dropColumnClass(plan),
        // The row doesn't move in until it's dropped, so the stage under it is what says where it will land.
        isOver && plan && plan.kind !== "blocked" && "bg-primary/5 ring-2 ring-primary/60"
      )}
    >
      {children}
    </section>
  )
}

/** How far a stage box insets its rows (see StageSection) — the column header takes it too, to stay aligned. */
const STAGE_INSET = "mx-[11px]"

/** Fields you type or select text in — pressing there must never pick the row up. */
const TEXT_ENTRY = "input, textarea, select, [contenteditable='true']"

/** Wraps an inline control so clicking or typing in it doesn't also open the task. */
function Cell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-w-0" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  )
}

function TaskRow({
  task,
  layout,
  members,
  currentUserId,
  unreadComments,
  media,
  canManage,
  selected,
  onSelectedChange,
  onOpen,
  onRename,
  onSetDeadline,
  onSetStatus,
  onSetAssignee,
  onCancel,
  onSetRawFootage,
  onPickRawFiles,
  workspaceId,
  customColumns,
  customValues,
  onSetColumnValue,
  onReloadTasks,
  membersById,
  overlay = false,
}: ProjectTaskListProps & {
  task: TaskListItemResponse
  layout: ColumnLayout
  membersById: Map<string, WorkspaceMemberRow>
  /** The copy that follows the cursor during a drag — looks like the row, does nothing. */
  overlay?: boolean
}) {
  const [editing, setEditing] = useState(false)
  // VX-TASK-FOOTAGE-URL-001: the cell owns the address form; the row only says when to open it.
  const [rawEditing, setRawEditing] = useState(false)
  const [draft, setDraft] = useState(task.title)
  const [saving, setSaving] = useState(false)
  // Esc removes the focused input, and Chrome fires blur on removal — that blur must not save the draft just discarded.
  const discarding = useRef(false)
  const [error, setError] = useState<string | null>(null)
  // Admins pick the row up to move it between stages — not while its name or footage is being edited.
  // The overlay copy registers under its own id, so it never stands in for the real row.
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: overlay ? `overlay:${task.id}` : task.id,
    disabled: overlay || !canManage || editing || rawEditing,
  })
  // Pressing in a text field selects text; it must not start a drag.
  const dragListeners = listeners && {
    onMouseDown: (e: React.MouseEvent) => {
      if (!(e.target as HTMLElement).closest(TEXT_ENTRY)) listeners.onMouseDown?.(e)
    },
    onTouchStart: (e: React.TouchEvent) => {
      if (!(e.target as HTMLElement).closest(TEXT_ENTRY)) listeners.onTouchStart?.(e)
    },
  }

  const status = isKnownTaskStatus(task.status) ? task.status : null
  const inReviewPipeline = status !== null && REVIEW_PIPELINE_STATUSES.includes(status)
  // Review-pipeline stages move only through the review page's guarded actions (see EDITABLE_STATUS_ITEMS).
  const statusEditable = canManage && status !== null && !inReviewPipeline
  const assignee = task.assigneeId ? membersById.get(task.assigneeId) : undefined
  const assigneeName = assignee ? memberDisplayName(assignee) : null
  const isSelected = selected.has(task.id)
  const summary = media[task.id]
  // VX-E10: a parent's outputs, each with its own saved decision. Open by default once the parent is with the client —
  // that's when "which one still needs approval" is the question.
  const [outputsOverride, setOutputsOverride] = useState<boolean | null>(null)
  // A parent (created as one, or several outputs — variants, not versions) says so first: "Main deliverable · 3
  // outputs · V3". A document says what it is: "Document · Script". Otherwise "Short form · V2". The version is the
  // latest delivered cut, not the task's lock counter.
  const outputCount = summary?.outputCount ?? 0
  const isParent = task.kind === "PARENT" || outputCount > 1
  const subtitle = [
    isParent ? "Main deliverable" : task.kind === "DOCUMENT" ? "Document" : task.type,
    isParent ? (outputCount === 0 ? "No outputs yet" : `${outputCount} output${outputCount === 1 ? "" : "s"}`) : null,
    task.kind === "DOCUMENT" && task.type !== "Document" ? task.type : null,
    summary?.latestVersion ? `V${summary.latestVersion}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
  const clientPhase = taskColumnOf(task.status) === "clientReview"
  const outputs = summary?.outputs ?? []
  const canExpand = isParent && outputs.length > 0
  const outputsOpen = canExpand && (outputsOverride ?? clientPhase)

  function toggleSelected() {
    const next = new Set(selected)
    if (next.has(task.id)) next.delete(task.id)
    else next.add(task.id)
    onSelectedChange(next)
  }

  function startRename() {
    discarding.current = false
    setDraft(task.title)
    setError(null)
    setEditing(true)
  }

  function cancelRename() {
    setEditing(false)
    setDraft(task.title)
    setError(null)
  }

  // Enter and blur both confirm; `saving` keeps the blur that follows Enter (or a second Enter) from sending again.
  async function commit() {
    if (saving) return
    const title = draft.trim()
    if (title === task.title) {
      cancelRename()
      return
    }
    if (!title) {
      setError("A task needs a name — Esc keeps the old one")
      return
    }
    setSaving(true)
    const failure = await onRename(task, title)
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    setError(null)
    setEditing(false)
  }

  function cellIsControl(id: string, custom: TaskColumnView | undefined) {
    if (overlay) return false
    if (custom) return canManage || custom.type === "LINK"
    switch (id) {
      case "select":
      case "raw":
      // Everyone can open a task's versions from here; the assignee can start a new one.
      case "revisions":
        return true
      case "assignee":
      case "due":
        return canManage
      case "status":
        return statusEditable
      default:
        return false
    }
  }

  function renderColumn(column: ListColumn) {
    if (column === "type") {
      return <span className="truncate text-xs text-muted-foreground">{task.type || "—"}</span>
    }
    if (column === "revisions") {
      return (
        <RevisionsCell
          taskId={task.id}
          summary={summary}
          isAssignee={!!currentUserId && task.assigneeId === currentUserId}
        />
      )
    }
    if (column === "raw") {
      return (
        <Cell>
          <FootageCell
            label="Raw footage"
            value={task.rawFootageUrl || null}
            canManage={canManage}
            onSave={(url) => onSetRawFootage(task, url)}
            onPickRawFiles={(link) => onPickRawFiles(task, undefined, link)}
            workspaceId={workspaceId}
            onReload={onReloadTasks}
            editing={rawEditing}
            onEditingChange={setRawEditing}
          />
        </Cell>
      )
    }
    if (column === "due") {
      return <DueDateCell deadline={task.deadline} canManage={canManage} onSave={(date) => onSetDeadline(task, date)} />
    }
    if (column === "assignee") {
      if (canManage) {
        return (
          <Cell>
            <AssigneePicker
              members={members}
              value={task.assigneeId}
              onValueChange={(userId) => onSetAssignee(task, userId)}
              currentUserId={currentUserId}
              triggerClassName="h-7 w-full rounded-full px-2 text-xs"
            />
          </Cell>
        )
      }
      return (
        <span className="flex min-w-0 items-center gap-2" title={assigneeName ?? "Unassigned"}>
          {assignee ? (
            <Avatar className="size-7">
              <AvatarImage src={assignee.avatarUrl ?? undefined} alt={assigneeName ?? ""} />
              <AvatarFallback className="bg-secondary text-[10px] font-semibold text-secondary-foreground">
                {getInitials(assigneeName ?? "")}
              </AvatarFallback>
            </Avatar>
          ) : (
            <span className="text-xs text-muted-foreground">Unassigned</span>
          )}
        </span>
      )
    }
    if (statusEditable && status) {
      return (
        <Cell>
          <Select
            items={EDITABLE_STATUS_ITEMS}
            value={status}
            onValueChange={(value) => value && onSetStatus(task, value as TaskStatusValue)}
          >
            <SelectTrigger className={cn("h-7 w-full truncate border-0 text-xs", TASK_STATUS_STYLES[status])}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EDITABLE_STATUS_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Cell>
      )
    }
    return (
      <span
        title={inReviewPipeline ? "Changes from the Video Review page" : undefined}
        className={cn(
          "truncate rounded-md px-2 py-1 text-xs font-medium",
          status ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
        )}
      >
        {status ? TASK_STATUS_LABELS[status] : task.status}
      </span>
    )
  }

  const taskCell = (
  <div className="flex min-w-0 items-center gap-3">
    {canExpand && (
      <Cell>
        <button
          type="button"
          aria-expanded={outputsOpen}
          aria-label={outputsOpen ? `Hide the outputs of ${task.title}` : `Show the outputs of ${task.title}`}
          onClick={() => setOutputsOverride(!outputsOpen)}
          className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {outputsOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </button>
      </Cell>
    )}
    <TaskPoster type={task.type} kind={task.kind} summary={summary} className="h-10 w-16 rounded-md" />
    <div className="min-w-0 flex-1">
      {editing ? (
        <Cell>
          <span className="relative flex items-center">
            <input
              autoFocus
              value={draft}
              maxLength={500}
              readOnly={saving}
              onChange={(e) => {
                setDraft(e.target.value)
                if (error) setError(null)
              }}
              onBlur={() => {
                if (discarding.current) discarding.current = false
                else void commit()
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void commit()
                if (e.key === "Escape" && !saving) {
                  // Esc discards the draft (Cell stops the key reaching the row).
                  discarding.current = true
                  cancelRename()
                }
              }}
              aria-label="Task name"
              aria-invalid={error ? true : undefined}
              aria-busy={saving || undefined}
              aria-describedby={`rename-hint-${task.id}`}
              className={cn(
                "h-7 w-full rounded border bg-background px-1.5 pr-7 text-sm font-semibold outline-none",
                error ? "border-destructive" : "border-ring",
                saving && "text-muted-foreground"
              )}
            />
            {saving && (
              <Loader2 className="absolute right-1.5 size-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
            )}
          </span>
        </Cell>
      ) : (
        <span className="flex min-w-0 items-center gap-2">
          {canManage ? (
            <button
              type="button"
              title="Rename"
              aria-label={`Rename ${task.title}`}
              onClick={(e) => {
                e.stopPropagation()
                startRename()
              }}
              className="group/name flex min-w-0 items-center gap-1 rounded text-left text-sm font-semibold decoration-dotted underline-offset-4 hover:underline"
            >
              <span className="truncate">{task.title}</span>
              <Pencil
                className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover/name:opacity-100 group-focus-visible/name:opacity-100"
                aria-hidden="true"
              />
            </button>
          ) : (
            <span className="truncate text-sm font-semibold">{task.title}</span>
          )}
          <CommentUnreadBadge count={unreadComments[task.id]} />
          {/* The viewer's own target, apart from the name — so opening never means aiming past a rename. */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpen(task.id)
            }}
            aria-label={`Open ${task.title}`}
            className="ml-auto flex shrink-0 items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100"
          >
            <ExternalLink className="size-3" aria-hidden="true" />
            Open task
          </button>
        </span>
      )}
      <p
        id={editing ? `rename-hint-${task.id}` : undefined}
        role={error ? "alert" : undefined}
        className={cn("truncate text-xs", error ? "text-destructive" : "text-muted-foreground")}
      >
        {error ?? (saving ? "Saving…" : editing ? "Enter to save · Esc to cancel" : subtitle)}
      </p>
    </div>
  </div>
  )

  const row = (
    <div
      ref={setNodeRef}
      {...dragListeners}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(task.id)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault()
          onOpen(task.id)
        }
      }}
      style={{ gridTemplateColumns: layout.gridTemplateColumns }}
      className={cn(
        "group/row grid cursor-pointer items-stretch overflow-hidden rounded-lg border border-border bg-card transition-colors hover:bg-accent/50",
        isSelected && "border-primary/60 bg-primary/5",
        // The overlay carries the row; what's left behind is its ghost.
        isDragging && "opacity-40",
        overlay && "pointer-events-none cursor-grabbing"
      )}
    >
      {layout.visible.map((spec) => {
        // Every track gets exactly one cell, taken in the viewer's own column order — the row can't
        // disagree with the heading above it however the columns are dragged about. The spacer's cell
        // is deliberately empty: it is slack, not a column, and rendering a value in it put a stray
        // status pill at the end of every row.
        const custom = customColumns.find((c) => `custom:${c.id}` === spec.id)
        // A cell that is a control does its own job across its whole area — a click in it, even in the padding
        // around the control, never falls through to the row and opens the task. Read-only cells still open it.
        const isControl = cellIsControl(spec.id, custom)
        return (
          <div
            key={spec.id}
            onClick={isControl ? (e) => e.stopPropagation() : undefined}
            onKeyDown={isControl ? (e) => e.stopPropagation() : undefined}
            className={cn(
              isControl && "cursor-default",
              "flex h-full min-w-0 items-center border-r border-border/60 py-2.5 last:border-r-0",
              // Furniture and the spacer are narrow; they take the header's tighter padding so the
              // checkbox sits centred in its 36px track instead of being squeezed out of it.
              spec.fixed || spec.spacer ? "px-2" : "px-3",
              (spec.fixed || spec.align === "center") && "justify-center",
              spec.align === "right" && "justify-end"
            )}
          >
            {spec.spacer ? null : spec.id === "select" ? (
              <Cell>
                <Checkbox aria-label={`Select ${task.title}`} checked={isSelected} onCheckedChange={toggleSelected} />
              </Cell>
            ) : spec.id === "task" ? (
              taskCell
            ) : custom ? (
              <TaskColumnCell
                column={custom}
                value={customValues.get(task.id)?.get(custom.id) ?? null}
                canManage={canManage}
                onSave={(next) => onSetColumnValue(task, custom, next)}
                onPickRawFiles={(link) => onPickRawFiles(task, custom.id, link)}
                workspaceId={workspaceId}
                onReload={onReloadTasks}
              />
            ) : (
              renderColumn(spec.id as ListColumn)
            )}
          </div>
        )
      })}
    </div>
  )

  if (overlay) return row

  const menu = (
    <ContextMenu>
      <ContextMenuTrigger>{row}</ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={() => onOpen(task.id)}>
          <ExternalLink />
          Open
        </ContextMenuItem>
        {canManage && (
          <>
            <ContextMenuItem onClick={startRename}>
              <Pencil />
              Rename
            </ContextMenuItem>
            <ContextMenuItem onClick={() => onPickRawFiles(task)}>
              <FolderOpen aria-hidden="true" />
              Choose raw files
            </ContextMenuItem>
            <ContextMenuItem onClick={() => setRawEditing(true)}>
              <Link2 />
              {task.rawFootageUrl ? "Change raw footage link" : "Add raw footage link"}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onClick={() => onCancel(task)}>
              <Trash2 />
              Cancel task
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )

  if (!outputsOpen) return menu
  return (
    <div className="flex flex-col gap-1">
      {menu}
      <ul aria-label={`Outputs of ${task.title}`} className="ml-10 flex flex-col gap-1 border-l border-border pl-3">
        {outputs.map((output) => {
          const decision = outputDecision(output, clientPhase)
          const aspect = aspectLabel(output.width, output.height)
          const named = aspectInName(output.name)
          // VX-E12: a name like "9x16" is only a label — say so when the file's measured frame disagrees.
          const nameMismatch = named !== null && aspect !== null && named !== aspect
          return (
            <li key={output.assetId}>
              <button
                type="button"
                onClick={() => onOpen(task.id)}
                className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/50"
              >
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">
                  {output.name}
                  <span className="text-muted-foreground">
                    {" · "}
                    {KIND_LABEL[output.mediaKind ?? ""] ?? "File"}
                    {aspect && ` · ${aspect}`}
                    {output.versionNumber != null && ` · V${output.versionNumber}`}
                  </span>
                </span>
                {nameMismatch && (
                  <span
                    className="shrink-0 rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-700 dark:text-amber-300"
                    title="The output's name is only a label; this is the frame size measured from its file."
                  >
                    Named {named}, file is {aspect}
                  </span>
                )}
                {decision.note && <span className="shrink-0 text-[11px] text-muted-foreground">{decision.note}</span>}
                <span
                  className={cn("shrink-0 rounded-md px-2 py-0.5 text-xs font-medium", decision.tone)}
                  title={decision.title}
                >
                  {decision.label}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * The Due date cell: the date, and — for admins — a calendar to set or move it. Saved as the start of that day, the
 * same shape the create wizard sends. There's no Clear: the server keeps the old deadline when sent none, so an
 * × here would look like it worked and change nothing.
 */
function DueDateCell({
  deadline,
  canManage,
  onSave,
}: {
  deadline: string | null
  canManage: boolean
  /** Resolves to an error message, or null once saved. */
  onSave: (date: string) => Promise<string | null>
}) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const label = deadline ? dueFormatter.format(new Date(deadline)) : null
  const day = deadline ? parse(deadline.slice(0, 10), "yyyy-MM-dd", new Date()) : undefined
  const selected = day && isValid(day) ? day : undefined

  if (!canManage) return <span className="text-sm">{label ?? "—"}</span>

  async function pick(date: Date | undefined) {
    // Clicking the day already picked deselects it in the calendar — that isn't a new deadline.
    if (!date) return
    setOpen(false)
    setSaving(true)
    const failure = await onSave(format(date, "yyyy-MM-dd"))
    setSaving(false)
    setError(failure)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={saving}
            aria-label={label ? `Due ${label} — change the date` : "Set a due date"}
            title={error ?? undefined}
            className={cn(
              "group/due flex w-full min-w-0 items-center gap-1.5 rounded px-1 py-0.5 text-left text-sm hover:bg-muted",
              error && "text-destructive",
              saving && "text-muted-foreground"
            )}
          />
        }
      >
        {saving ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <CalendarIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground",
              label && "opacity-0 group-hover/due:opacity-100 group-focus-visible/due:opacity-100"
            )}
            aria-hidden="true"
          />
        )}
        <span className={cn("truncate", !label && "text-xs text-muted-foreground")}>{label ?? "Add"}</span>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" selected={selected} defaultMonth={selected} onSelect={(date) => void pick(date)} />
        {error && <p className="border-t border-border px-3 py-2 text-xs text-destructive">{error}</p>}
      </PopoverContent>
    </Popover>
  )
}

/**
 * The Revisions cell: the latest delivered cut and the review notes still open on it — "V3 · ⚠ 2" — or "Add" before
 * the first. A version is an upload on the task's review page, not a value typed here: the server takes a new cut
 * only from the task's assignee, and the page asks first when the client's link is live. So the cell opens that page
 * — to upload, or to read the notes — rather than copying the upload into a table.
 */
function RevisionsCell({
  taskId,
  summary,
  isAssignee,
}: {
  taskId: string
  summary: TaskMediaSummaryResponse | undefined
  isAssignee: boolean
}) {
  const href = `/tasks/${encodeURIComponent(taskId)}/review`
  const version = summary?.latestVersion
  const openNotes = summary?.openFeedbackCount ?? 0
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={version ? `Version ${version} — revisions` : "Add a version"}
        className="flex min-w-0 items-center gap-1.5 rounded px-1 py-0.5 text-xs tabular-nums hover:bg-muted data-[popup-open]:bg-muted"
      >
        {version ? (
          <>
            V{version}
            <FeedbackBadge count={openNotes} />
          </>
        ) : (
          <span className="text-muted-foreground">Add</span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuItem disabled={!isAssignee} render={<Link href={href} />}>
          <Upload aria-hidden="true" />
          {version ? `Upload V${version + 1}` : "Upload the first version"}
        </DropdownMenuItem>
        {version && (
          <DropdownMenuItem render={<Link href={href} />}>
            <Eye aria-hidden="true" />
            {openNotes > 0 ? `Open review · ${openNotes} open note${openNotes === 1 ? "" : "s"}` : "Open review"}
          </DropdownMenuItem>
        )}
        {!isAssignee && (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Only the task&apos;s assignee can upload a version.</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * VX-E10 — an output's own decision, from what the server saved on it (never from the parent's column): with the
 * client, their verdict on the current version; before that, the team's approval.
 */
function outputDecision(
  output: TaskMediaOutput,
  clientPhase: boolean
): { label: string; tone: string; note?: string; title?: string } {
  if (output.versionNumber == null) return { label: "No upload yet", tone: "bg-muted text-muted-foreground" }
  if (clientPhase) {
    if (output.reviewState === "APPROVED") {
      return { label: "Client approved", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" }
    }
    if (output.reviewState === "CHANGES_REQUESTED") {
      return { label: "Changes requested", tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" }
    }
    // VX-E11: the team's approval was for the internal round — not the client's — but it isn't lost either.
    return {
      label: "Pending client approval",
      tone: "bg-secondary text-secondary-foreground",
      note: output.teamApprovedAt ? "✓ Team approved" : undefined,
      // VX-E12: a decision of this round, not a missing file.
      title: `Pending is this client round's decision. The file and its version history (V${output.versionNumber}) are kept.`,
    }
  }
  return output.statusId === "Hoàn tất" || output.teamApprovedAt
    ? { label: "Approved internally", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" }
    : { label: "Not approved yet", tone: "bg-muted text-muted-foreground" }
}

/** "16:9", "9:16", "1:1", "4:5" when the frame matches one, else the size itself; nothing when unmeasured. */
function aspectLabel(width: number | null | undefined, height: number | null | undefined): string | null {
  if (!width || !height) return null
  const ratio = width / height
  const known: [number, string][] = [
    [16 / 9, "16:9"],
    [9 / 16, "9:16"],
    [1, "1:1"],
    [4 / 5, "4:5"],
    [4 / 3, "4:3"],
  ]
  const match = known.find(([r]) => Math.abs(ratio - r) < 0.02)
  return match ? match[1] : `${width}×${height}`
}

/** VX-E12 — what an output is, from its stored media kind (not its name). */
const KIND_LABEL: Record<string, string> = { VIDEO: "Video", IMAGE: "Image", PDF: "PDF" }

/** "9x16", "16:9", "1×1" in an output's name, as a ratio label — null when the name carries none. */
function aspectInName(name: string): string | null {
  // Whole 1–2 digit numbers only, so a size like "1920x1080" isn't read as a ratio.
  const match = name.match(/(?<!\d)(\d{1,2})\s*[x:×]\s*(\d{1,2})(?!\d)/i)
  return match ? `${Number(match[1])}:${Number(match[2])}` : null
}
