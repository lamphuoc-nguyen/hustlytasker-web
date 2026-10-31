"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import type { DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core"
import Link from "next/link"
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
  Copy,
  ExternalLink,
  FolderOpen,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  MessageSquareWarning,
  Pencil,
  Play,
  Plus,
  SearchX,
  Send,
  Trash2,
  Upload,
} from "lucide-react"

import { getTaskColumns, setTaskColumnValue } from "@/lib/api/tasks"
import { getWorkspaceSettings } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { canManageWorkspace } from "@/lib/access"
import { settleLimited } from "@/lib/settle-limited"
import { cn } from "@/lib/utils"
import type {
  TaskColumnType,
  TaskColumnView,
  TaskListItemResponse,
  TaskMediaOutput,
  TaskMediaSummaryResponse,
  TaskStatusChangeVia,
  TaskStatusValue,
  WorkspaceSettingsResponse,
} from "@/lib/api"
import {
  REVIEW_PIPELINE_STATUSES,
  TASK_STATUS_LABELS,
  isKnownTaskStatus,
} from "@/lib/constants/task"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import type { TaskPlace } from "@/lib/hooks/use-client-tree"
import { COLUMN_ACCENTS, COLUMN_TITLES, LIST_GROUPS, taskColumnOf, type TaskColumn } from "@/lib/task-status"
import { turnLabel, whoseTurn, type TurnSettings } from "@/lib/task-turn"
import { StatusChip, statusChipStyle, statusChipText } from "@/components/ui/status-chip"
import { PersonChip } from "@/components/ui/person-chip"
import { removedPerson } from "@/lib/removed-member"
import { TaskDetailsButton } from "@/components/dashboard/task-details/task-details-button"
import { LIST_LAYOUT_VISIBILITY_VERSION } from "@/components/dashboard/project/task-list-defaults"
import {
  canCreateEmptyIn,
  canCreateFromFilesIn,
  canDragOnBoard,
  canDragTask,
  checkColumnDrop,
  guidedActions,
  statusMenuLockedReason,
  statusMenuTargets,
  type TransitionActor,
} from "@/lib/task-transition-rules"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu"
import { TaskContextMenu, TaskMoreMenu, type TaskMenuAction } from "@/components/dashboard/project/task-row-menu"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import { avatarStyle } from "@/components/dashboard/client-tier"
import CommentUnreadBadge from "@/components/dashboard/comment-unread-badge"
import OnScreen from "@/components/dashboard/project/on-screen"
import TaskPoster from "@/components/dashboard/project/task-poster"
import TaskColumnCell from "@/components/dashboard/project/task-column-cell"
import { type CellSaveFailure } from "@/components/dashboard/project/footage-cell"
import TaskPropertyCell, { type PropertyColumn } from "@/components/dashboard/project/task-property-cell"
import { editTaskSelection, patchTaskSelection } from "@/lib/task-table-edit"
import { assignTask, unassignTask } from "@/lib/api/tasks"
import PricingCell from "@/components/dashboard/project/pricing-cell"
import type { TaskPricing, TaskPricingFields } from "@/lib/task-pricing"
import { DeadlineCell } from "@/components/dashboard/project/deadline-cell"
import { deadlineLabel, type DeadlineSource, type DeadlineWrite } from "@/lib/deadline"
import TaskOverdueBadge from "@/components/dashboard/task-overdue-badge"
import { toast } from "@/components/ui/toast"
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanOverlay,
} from "@/components/reui/kanban"

/** Optional columns — Task is always shown. Order here is display order. */
export type ListColumn =
  | "chat"
  | "sourceFolder"
  | "brand"
  | "project"
  | "subfolder"
  | "type"
  | "due"
  | "assignee"
  | "pricing"
  /** The task's payroll period, shown with the other task properties by default. */
  | "period"
  | "status"
  | "revisions"
  | "raw"
  | "manager" | "tags" | "notes" | "delivery" | "brolls" | "collect" | "submission" | "references" | "script"

export const LIST_COLUMN_LABELS: Record<ListColumn, string> = {
  chat: "Chat",
  sourceFolder: "Folder",
  brand: "Brand",
  project: "Project",
  subfolder: "Sub project",
  type: "Type",
  due: "Deadline",
  assignee: "Assignee",
  pricing: "Pricing",
  period: "Period",
  status: "Status",
  revisions: "Open feedback",
  raw: "Raw footage",
  manager: "Manager", tags: "Tags", notes: "Notes", delivery: "Delivery folder", brolls: "B-rolls", collect: "Collect files", submission: "Submission folder", references: "References", script: "Script",
}

/**
 * A project's own list: every task is in this project, so it has no Project column; where a task sits is only its
 * sub-folder. After Chat, the owner's D10 order (task-list-defaults.ts), then the fields that start in Details.
 *
 * Chat stays first in this catalogue because the brand page builds its own from it (`["chat", "project",
 * ...ALL_LIST_COLUMNS.slice(1)]`, project-view.tsx). The columns still show in D10 order: `useTaskListColumns`
 * orders them.
 */
export const ALL_LIST_COLUMNS: ListColumn[] = [
  "chat",
  "status", "due", "revisions", "assignee", "manager", "pricing", "period",
  "subfolder", "type", "raw", "tags", "notes", "brolls", "collect", "submission", "references", "script", "delivery",
]

/**
 * Global View and a board's task list span every brand and project, so they can also say where each task is. D10
 * order first; Brand (and Global View's own Folder) start hidden.
 */
export const GLOBAL_LIST_COLUMNS: ListColumn[] = [
  "status", "due", "project", "revisions", "chat", "assignee", "manager", "pricing", "period",
  "brand", "subfolder", "type", "raw", "tags", "notes", "brolls", "collect", "submission", "references", "script", "delivery",
]

const COLUMN_WIDTHS: Record<ListColumn, number> = {
  chat: 72,
  sourceFolder: 140,
  brand: 150,
  project: 150,
  subfolder: 130,
  type: 96,
  due: 96,
  assignee: 168,
  pricing: 150,
  period: 140,
  // Wide enough for "<status> · with <name>" (D9) without cutting the turn off. Measured in Inter 12 px/500 (the chip's
  // face): "Client requested changes · with " is 185 px, the chip's border, padding, dot and gap 27 px, the cell's
  // padding and rule 22 px — so 304 leaves 70 px for the name ("Test Editor" is 62). 248 cut even "· with you" (206 px).
  status: 304,
  // "12 open on current versions" (162 px) after its icon and gap (19 px), inside the cell's 22 px.
  revisions: 212,
  raw: 180,
  manager: 168, tags: 160, notes: 240, delivery: 180, brolls: 180, collect: 180, submission: 180, references: 180, script: 180,
}


/** A custom column's starting width — the same for all of them, until someone drags one. */
const CUSTOM_COLUMN_WIDTH = 140
const COLUMN_READS_AT_ONCE = 6
/** A row's usual height, held until the row has been measured. */
const ROW_HEIGHT_ESTIMATE = 52

/** "09/17" — the day a task was created, first on its subtitle line. */
function shortDate(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`
}

/**
 * A StatusChip that may take a second line where it sits in a narrow place: a phone row's Task cell (about 215 px) or a
 * 264 px board card (about 223 px). "Client requested changes · with you" needs 233 px with the chip's own padding
 * (Inter 12 px/500), and the name after "with" is the point of the chip (D9), so it wraps instead of being cut. The
 * 12 px radius is a pill on one line (it clamps to half the height) and a soft box on two. Same component, same hue.
 */
export const WRAPPING_STATUS_CHIP =
  "h-auto min-h-6 rounded-[0.75rem] py-px whitespace-normal [&>span:last-child]:whitespace-normal [&>span:last-child]:wrap-anywhere"

/**
 * "Due Sep 22" (or "Due Sep 22, 18:00" in the viewer's zone), or "No deadline": the Deadline cell's own label, so the
 * phone line, the board and the column agree. Takes the task (or its deadline fields / the bare string).
 */
export function dueText(deadline: DeadlineSource): string {
  const label = deadlineLabel(deadline)
  return label ? `Due ${label}` : "No deadline"
}

/**
 * The Open feedback cell (D10): the open review notes, as words. While every open note sits on the current version(s),
 * one output names its version ("V3 · 2 open") and several say where the count comes from ("2 open on current versions",
 * PLAN-REVIEW #23). B6: once notes stay open on an older version too, the cell counts every live version ("5 open across
 * versions"), so the notes left on V1 don't drop out of the count when V2 lands. A server before B6 sends no
 * `openFeedbackAllVersions`: the current versions' count, as before. Null when nothing is open (the cell shows "—").
 */
export function openFeedbackText(summary: TaskMediaSummaryResponse | undefined): string | null {
  if (!summary) return null
  const open = summary.openFeedbackCount ?? 0
  const allVersions = typeof summary.openFeedbackAllVersions === "number" ? summary.openFeedbackAllVersions : null
  if (allVersions !== null && allVersions > open) return `${allVersions} open across versions`
  if (open <= 0) return null
  if ((summary.outputCount ?? 0) > 1) return `${open} open on current versions`
  return summary.latestVersion ? `V${summary.latestVersion} · ${open} open` : `${open} open`
}

/** What the list knows about the viewer for one row's turn words. */
export interface RowTurnContext {
  /** The signed-in viewer — "with you" is said only to them. */
  viewerId: string | null | undefined
  /** The row's own roster (its board's members), for the assignee's and the Manager's names. */
  membersById: ReadonlyMap<string, WorkspaceMemberRow>
  /** The row's board's review switches; undefined while they load or when they couldn't be read. */
  settings: TurnSettings | null | undefined
  /**
   * The viewer is a board manager (OWNER/ADMIN, `canManageWorkspace` — the row's `canManage`). The server always lets
   * one send to the client (ReviewSendPolicy.ADMIN), so the turn may say "with you" to the task's Manager at a review
   * decision. Display only: it enables nothing.
   */
  viewerManagesBoard: boolean
}

/**
 * D9 — who acts next on a list row or board card, as the chip's words ("with you", "with Linh", "with the client",
 * "with a manager", "in review"), from lib/task-turn.ts. Null when there is nothing true to say yet (an unknown turn,
 * a name not loaded, a Sent to client task on a server that doesn't send B1's `clientApproved`): the chip then shows the
 * status alone. B1 (CO-17): at Sent to client an approval is a manager's turn (Mark complete), else the client's.
 * D13: a person the server marks removed is never named as the one to act (they can't), even on a roster read earlier.
 */
export function rowTurnLabel(task: TaskListItemResponse, context: RowTurnContext): string | null {
  const turn = whoseTurn({
    status: task.status,
    assigneeId: task.assigneeId,
    managerId: task.managerId ?? null,
    isArchived: task.isArchived,
    // List items carry the "changes open" flag and B1's "approved" flag, never the raw client mark (lib/api/types.ts).
    clientChangesOpen: task.clientChangesOpen,
    clientApproved: task.clientApproved,
    settings: context.settings,
    callerCanSendToClient: context.viewerManagesBoard ? true : undefined,
  })
  const nameOf = (id: string | null | undefined, removed: boolean) => {
    const member = id && !removed ? context.membersById.get(id) : undefined
    return member ? memberDisplayName(member) : null
  }
  return turnLabel(turn, { userId: context.viewerId }, {
    assignee: nameOf(task.assigneeId, task.assigneeRemoved === true),
    manager: nameOf(task.managerId, task.managerRemoved === true),
  })
}

/**
 * Each board's review switches, read once per board shown (any board member may read them — PLAN §1.3.4). The turn
 * words at Submitted for review, Internal feedback fixed and Client feedback fixed depend on them. A board whose
 * settings couldn't be read stays unknown: its chips omit the name rather than guess.
 */
export function useBoardTurnSettings(workspaceIds: readonly (string | null | undefined)[]): ReadonlyMap<string, TurnSettings> {
  const key = [...new Set(workspaceIds.filter((id): id is string => !!id))].sort().join("\n")
  const [loaded, setLoaded] = useState<ReadonlyMap<string, WorkspaceSettingsResponse>>(() => new Map())
  const requested = useRef(new Set<string>())
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (!key) return
    for (const id of key.split("\n")) {
      if (requested.current.has(id)) continue
      requested.current.add(id)
      getWorkspaceSettings(id)
        .then(({ data }) => {
          if (mounted.current) setLoaded((previous) => new Map(previous).set(id, data))
        })
        .catch(() => {
          // Unknown stays unknown; a later change of boards may ask again.
          requested.current.delete(id)
        })
    }
  }, [key])
  return loaded
}

/** Each row keeps the permissions and roster of the folder where it was loaded. */
export interface TaskRowContext {
  canManage: boolean
  members: WorkspaceMemberRow[]
  moveActor: TransitionActor
  canViewMoney?: boolean
}

export interface ProjectTaskListProps {
  tasks: TaskListItemResponse[]
  members: WorkspaceMemberRow[]
  currentUserId?: string | null
  unreadComments: Record<string, number>
  /** Review-side facts per task (outputs, latest version, poster); a task with no outputs has no entry. */
  media: Record<string, TaskMediaSummaryResponse>
  columns: ListColumn[]
  /** Workspace ADMIN+: selection, inline assignee, rename and cancel. Everyone else reads. */
  canManage: boolean
  /**
   * Who moves tasks (lib/task-transition-rules.ts) — the status menus and row drags offer only what this person may
   * do: admins anything, editors their own tasks within Production and Internal review, nothing while T4 is on.
   * Without it, `canManage` and `currentUserId` stand in.
   */
  moveActor?: TransitionActor
  taskContextOf?: (task: TaskListItemResponse) => TaskRowContext
  /**
   * QA S5 (BUG-S5-008): the caller's `VIEW_MONEY` over a row's project, for a page that has no per-row `taskContextOf`
   * (the project page: one folder, one access). Without it every row read as "money visible", so the Pricing popover
   * opened and saved for a Supervisor with Money = Off — the Global View, which does pass a context, blocked it.
   */
  canViewMoneyOf?: (task: TaskListItemResponse) => boolean
  /** Members eligible in every folder represented by the selected tasks. */
  selectionMembers?: WorkspaceMemberRow[]
  folderNameOf?: (task: TaskListItemResponse) => string | null
  selected: Set<string>
  onSelectedChange: (next: Set<string>) => void
  onOpen: (taskId: string) => void
  /** The Chat column: opens the task with its details and chat. Without it Chat opens the task like a row click. */
  onOpenChat?: (taskId: string) => void
  /** Resolves to an error message, or null once saved. */
  onRename: (task: TaskListItemResponse, title: string) => Promise<string | null>
  /** `via`: MENU from a row's status menu, DRAG from a row dropped on another stage (spec v2 §14). */
  onSetStatus: (task: TaskListItemResponse, status: TaskStatusValue, via?: TaskStatusChangeVia) => void
  /** Ticked rows moving together. `onDone` runs once the move went out; a page without it moves the one row. */
  onSetStatusMany?: (tasks: TaskListItemResponse[], status: TaskStatusValue, onDone: () => void) => void
  /** The task's editor: guided Start (Assigned → In progress) in the row's menu. */
  onStart?: (task: TaskListItemResponse) => void
  /** The task's editor: guided Submit for review with the uploaded cut. */
  onSubmit?: (task: TaskListItemResponse) => void
  onSetAssignee: (task: TaskListItemResponse, assigneeId: string | null) => void
  onCancel: (task: TaskListItemResponse) => void
  /**
   * "Duplicate…" in a row's menus, for a row whose folder lets the viewer create tasks (the row's `canManage`, the same
   * check as New Task). The page opens the dialog (duplicate-task-dialog.tsx). Without it no row offers it.
   */
  onDuplicate?: (task: TaskListItemResponse) => void
  /** Pricing: what the client pays and what the editor earns. Resolves to an error message, or null once saved. */
  onSetPricing?: (tasks: readonly TaskListItemResponse[], pricing: TaskPricing, fields: TaskPricingFields) => Promise<string | null>
  /** Deadline: the request fields (lib/deadline.ts `deadlinePayload`), or null to clear it. Resolves to an error message, or null once saved. */
  onSetDeadline?: (task: TaskListItemResponse, deadline: DeadlineWrite | null) => Promise<string | null>
  /** Resolves to what went wrong, or null once saved. Without it the Raw footage column only reads. */
  onSetRawFootage?: (task: TaskListItemResponse, url: string) => Promise<CellSaveFailure | null>
  /**
   * VX-TASK-LIST-001 — "Choose raw files": opens the project's storage folders for this task. `columnId` names a
   * custom Link column; without it the built-in Raw footage column is the target. Absent where no project is open.
   */
  onPickRawFiles?: (
    task: TaskListItemResponse,
    columnId?: string,
    link?: { folderId: string; assetId: string | null; label: string }
  ) => void
  /** The active workspace — the footage cell's "Download all" needs it. */
  workspaceId: string | null
  /** Where the viewer's column widths and order are remembered — one key per project, one for Global View. */
  layoutKey: string
  /** Brand / Project / Sub-folder of a task; without it those columns show a dash. */
  placeOf?: (task: TaskListItemResponse) => TaskPlace
  /** VX-TASK-COLUMN-MENU-001 — opens the "new column" dialog for one of the six types. */
  onAddColumn?: (type: TaskColumnType) => void
  /** VX-TASK-COLUMN-MENU-001 — the project's custom columns, in their saved order. */
  customColumns?: TaskColumnView[]
  /** `taskId -> columnId -> value`; a missing entry is an empty cell. */
  customValues?: Map<string, Map<string, string>>
  /** Resolves to what went wrong, or null once saved. An empty value clears the cell. */
  onSetColumnValue?: (
    task: TaskListItemResponse,
    column: TaskColumnView,
    value: string
  ) => Promise<CellSaveFailure | null>
  /** VX-RESOURCE-CONFLICT-001 — re-reads the list after a save lost a race. */
  onReloadTasks: () => void
  onRenameColumn?: (column: TaskColumnView) => void
  onDeleteColumn?: (column: TaskColumnView) => void
  /**
   * BUG-S3-011 — counts up whenever the page created, renamed or deleted a column or saved a value. The list reads the
   * columns of its tasks' projects itself (Global View has no page to hand them over), so it needs to be told to read again.
   */
  columnsRevision?: number
  /**
   * BUG-S3-010 — whether this viewer may create, rename or delete custom columns. The server needs a folder Owner or
   * Supervisor who is also an agency Owner or Admin (TaskColumnServiceImpl.authorizeWrite); without it the list offers
   * nothing it would refuse. Default: `canManage`.
   */
  canEditColumns?: boolean
  /** A stage heading's "+": an Untitled task, unassigned — so To Do only (spec v2 R4). */
  onAddToGroup?: (column: TaskColumn) => void
  /** Files dropped on a stage: one task per file, named after it, in that stage (never Client Approval). */
  onDropFiles?: (column: TaskColumn, files: File[]) => void
}

const NO_CUSTOM_COLUMNS: TaskColumnView[] = []
const NO_CUSTOM_VALUES = new Map<string, Map<string, string>>()

/** Per project, so a layout arranged for one project's columns doesn't follow you to another. */
export const projectListLayoutKey = (clientId: number) => `velox-project-task-columns:${clientId}`

/**
 * The project page's list view: tasks grouped by pipeline stage (same buckets as the board), one row per
 * task. Two separate hit targets on purpose — the row opens the task, the title renames it — so nobody
 * renames a task by trying to open it. Inline controls (checkbox, assignee, status) stop the row's click.
 */
type Groups = Record<string, TaskListItemResponse[]>

function groupByStage(tasks: TaskListItemResponse[]): Groups {
  const groups: Groups = Object.fromEntries(LIST_GROUPS.map((c) => [c, []]))
  for (const task of tasks) {
    const column = taskColumnOf(task.status)
    if (column) groups[column].push(task)
  }
  return groups
}

function groupOf(groups: Groups, id: string): TaskColumn | null {
  if (id in groups) return id as TaskColumn
  return (Object.keys(groups).find((key) => groups[key].some((t) => t.id === id)) as TaskColumn | undefined) ?? null
}

export default function ProjectTaskList(props: ProjectTaskListProps) {
  const { tasks, members, columns, canManage, selected, onSelectedChange } = props
  const actor: TransitionActor = props.moveActor ?? {
    isAdmin: canManage,
    userId: props.currentUserId,
    editorsLocked: false,
  }
  const contextOf = (task: TaskListItemResponse): TaskRowContext => props.taskContextOf?.(task) ?? { canManage, members, moveActor: actor }
  const pricingSelection = tasks.filter((task) => selected.has(task.id) && contextOf(task).canManage)
  const [extraColumns, setExtraColumns] = useState<{ key: string; columns: TaskColumnView[]; values: Map<string, Map<string, string>>; workspaces: Map<string, Set<string>> } | null>(null)
  const projectScopes = JSON.stringify([...new Map(tasks.flatMap(t => {
    const place = props.placeOf?.(t)
    const workspace = t.workspaceId || props.workspaceId
    return workspace && place ? [place.project?.id, place.brand?.id].filter((id): id is number => id != null)
      .map(id => [`${workspace}:${id}`, [workspace, id] as const] as const) : []
  })).values()].sort(([aw, ai], [bw, bi]) => aw.localeCompare(bw) || ai - bi))
  const revision = tasks.map(t => `${t.id}:${t.version}`).join(",")
  const extraKey = projectScopes
  useEffect(() => {
    const scopes = JSON.parse(projectScopes) as [string, number][]
    if (!scopes.length) return
    let active = true
    // One read per project and brand: Global View can have hundreds, and a failed one costs only its own columns.
    void settleLimited(scopes, COLUMN_READS_AT_ONCE, ([workspace, id]) => getTaskColumns(workspace, id), () => active).then(outcomes => {
      if (!active) return
      const results = outcomes.flatMap((outcome, index) => outcome.status === "fulfilled" ? [{ data: outcome.value.data, workspace: scopes[index][0] }] : [])
      if (results.length < outcomes.length) toast.add({ type: "error", title: "Could not load custom task columns" })
      if (results.length === 0) return
      const values = new Map<string, Map<string, string>>()
      const workspaces = new Map<string, Set<string>>()
      results.forEach(result => result.data.columns.forEach(column => {
        if (!workspaces.has(column.id)) workspaces.set(column.id, new Set())
        workspaces.get(column.id)!.add(result.workspace)
      }))
      for (const result of results) for (const value of result.data.values) {
        if (!values.has(value.taskId)) values.set(value.taskId, new Map())
        values.get(value.taskId)!.set(value.columnId, value.value)
      }
      setExtraColumns({ key: extraKey, columns: results.flatMap(r => r.data.columns), values, workspaces })
    })
    return () => { active = false }
  }, [projectScopes, extraKey, revision, props.columnsRevision])
  const extra = extraColumns?.key === extraKey ? extraColumns : null
  const customColumns = useMemo(() => [...new Map([...(extra?.columns ?? []), ...(props.customColumns ?? NO_CUSTOM_COLUMNS)].map(c => [c.id,c])).values()], [extra, props.customColumns])
  const customValues = useMemo(() => {
    const values = new Map(extra?.values ?? NO_CUSTOM_VALUES)
    for (const [id, row] of props.customValues ?? NO_CUSTOM_VALUES) values.set(id, new Map([...(values.get(id) ?? []), ...row]))
    return values
  }, [extra, props.customValues])
  const saveColumn = props.onSetColumnValue ?? (async (task: TaskListItemResponse, column: TaskColumnView, value: string) => {
    try { await setTaskColumnValue(task.id, column.id, value); return null }
    catch(e) { return { message: apiErrorMessage(e, "Could not save this change.") } }
  })
  // What the viewer opened or closed by hand; anything untouched follows the default — a stage with work is open, and
  // so is an empty one you can add to (it shows where to drop files); one you can't add to sits closed as a heading.
  const [toggled, setToggled] = useState<Map<TaskColumn, boolean>>(new Map())
  // The stage a file is being dragged over, to light it up as the drop target.
  const [dropTarget, setDropTarget] = useState<TaskColumn | null>(null)
  // The sideways-scrolling box, driven by the bar pinned to the bottom of the screen.
  const scrollRef = useRef<HTMLDivElement>(null)

  // Rows drag between stages as cards do on the board: the row follows the pointer, the rows around it make room,
  // and the drop writes that stage's status. A board-local copy carries the mid-drag moves; it resets whenever the
  // page's tasks change (adjusted during render, not in an effect).
  const sourceGroups = useMemo(() => groupByStage(tasks), [tasks])
  const [stageRows, setStageRows] = useState(sourceGroups)
  const [syncedSource, setSyncedSource] = useState(sourceGroups)
  if (sourceGroups !== syncedSource) {
    setSyncedSource(sourceGroups)
    setStageRows(sourceGroups)
  }
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragFrom, setDragFrom] = useState<TaskColumn | null>(null)
  const [dragOver, setDragOver] = useState<TaskColumn | null>(null)

  // A ticked row moves everything ticked with it, as its price, deadline and assignee cells do. An unticked row is on its own.
  const movingWith = (task: TaskListItemResponse) =>
    props.onSetStatusMany && pricingSelection.some((row) => row.id === task.id) ? pricingSelection : [task]

  function moveStatus(task: TaskListItemResponse, status: TaskStatusValue, via?: TaskStatusChangeVia) {
    const moving = movingWith(task)
    if (moving.length > 1) props.onSetStatusMany?.(moving, status, () => onSelectedChange(new Set()))
    else props.onSetStatus(task, status, via)
  }

  function handleDragStart(event: DragStartEvent) {
    const id = String(event.active.id)
    setDraggingId(id)
    setDragFrom(groupOf(stageRows, id))
  }

  function handleDragOver(event: DragOverEvent) {
    setDragOver(event.over ? groupOf(stageRows, String(event.over.id)) : null)
  }

  function handleDragEnd(event: DragEndEvent) {
    const taskId = String(event.active.id)
    const from = dragFrom
    const to = groupOf(stageRows, taskId)
    setDraggingId(null)
    setDragFrom(null)
    setDragOver(null)
    const task = tasks.find((t) => t.id === taskId)
    if (!from || !to || from === to || !task) {
      // A reorder inside a stage: the page's sort decides the order, so the row goes back.
      setStageRows(sourceGroups)
      return
    }
    // Ticked rows go as long as one of them can: the server answers for the rest, row by row.
    const drops = movingWith(task).map((row) => checkColumnDrop(row, to, contextOf(row).moveActor))
    const drop = drops.find((verdict) => verdict.ok) ?? drops[0]
    if (!drop.ok) {
      setStageRows(sourceGroups)
      toast.add({ type: "error", title: "Can't move this task here", description: drop.reason })
      return
    }
    // The row stays in its new stage until the page reloads tasks — success, failure or a cancelled send, that
    // resyncs the list. A drop on Client Approval is a real send: the page asks first.
    moveStatus(task, drop.status, "DRAG")
  }

  const draggedTask = draggingId ? tasks.find((t) => t.id === draggingId) : undefined
  const canDropInto = (column: TaskColumn) => !!draggedTask && checkColumnDrop(draggedTask, column, contextOf(draggedTask).moveActor).ok

  function handleDragCancel() {
    setDraggingId(null)
    setDragFrom(null)
    setDragOver(null)
  }
  // "+" / "Create empty task" makes an unassigned task (To Do only); dropped files are assigned to whoever drops them,
  // so they can start further along — but never with the client.
  const canCreateEmpty = (column: TaskColumn) => canManage && !!props.onAddToGroup && canCreateEmptyIn(column)
  const canCreateFromFiles = (column: TaskColumn) => canManage && !!props.onDropFiles && canCreateFromFilesIn(column)
  const canCreateIn = (column: TaskColumn) => canCreateEmpty(column) || canCreateFromFiles(column)
  // One lookup table for every row, instead of each row scanning the roster.
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])
  const rowProps = (task: TaskListItemResponse) => {
    const context = contextOf(task)
    return { canManage: context.canManage, members: context.members, actor: context.moveActor, onSetStatus: moveStatus,
      membersById: props.taskContextOf ? new Map(context.members.map(m => [m.userId, m])) : membersById }
  }
  // VX-TASK-COLUMN-RESIZE-001 — the same resizable, reorderable header the global task list uses.
  // Built from props because which built-in columns show is the page's choice and the custom ones
  // are the project's own.
  const specs = useMemo<ColumnSpec[]>(
    () => [
      ...(canManage ? [{ id: "select", label: "", width: 36, fixed: true } satisfies ColumnSpec] : []),
      { id: "task", label: "Task", width: 320, minWidth: 180 },
      ...columns.map((c) => ({ id: c, label: LIST_COLUMN_LABELS[c], width: COLUMN_WIDTHS[c], minWidth: 72 })),
      ...customColumns.map((column) => ({
        id: `custom:${column.id}`,
        label: column.name,
        width: CUSTOM_COLUMN_WIDTH,
        minWidth: 90,
      })),
      // The slack lives at the end, so dragging a seam moves that seam (see ColumnSpec.spacer).
      { id: "filler", label: "", width: 0, spacer: true },
    ],
    [canManage, columns, customColumns]
  )
  // D10: version 2 drops header-hidden lists saved under version 1 (when every field started visible), so they don't
  // hide part of the default set a second time. Saved widths and order are kept (PLAN-REVIEW #8).
  const layout = useColumnLayout(props.layoutKey, specs, LIST_LAYOUT_VISIBILITY_VERSION)
  const customById = useMemo(() => new Map(customColumns.map((c) => [`custom:${c.id}`, c])), [customColumns])
  // What the Details panel must not repeat: every column this list shows right now, custom ones included.
  const shownColumns = useMemo(
    () => layout.visible.filter((spec) => !spec.fixed && !spec.spacer && spec.id !== "task").map((spec) => spec.id),
    [layout.visible]
  )
  // Each row's board's review switches, for the turn words on its status chip.
  const turnSettings = useBoardTurnSettings(tasks.map((task) => task.workspaceId || props.workspaceId))

  // VX-E11, widened: every stage of the pipeline gets its own list and stays on it whether or not it
  // holds anything. A stage that only appeared once it had work in it made the list a different shape
  // every time something moved, and left no way to see that a stage was empty rather than missing.
  // Cancelled work is archived server-side and never reaches this list, so these buckets are the lot.
  const groups = LIST_GROUPS.map((column) => ({
    column,
    tasks: stageRows[column] ?? [],
  }))

  const allIds = tasks.filter(t => contextOf(t).canManage).map((t) => t.id)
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
    // without it they escaped the scroll box and stretched a 375px page to ~800px. Its own scrollbar is hidden: the
    // one that drives it sits pinned to the bottom of the screen (StickyScrollbar), so a long list scrolls sideways
    // without first scrolling all the way down to find the bar.
    <>
    <div
      ref={scrollRef}
      className="relative -mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      <Kanban
        value={stageRows}
        onValueChange={setStageRows}
        getItemValue={(task) => task.id}
        orientation="vertical"
        disabled={!tasks.some(t => canDragOnBoard(contextOf(t).moveActor))}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
      <div className="flex w-max min-w-[max(640px,100%)] flex-col gap-4">
        <DataTableHeader
          layout={layout}
          className="overflow-hidden rounded-lg border-b-0 bg-muted"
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
            (props.canEditColumns ?? canManage) && props.onAddColumn
              ? TASK_COLUMN_TYPES.map((type) => (
                  <ContextMenuItem key={type} onClick={() => props.onAddColumn?.(type)}>
                    {TASK_COLUMN_TYPE_LABELS[type]}
                  </ContextMenuItem>
                ))
              : undefined
          }
          columnMenuExtra={(column) => {
            const custom = customById.get(column.id)
            if (!custom || !(props.canEditColumns ?? canManage)) return null
            return (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem onClick={() => props.onRenameColumn?.(custom)}>
                  <Pencil aria-hidden="true" />
                  {custom.type === "SELECT" ? "Rename or edit choices" : "Rename column"}
                </ContextMenuItem>
                <ContextMenuItem variant="destructive" onClick={() => props.onDeleteColumn?.(custom)}>
                  <Trash2 aria-hidden="true" />
                  Delete column
                </ContextMenuItem>
              </>
            )
          }}
        />

        {tasks.length === 0 && !groups.some((g) => canCreateIn(g.column)) && (
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No tasks match.</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}

        <KanbanBoard className="flex-col items-stretch gap-4">
        {(tasks.length > 0 || groups.some((g) => canCreateIn(g.column))) &&
          groups.map(({ column, tasks: groupTasks }) => {
            const creatable = canCreateIn(column)
            // As on the reference, the stages work starts in (To Do, In Progress) stay open even when empty, showing
            // where to drop files; the later ones sit closed until something reaches them.
            const openWhenEmpty = creatable && (column === "todo" || column === "inProgress")
            // A collapsed stage opens while a dragged row sits in it, so the row never vanishes mid-drag.
            const holdsDragged = !!draggingId && groupTasks.some((t) => t.id === draggingId)
            const isCollapsed = !holdsDragged && !(toggled.get(column) ?? (groupTasks.length > 0 || openWhenEmpty))
            const dragTarget = !!draggingId && dragOver === column && dragFrom !== column
            const groupIds = groupTasks.filter(t => contextOf(t).canManage).map((t) => t.id)
            const groupAllSelected = groupIds.length > 0 && groupIds.every((id) => selected.has(id))
            const title = COLUMN_TITLES[column]
            const toggle = () => setToggled(new Map(toggled).set(column, isCollapsed))
            const acceptsFiles = canCreateFromFiles(column)
            return (
              // Each stage is a block with its colour down the left edge: the heading, then its rows.
              <KanbanColumn key={column} value={column} locked>
              <section
                aria-label={title}
                className={cn(
                  "flex flex-col gap-1 rounded-lg border-l-[3px] pl-2 transition-colors",
                  COLUMN_ACCENTS[column].bar,
                  dropTarget === column && "bg-primary/5 ring-2 ring-primary/40",
                  dragTarget &&
                    (canDropInto(column)
                      ? "bg-primary/5 ring-2 ring-primary/40"
                      : "bg-destructive/5 ring-2 ring-destructive/40")
                )}
                onDragOver={
                  acceptsFiles
                    ? (e) => {
                        if (!e.dataTransfer.types.includes("Files")) return
                        e.preventDefault()
                        e.dataTransfer.dropEffect = "copy"
                        if (dropTarget !== column) setDropTarget(column)
                      }
                    : undefined
                }
                onDragLeave={
                  acceptsFiles
                    ? (e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null)
                      }
                    : undefined
                }
                onDrop={
                  acceptsFiles
                    ? (e) => {
                        if (!e.dataTransfer.files.length) return
                        e.preventDefault()
                        setDropTarget(null)
                        props.onDropFiles?.(column, Array.from(e.dataTransfer.files))
                      }
                    : undefined
                }
              >
                <div className="group/stage flex items-center gap-2 py-1.5">
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={!isCollapsed}
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${title}`}
                    className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {isCollapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                  </button>
                  {canManage && !isCollapsed && (
                    <Checkbox
                      aria-label={`Select all tasks in ${title}`}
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
                    <span className={cn("size-2 shrink-0 rounded-full", COLUMN_ACCENTS[column].dot)} />
                    <span className="truncate">{title}</span>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">{groupTasks.length}</span>
                  </button>
                  {canCreateEmpty(column) && (
                    <button
                      type="button"
                      onClick={() => props.onAddToGroup?.(column)}
                      aria-label={`Add a task to ${title}`}
                      className="ml-2 flex size-6 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity group-hover/stage:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100"
                    >
                      <Plus className="size-4" />
                    </button>
                  )}
                </div>

                <KanbanColumnContent value={column} className="min-h-0 gap-1">
                  {!isCollapsed &&
                    groupTasks.map((task) => (
                      <KanbanItem
                        key={task.id}
                        value={task.id}
                        disabled={!canDragTask(task, contextOf(task).moveActor)}
                        className="rounded-lg outline-none"
                      >
                        {/* The sortable item stays mounted for drag and drop; only the row inside it is drawn on demand. */}
                        <OnScreen estimate={ROW_HEIGHT_ESTIMATE}>
                          <TaskRow {...props} {...rowProps(task)} customColumns={customColumns} customWorkspaces={extra?.workspaces} customValues={customValues} onSetColumnValue={saveColumn} pricingSelection={pricingSelection} task={task} layout={layout} shownColumns={shownColumns} turnSettings={turnSettings.get(task.workspaceId || props.workspaceId || "")} />
                        </OnScreen>
                      </KanbanItem>
                    ))}
                </KanbanColumnContent>
                {!isCollapsed && groupTasks.length === 0 && creatable && (
                  <EmptyStage
                    title={title}
                    acceptsFiles={acceptsFiles}
                    onFiles={(files) => props.onDropFiles?.(column, files)}
                    onCreate={canCreateEmpty(column) ? () => props.onAddToGroup?.(column) : undefined}
                  />
                )}
              </section>
              </KanbanColumn>
            )
          })}
        </KanbanBoard>
      </div>
      <KanbanOverlay className="rotate-[0.6deg] scale-[1.01] rounded-lg shadow-2xl">
        {({ value }) => {
          const task = tasks.find((t) => t.id === value)
          const moving = task ? movingWith(task).length : 0
          return task ? (
            <div className="relative">
              {moving > 1 && (
                <span className="absolute -top-2 right-2 z-10 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                  {moving} tasks
                </span>
              )}
            <TaskRow {...props} {...rowProps(task)} customColumns={customColumns} customWorkspaces={extra?.workspaces} customValues={customValues} onSetColumnValue={saveColumn} pricingSelection={pricingSelection} task={task} layout={layout} shownColumns={shownColumns} turnSettings={turnSettings.get(task.workspaceId || props.workspaceId || "")} />
            </div>
          ) : null
        }}
      </KanbanOverlay>
      </Kanban>
    </div>
    <StickyScrollbar target={scrollRef} />
    </>
  )
}

/**
 * A horizontal scrollbar pinned to the bottom of the viewport (above the phone bottom bar) that scrolls `target` sideways — the target's own bar
 * is at the end of a list that can be hundreds of rows long. Shown only while the target overflows; both stay in step
 * whichever one is moved (the bar, or the list by trackpad / shift-wheel).
 */
function StickyScrollbar({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const barRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ content: 0, view: 0 })

  useEffect(() => {
    const el = target.current
    if (!el) return
    const measure = () => setSize({ content: el.scrollWidth, view: el.clientWidth })
    // Not in every environment (jsdom in tests); without it the bar simply never shows.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    observer?.observe(el)
    if (el.firstElementChild) observer?.observe(el.firstElementChild)
    const onScroll = () => {
      if (barRef.current && barRef.current.scrollLeft !== el.scrollLeft) barRef.current.scrollTo({ left: el.scrollLeft })
    }
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      observer?.disconnect()
      el.removeEventListener("scroll", onScroll)
    }
  }, [target])

  if (size.content <= size.view + 1) return null
  return (
    <div
      ref={barRef}
      aria-hidden="true"
      onScroll={(e) => {
        const el = target.current
        const left = e.currentTarget.scrollLeft
        if (el && el.scrollLeft !== left) el.scrollTo({ left })
      }}
      className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 overflow-x-auto overflow-y-hidden bg-background/90 backdrop-blur-sm sm:mx-0 md:bottom-0"
    >
      <div style={{ width: size.content, height: 1 }} />
    </div>
  )
}

/** An empty stage you can add to: drop files here (one task each), or make an empty task. */
function EmptyStage({
  title,
  acceptsFiles,
  onFiles,
  onCreate,
}: {
  title: string
  acceptsFiles: boolean
  onFiles: (files: File[]) => void
  onCreate?: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
      {acceptsFiles && (
        <>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
          >
            <Upload className="size-3.5" aria-hidden="true" />
            Drop files to create tasks
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="video/*"
            className="hidden"
            aria-label={`Files to create tasks from in ${title}`}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ""
              if (files.length > 0) onFiles(files)
            }}
          />
        </>
      )}
      {acceptsFiles && onCreate && <span aria-hidden="true">or</span>}
      {onCreate && (
        <button
          type="button"
          onClick={onCreate}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Create empty task
        </button>
      )}
    </div>
  )
}

function stopInField(e: React.SyntheticEvent) {
  if ((e.target as HTMLElement).closest("input, textarea, [contenteditable='true']")) e.stopPropagation()
}

/** Keeps a press on a control from starting a row drag or reaching the row's keyboard handling. */
function stopRowGesture(e: React.SyntheticEvent) {
  e.stopPropagation()
}

/**
 * CO-14 — why a read-only status cell can't be changed here: a small lock after the chip whose reason opens as a tip
 * (hover, Tab, Enter; a tap toggles it on touch), inside the cell as GUIDELINE "Tables" has it. A press never starts a
 * row drag. The reason is also the button's and the chip's accessible description (`descriptionId`, rendered by the
 * caller). Presentation only: the reason comes from `statusMenuLockedReason`, which no rule here changes.
 */
export function StatusLockTip({ reason, descriptionId }: { reason: string; descriptionId: string }) {
  const [open, setOpen] = useState(false)
  // The pointer that started the press: a touch or pen tap toggles; a mouse already opened it by hovering.
  const pointerType = useRef("")
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        type="button"
        data-slot="status-lock"
        aria-label="Why the status is locked"
        aria-describedby={descriptionId}
        closeOnClick={false}
        onPointerDown={(event) => {
          pointerType.current = event.pointerType
          event.stopPropagation()
        }}
        onMouseDown={stopRowGesture}
        onTouchStart={stopRowGesture}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === "Escape") setOpen(false)
        }}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          const by = pointerType.current
          pointerType.current = ""
          if (by === "touch" || by === "pen") setOpen((current) => !current)
          else setOpen(true)
        }}
        className={cn(
          // A 14 px glyph with a larger invisible hit area for fingers, as HelpTip.
          "relative inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground transition-colors outline-none",
          "hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-popup-open:text-foreground",
          "after:absolute after:-inset-1.5 after:content-['']"
        )}
      >
        <Lock aria-hidden="true" className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={6}
        className="block w-max max-w-[min(300px,calc(100vw-2rem))] text-left text-[13px] leading-snug font-normal text-pretty whitespace-normal"
      >
        {reason}
      </TooltipContent>
    </Tooltip>
  )
}

/** Wraps an inline control so clicking or typing in it doesn't also open the task. */
function Cell({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="min-w-0"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      // Typing or selecting text in a cell's field is not the start of a row drag.
      onMouseDown={stopInField}
      onTouchStart={stopInField}
    >
      {children}
    </div>
  )
}

function TaskRow({
  task,
  pricingSelection,
  layout,
  members,
  selectionMembers,
  taskContextOf,
  canViewMoneyOf,
  folderNameOf,
  currentUserId,
  unreadComments,
  media,
  canManage,
  selected,
  onSelectedChange,
  onOpen,
  onOpenChat,
  onRename,
  onSetStatus,
  onStart,
  onSubmit,
  onSetAssignee,
  onCancel,
  onDuplicate,
  onSetPricing,
  onSetDeadline,
  onSetRawFootage,
  onPickRawFiles,
  workspaceId,
  customColumns = NO_CUSTOM_COLUMNS,
  customWorkspaces,
  customValues = NO_CUSTOM_VALUES,
  onSetColumnValue,
  onReloadTasks,
  placeOf,
  membersById,
  actor,
  shownColumns,
  turnSettings,
}: ProjectTaskListProps & {
  task: TaskListItemResponse
  pricingSelection: TaskListItemResponse[]
  layout: ColumnLayout
  membersById: Map<string, WorkspaceMemberRow>
  actor: TransitionActor
  customWorkspaces?: Map<string, Set<string>>
  /** Column ids on screen (custom ones as `custom:<id>`) — the Details panel leaves them out. */
  shownColumns: readonly string[]
  /** This row's board's review switches; undefined while unknown. */
  turnSettings?: TurnSettings
}) {
  const [editing, setEditing] = useState(false)
  // VX-TASK-FOOTAGE-URL-001: the cell owns the address form; the row only says when to open it.

  const [draft, setDraft] = useState(task.title)
  const [saving, setSaving] = useState(false)
  // Esc removes the focused input, and Chrome fires blur on removal — that blur must not save the draft just discarded.
  const discarding = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const status = isKnownTaskStatus(task.status) ? task.status : null
  const inReviewPipeline = status !== null && REVIEW_PIPELINE_STATUSES.includes(status)
  // Spec v2 §10: the menu offers only what this person may do from here — the current status first, then the targets.
  const statusTargets = status !== null ? statusMenuTargets(task, actor) : []
  const statusEditable = status !== null && statusTargets.length > 0
  const statusItems = status
    ? [status, ...statusTargets].map((value) => ({ value, label: TASK_STATUS_LABELS[value] }))
    : []
  const statusLockedReason = statusEditable ? null : statusMenuLockedReason(task, actor)
  // CO-14: the read-only cell's reason, shown by a lock tip after the chip (never only in a title=).
  const statusLockReason = statusLockedReason ?? (inReviewPipeline ? "Changes from the Video Review page" : null)
  const statusLockId = useId()
  // D9: the exact status plus who acts next, on the stage's own hue — the same words wherever this task shows.
  const turn = rowTurnLabel(task, { viewerId: currentUserId, membersById, settings: turnSettings, viewerManagesBoard: canManage })
  const chipStyle = statusChipStyle(task.status)
  const guided = guidedActions(task, actor.userId)
  // D13: a removed assignee keeps their name (the server's) with the marker; the roster is not asked for them.
  const removedAssignee = removedPerson(task, "assignee")
  const assignee = task.assigneeId && !removedAssignee ? membersById.get(task.assigneeId) : undefined
  const assigneeName = assignee ? memberDisplayName(assignee) : null
  const isSelected = canManage && selected.has(task.id)
  const pricingTargets = isSelected ? pricingSelection : [task]
  // QA S5 (BUG-S5-008): the row context first (a Global View row carries its own folder's access), then the page's own
  // check, and only a page that offers neither reads as visible.
  const moneyVisible = (target: TaskListItemResponse) =>
    taskContextOf?.(target).canViewMoney ?? canViewMoneyOf?.(target) ?? true
  const moneyTargets = pricingTargets.filter(moneyVisible)
  const editMembers = pricingTargets.length > 1 ? (selectionMembers ?? members.filter(member => pricingTargets.every(target =>
    (taskContextOf?.(target)?.members ?? members).some(candidate => candidate.userId === member.userId)))) : members
  const canViewMoney = moneyVisible(task)
  // The Details panel's place: this row's own tree (a Global View row comes from another board's). Until the tree knows
  // the task's brand, the panel waits for the page's tree itself.
  const rowPlace = placeOf?.(task)
  const detailsPlace = rowPlace?.brand ? { ...rowPlace, board: folderNameOf?.(task) ?? null } : undefined
  const summary = media[task.id]
  // VX-E10: a parent's outputs, each with its own saved decision. Open by default once the parent is with the client —
  // that's when "which one still needs approval" is the question.
  const [outputsOverride, setOutputsOverride] = useState<boolean | null>(null)
  // "Created 09/17 · V2" — the day it was made, then the latest delivered cut (not the task's lock counter). A parent
  // counts its variants instead: "Created 09/17 · 3 variants".
  const outputCount = summary?.outputCount ?? 0
  const isParent = task.kind === "PARENT" || outputCount > 1
  const subtitle = [
    `Created ${shortDate(task.createdAt)}`,
    isParent ? `${outputCount} variant${outputCount === 1 ? "" : "s"}` : null,
    !isParent && summary?.latestVersion ? `V${summary.latestVersion}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
  const clientPhase = taskColumnOf(task.status) === "client"
  const outputs = summary?.outputs ?? []
  const canExpand = isParent && outputs.length > 0
  const outputsOpen = canExpand && (outputsOverride ?? clientPhase)

  function toggleSelected() {
    if (!canManage) return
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
    if (saving || !canManage) return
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
    const failure = pricingTargets.length > 1 ? await patchTaskSelection(pricingTargets, { title }, onReloadTasks) : await onRename(task, title)
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    setError(null)
    setEditing(false)
  }

  function renderColumn(column: ListColumn) {
    if (["manager", "type", "period", "tags", "notes", "delivery", "raw", "brolls", "collect", "submission", "references", "script"].includes(column)) {
      return <Cell><TaskPropertyCell column={column as PropertyColumn} label={LIST_COLUMN_LABELS[column]} task={task}
        targets={pricingTargets} members={members} eligibleMembers={column === "manager" ? editMembers.filter(member => pricingTargets.every(target =>
          canManageWorkspace((taskContextOf?.(target).members ?? members).find(candidate => candidate.userId === member.userId)?.role ?? null))) : editMembers}
        canEdit={canManage} onReload={onReloadTasks} project={placeOf?.(task).project} brand={placeOf?.(task).brand} /></Cell>
    }

    if (column === "sourceFolder") return <Cell><Link href={`/dashboard/folders/${task.workspaceId}`} className="truncate text-sm hover:underline">{folderNameOf?.(task) || "Folder"}</Link></Cell>

    if (column === "chat") {
      const unread = unreadComments[task.id] ?? 0
      return (
        <Cell>
          <button
            type="button"
            onClick={() => (onOpenChat ?? onOpen)(task.id)}
            aria-label={unread > 0 ? `Open chat, ${unread} unread` : "Open chat"}
            title="Open chat"
            className="flex items-center gap-1 rounded-md px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <MessageSquare className="size-4" aria-hidden="true" />
            {unread > 0 && <CommentUnreadBadge count={unread} />}
          </button>
        </Cell>
      )
    }
    if (column === "brand" || column === "project" || column === "subfolder") {
      const place = placeOf?.(task)
      if (column === "subfolder") {
        return place?.subfolder ? (
          <span className="truncate text-sm text-muted-foreground" title={place.subfolder}>
            {place.subfolder}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        )
      }
      const node = column === "brand" ? place?.brand : place?.project
      if (!node) return <span className="text-sm text-muted-foreground">—</span>
      return (
        <Cell>
          <Link
            href={`/dashboard/projects/${node.id}?folderScope=${task.workspaceId}`}
            className="flex min-w-0 items-center gap-2 text-sm hover:underline"
            title={node.name}
          >
            {column === "brand" && (
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  avatarStyle(node.id)
                )}
                aria-hidden="true"
              >
                {node.name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="truncate">{node.name}</span>
          </Link>
        </Cell>
      )
    }
    if (column === "revisions") {
      // Open feedback: the review notes still open, in words — "V3 · 2 open", or "2 open on current versions".
      const open = openFeedbackText(summary)
      return open ? (
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium tabular-nums">
          <MessageSquareWarning className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{open}</span>
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">—</span>
      )
    }
    if (column === "pricing") {
      // VIEW_MONEY governs agency prices. The server may still return this editor's own pay.
      const canReadWage = canViewMoney || Boolean(currentUserId && task.assigneeId === currentUserId)
      const editorAmount = canReadWage ? task.editorAmount ?? task.wageVND : null
      const editorCurrency = task.editorAmount == null && task.wageVND != null ? "VND" : task.editorCurrency
      return (
        <Cell>
          <PricingCell
            clientPrice={canViewMoney ? task.clientPrice : null}
            clientCurrency={task.clientCurrency}
            clientUSD={canViewMoney ? task.jobPriceUSD : null}
            usdRate={canViewMoney ? task.exchangeRate : null}
            editorAmount={editorAmount}
            editorCurrency={editorCurrency}
            editorVND={canReadWage ? task.wageVND : null}
            canEdit={canManage && canViewMoney && !!onSetPricing}
            taskCount={moneyTargets.length}
            onSave={async (pricing, fields) => {
              if (!canManage || !canViewMoney) return "You cannot edit pricing in this folder."
              const failure = await onSetPricing?.(moneyTargets, pricing, fields) ?? null
              if (moneyTargets.length > 1) toast.add({
                type: failure ? "error" : "success",
                title: failure ? "Some prices couldn't be saved" : `Pricing saved for ${moneyTargets.length} tasks`,
                description: failure ?? undefined,
              })
              return failure
            }}
          />
        </Cell>
      )
    }
    if (column === "due") {
      return (
        <Cell>
          <DeadlineCell
            value={task}
            canEdit={canManage && !!onSetDeadline}
            onSave={(deadline) => pricingTargets.length > 1 ? patchTaskSelection(pricingTargets, deadline ?? { clearDeadline: true }, onReloadTasks) : onSetDeadline?.(task, deadline) ?? Promise.resolve(null)}
          />
        </Cell>
      )
    }
    if (column === "assignee") {
      if (canManage) {
        return (
          <Cell>
            <AssigneePicker
              members={editMembers}
              displayMember={assignee}
              removedPerson={removedAssignee}
              agencyFolderId={pricingTargets.every(target => target.workspaceId === task.workspaceId) ? task.workspaceId || workspaceId : null}
              value={task.assigneeId}
              onValueChange={(userId) => {
                if (pricingTargets.length === 1) { onSetAssignee(task, userId); return }
                void editTaskSelection(pricingTargets, t => userId ? assignTask(t.id, { assigneeId: userId, version: t.version }) : unassignTask(t.id, t.version), onReloadTasks)
                  .then(failure => toast.add({ type: failure ? "error" : "success", title: failure ? "Some tasks could not be assigned" : `Assignee updated for ${pricingTargets.length} tasks`, description: failure ?? undefined }))
              }}
              currentUserId={currentUserId}
              triggerClassName="h-7 w-full rounded-full px-2 text-xs"
            />
          </Cell>
        )
      }
      // The name is on screen, not only in a tooltip; the viewer reads "You".
      if (removedAssignee) {
        return (
          <PersonChip
            name={removedAssignee.name}
            removedFrom={removedAssignee.from}
            markerPlacement="below"
            isYou={!!currentUserId && task.assigneeId === currentUserId}
          />
        )
      }
      return assignee && assigneeName ? (
        <PersonChip
          name={assigneeName}
          avatarUrl={assignee.avatarUrl}
          isYou={!!currentUserId && task.assigneeId === currentUserId}
        />
      ) : (
        <span className="text-xs text-muted-foreground">Unassigned</span>
      )
    }
    if (statusEditable && status) {
      return (
        <Cell>
          <Select
            items={statusItems}
            value={status}
            onValueChange={(value) => value && value !== status && onSetStatus(task, value as TaskStatusValue, "MENU")}
          >
            {/* The same pill as the read-only chip — stage hue, dot, "<status> · <turn>" — that opens the menu. */}
            <SelectTrigger
              data-stage={chipStyle.column ?? "none"}
              aria-label={`Status: ${statusChipText(task.status, turn)}`}
              className={cn("h-7 w-full min-w-0 justify-start gap-1.5 px-2 text-xs", chipStyle.tone)}
            >
              {chipStyle.dot && <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", chipStyle.dot)} />}
              <span className="min-w-0 flex-1 truncate text-left">{statusChipText(task.status, turn)}</span>
            </SelectTrigger>
            <SelectContent>
              {statusItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Cell>
      )
    }
    if (!statusLockReason) {
      return (
        <span className="flex min-w-0">
          <StatusChip status={task.status} turn={turn} />
        </span>
      )
    }
    return (
      <span data-slot="status-locked" className="flex min-w-0 items-center gap-1">
        {/* The chip keeps the reason as its description; the lock after it shows it (CO-14). */}
        <span className="flex min-w-0" aria-describedby={statusLockId}>
          <StatusChip status={task.status} turn={turn} />
        </span>
        <StatusLockTip reason={statusLockReason} descriptionId={statusLockId} />
        <span id={statusLockId} hidden>
          {statusLockReason}
        </span>
      </span>
    )
  }

  // The row's menu, as a right-click menu on the row and as its "⋯" button (touch, and anyone who doesn't right-click).
  const menuActions: TaskMenuAction[] = [
    { id: "open", label: "Open", icon: <ExternalLink />, onSelect: () => onOpen(task.id) },
    ...(guided.start && onStart
      ? [{ id: "start", label: "Start", icon: <Play aria-hidden="true" />, onSelect: () => onStart(task) }]
      : []),
    ...(guided.submit && onSubmit
      ? [{
          id: "submit",
          label: "Submit for review",
          icon: <Send aria-hidden="true" />,
          // Nothing uploaded yet: the task view has the form to submit a link instead. A Document task submits from its
          // own review screen, which saves the draft as a version first.
          onSelect: () => (summary?.latestVersion && task.kind !== "DOCUMENT" ? onSubmit(task) : onOpen(task.id)),
        }]
      : []),
    ...(canManage
      ? [
          { id: "rename", label: "Rename", icon: <Pencil />, onSelect: startRename, takesFocus: true },
          ...(onPickRawFiles
            ? [{ id: "raw-files", label: "Choose raw files", icon: <FolderOpen aria-hidden="true" />, onSelect: () => onPickRawFiles(task) }]
            : []),
          ...(onSetRawFootage
            ? [{
                id: "raw-link",
                label: task.rawFootageUrl ? "Change raw footage link" : "Add raw footage link",
                icon: <Link2 />,
                // The cell's link form takes the focus; handing it back to "⋯" would close the form again.
                takesFocus: true,
                onSelect: () =>
                  document.querySelector<HTMLButtonElement>(`[data-task-row="${task.id}"] button[aria-label="Edit Raw footage"]`)?.click(),
              }]
            : []),
          // The row's `canManage` is its folder's "may create tasks here" — the same check as New Task.
          ...(onDuplicate
            ? [{ id: "duplicate", label: "Duplicate…", icon: <Copy aria-hidden="true" />, onSelect: () => onDuplicate(task) }]
            : []),
          { id: "cancel", label: "Cancel task", icon: <Trash2 />, onSelect: () => onCancel(task), destructive: true },
        ]
      : []),
  ]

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
    {/* The thumbnail is the way in — the name beside it renames. */}
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={() => onOpen(task.id)}
      aria-label="Open task"
      title="Open task"
      className="relative shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <TaskPoster type={task.type} kind={task.kind} summary={summary} className="h-8 w-12 rounded-md" />
      {(unreadComments[task.id] ?? 0) > 0 && (
        <span className="absolute -top-1.5 -left-1.5">
          <CommentUnreadBadge count={unreadComments[task.id]} />
        </span>
      )}
    </button>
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
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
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
          {/* The server's flag (status Overdue, or past due while C3 is on) — never worked out from the date here.
              Default size: "Overdue" is a status, so it keeps the 12 px floor. */}
          <TaskOverdueBadge overdue={task.overdue} status={task.status} />
        </span>
      )}
      <p
        id={editing ? `rename-hint-${task.id}` : undefined}
        role={error ? "alert" : undefined}
        className={cn("truncate text-xs", error ? "text-destructive" : "text-muted-foreground")}
      >
        {error ?? (saving ? "Saving…" : editing ? "Enter to save · Esc to cancel" : subtitle)}
      </p>
      {/* Phones: the Status and Deadline columns sit off to the side, so the row says both under the title. */}
      <div data-slot="task-phone-line" className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:hidden">
        <StatusChip status={task.status} turn={turn} className={WRAPPING_STATUS_CHIP} />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{dueText(task)}</span>
      </div>
    </div>
    {/* D10: the fields that aren't columns, in a side panel. Shown on row hover or focus (always on touch widths). */}
    <TaskDetailsButton
      taskId={task.id}
      workspaceId={task.workspaceId || workspaceId || ""}
      title={task.title}
      context={{ canManage, canViewMoney, members, currentUserId }}
      shownElsewhere={shownColumns}
      place={detailsPlace}
      className="shrink-0 md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:focus-visible:opacity-100 md:data-[popup-open]:opacity-100"
    />
    {/* The row's menu without a right-click: shown like Details (always on touch widths). */}
    <TaskMoreMenu
      title={task.title}
      actions={menuActions}
      className="-ml-2 shrink-0 md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:focus-visible:opacity-100 md:data-[popup-open]:opacity-100"
    />
  </div>
  )

  // The row itself does nothing on click: its controls each do one thing (thumbnail opens, name renames, cells
  // edit), so a click meant for a cell's menu can never also open the task behind it. Pressed and moved from anywhere
  // but the thumbnail, it drags to another stage (the KanbanItem around it).
  const row = (
    <div
      data-task-row={task.id}
      style={{ gridTemplateColumns: layout.gridTemplateColumns }}
      className={cn(
        "group/row grid items-stretch overflow-hidden rounded-lg border border-border bg-card transition-colors hover:bg-accent/40",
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
              "flex h-full min-w-0 items-center border-r border-border/60 py-1.5 last:border-r-0",
              // Furniture and the spacer are narrow; they take the header's tighter padding so the
              // checkbox sits centred in its 36px track instead of being squeezed out of it.
              spec.fixed || spec.spacer ? "px-2" : "px-3",
              (spec.fixed || spec.align === "center") && "justify-center",
              spec.align === "right" && "justify-end"
            )}
          >
            {spec.spacer ? null : spec.id === "select" ? (
              <Cell>
                <Checkbox aria-label={`Select ${task.title}`} checked={isSelected} disabled={!canManage} onCheckedChange={toggleSelected} />
              </Cell>
            ) : spec.id === "task" ? (
              taskCell
            ) : custom && ((customWorkspaces?.has(custom.id) && !customWorkspaces.get(custom.id)!.has(task.workspaceId || workspaceId || "")) || (custom.clientId !== task.clientId && custom.clientId !== placeOf?.(task).brand?.id)) ? (
              <span className="text-xs text-muted-foreground">—</span>
            ) : custom ? (
              <Cell>
                <TaskColumnCell
                  column={custom}
                  value={customValues.get(task.id)?.get(custom.id) ?? null}
                  canManage={canManage && !!onSetColumnValue}
                  onSave={async next => {
                    const failure = await editTaskSelection(pricingTargets.filter(t => (t.workspaceId || workspaceId) === (task.workspaceId || workspaceId) && (custom.clientId === t.clientId || custom.clientId === placeOf?.(t).brand?.id)), async t => {
                      const error = await onSetColumnValue?.(t, custom, next)
                      if (error) throw new Error(error.message)
                    }, onReloadTasks)
                    return failure ? { message: failure } : null
                  }}
                  onPickRawFiles={(link) => onPickRawFiles?.(task, custom.id, link)}
                  workspaceId={task.workspaceId || workspaceId}
                  onReload={onReloadTasks}
                />
              </Cell>
            ) : (
              renderColumn(spec.id as ListColumn)
            )}
          </div>
        )
      })}
    </div>
  )

  const menu = <TaskContextMenu actions={menuActions}>{row}</TaskContextMenu>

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
                    className="shrink-0 rounded bg-amber-500/10 px-1.5 py-0.5 text-xs text-amber-800 dark:text-amber-300"
                    title="The output's name is only a label; this is the frame size measured from its file."
                  >
                    Named {named}, file is {aspect}
                  </span>
                )}
                {decision.note && <span className="shrink-0 text-xs text-muted-foreground">{decision.note}</span>}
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
      return { label: "Client approved", tone: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" }
    }
    if (output.reviewState === "CHANGES_REQUESTED") {
      return { label: "Changes requested", tone: "bg-amber-500/10 text-amber-800 dark:text-amber-300" }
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
    ? { label: "Approved internally", tone: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" }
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
