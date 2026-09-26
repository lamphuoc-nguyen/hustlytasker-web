"use client"

import { useMemo, useRef, useState } from "react"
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
  ChevronDown,
  ChevronRight,
  ExternalLink,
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
      { id: "filler", label: "", width: 0, spacer: true },
    ],
    [canManage, columns, props.customColumns]
  )
  const layout = useColumnLayout(columnsStorageKey(props.clientId), specs)
  const customById = useMemo(
    () => new Map(props.customColumns.map((c) => [`custom:${c.id}`, c])),
    [props.customColumns]
  )

  // VX-E11, widened: every stage of the pipeline gets its own list and stays on it whether or not it
  // holds anything. A stage that only appeared once it had work in it made the list a different shape
  // every time something moved, and left no way to see that a stage was empty rather than missing.
  // Cancelled work is archived server-side and never reaches this list, so these buckets are the lot.
  const groups = LIST_GROUPS.map((column) => ({
    column,
    tasks: tasks.filter((t) => taskColumnOf(t.status) === column),
  }))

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
    // On a phone the columns don't fit: the list scrolls sideways inside itself instead of widening the page.
    // `relative` makes this the containing block for absolutely positioned bits in the rows (an sr-only button):
    // without it they escaped the scroll box and stretched a 375px page to ~800px.
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex min-w-[640px] flex-col gap-4">
        <DataTableHeader
          layout={layout}
          className="overflow-hidden rounded-lg border-b-0 bg-muted normal-case"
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

        {tasks.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No tasks match.</p>}

        {tasks.length > 0 &&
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
              <section key={column} className="flex flex-col gap-2">
                {/* The stage's own bar across the table: collapse, select the stage, then the dot,
                    its name and how many are in it. */}
                <div className="flex items-center gap-2 rounded-md bg-muted/60 px-2 py-1.5">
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
                </div>

                {!isCollapsed && groupTasks.length === 0 && (
                  <p className="px-3 text-xs text-muted-foreground">
                    {EMPTY_GROUP_NOTES[column] ?? "Nothing at this stage."}
                  </p>
                )}
                {!isCollapsed &&
                  groupTasks.map((task) => (
                    <TaskRow key={task.id} {...props} membersById={membersById} task={task} layout={layout} />
                  ))}
              </section>
            )
          })}
      </div>
    </div>
  )
}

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
}: ProjectTaskListProps & {
  task: TaskListItemResponse
  layout: ColumnLayout
  membersById: Map<string, WorkspaceMemberRow>
}) {
  const [editing, setEditing] = useState(false)
  // VX-TASK-FOOTAGE-URL-001: the cell owns the address form; the row only says when to open it.
  const [rawEditing, setRawEditing] = useState(false)
  const [draft, setDraft] = useState(task.title)
  const [saving, setSaving] = useState(false)
  // Esc removes the focused input, and Chrome fires blur on removal — that blur must not save the draft just discarded.
  const discarding = useRef(false)
  const [error, setError] = useState<string | null>(null)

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

  function renderColumn(column: ListColumn) {
    if (column === "type") {
      return <span className="truncate text-xs text-muted-foreground">{task.type || "—"}</span>
    }
    if (column === "revisions") {
      // The latest delivered cut and the review notes still open on it — "V3 · ⚠ 2".
      return summary?.latestVersion ? (
        <span className="flex items-center gap-1.5 text-xs tabular-nums">
          V{summary.latestVersion}
          <FeedbackBadge count={summary.openFeedbackCount} />
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">—</span>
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
      return <span className="text-sm">{task.deadline ? dueFormatter.format(new Date(task.deadline)) : "—"}</span>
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
        isSelected && "border-primary/60 bg-primary/5"
      )}
    >
      {layout.visible.map((spec) => {
        // Every track gets exactly one cell, taken in the viewer's own column order — the row can't
        // disagree with the heading above it however the columns are dragged about. The spacer's cell
        // is deliberately empty: it is slack, not a column, and rendering a value in it put a stray
        // status pill at the end of every row.
        const custom = customColumns.find((c) => `custom:${c.id}` === spec.id)
        return (
          <div
            key={spec.id}
            className={cn(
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
