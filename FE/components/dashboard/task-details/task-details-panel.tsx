"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronRight, ExternalLink, X } from "lucide-react"

import { ApiError } from "@/lib/api"
import type { TagCategoryResponse, TaskColumnView, TaskListItemResponse, TaskResponse } from "@/lib/api"
import { getTask, getTaskColumns, setTaskColumnValue } from "@/lib/api/tasks"
import { getTaskTags } from "@/lib/api/tags"
import { getTaskResources, removeTaskResource, type ResourceInput, type TaskResourceItem } from "@/lib/api/task-resources"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { taskPlace, useClientTree } from "@/lib/hooks/use-client-tree"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { notifyTasksChanged } from "@/lib/task-events"
import { appendTaskResource, editTaskSelection, sameResource } from "@/lib/task-table-edit"
import type { CellSaveFailure } from "@/components/dashboard/project/footage-cell"
import RawFilesPicker from "@/components/dashboard/project/raw-files-picker"
import TaskColumnCell from "@/components/dashboard/project/task-column-cell"
import TaskPropertyCell, { type PropertyColumn } from "@/components/dashboard/project/task-property-cell"
import ResourceSlotEditor from "@/components/dashboard/task-resources/resource-slot-editor"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { HelpTip } from "@/components/ui/help-tip"
import { SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import StartTaskGate from "@/components/dashboard/task-view/start-task-gate"
import {
  arrangeDetailFields,
  canEditDetail,
  detailFields,
  detailsMeta,
  followableUrl,
  groupDetailFields,
  RESOURCE_DETAIL_SLOTS,
  type DetailField,
  type DetailPlacement,
  type ResourceDetailKey,
} from "./task-details-fields"

/** What the opener knows about the viewer — the same facts the list row uses (TaskRowContext). */
export interface TaskDetailsContext {
  /** Board manager for this task's board (the list's `canManage`). */
  canManage: boolean
  /** VIEW_MONEY on this board. The panel shows no money (Pricing is a D10 column); kept for the contract. */
  canViewMoney: boolean
  members: WorkspaceMemberRow[]
  currentUserId?: string | null
}

/** Where the task sits, when the opener already knows it (a Global View row comes from another board's tree). */
export interface TaskDetailsPlace {
  board?: string | null
  brand?: { id: number; name: string } | null
  /** The campaign under the brand; null for a task filed straight on a brand. */
  project?: { id: number; name: string } | null
  subfolder?: string | null
}

export interface TaskDetailsPanelProps {
  taskId: string
  workspaceId: string
  title: string
  context: TaskDetailsContext
  /** Keys already visible where the button sits (row columns, `custom:<id>`, or TASK_VIEW_SHOWN_FIELDS). */
  shownElsewhere?: readonly string[]
  variant?: "row" | "header"
  onTaskSaved?: (task: TaskResponse) => void
  place?: TaskDetailsPlace
}

interface DetailsData {
  task: TaskResponse
  tags: TagCategoryResponse[]
  columns: TaskColumnView[]
  /** columnId → this task's value. */
  values: Map<string, string>
}

type Result = { attempt: number; data: DetailsData; refreshError: string | null } | { attempt: number; error: string }

const LOAD_FAILED = "Couldn't load the details."
const REFRESH_FAILED = "Couldn't refresh the details."

/**
 * D10 — the Notion-style Details sheet: the task's fields that aren't in the list's columns, only those with a value,
 * each edited (or read) with the list's own editor and the list's own rule. Rendered inside the button's `<Sheet>`;
 * its body (and every request) exists only while the sheet is open.
 *
 * Start gate: a task the server sent locked (`contentLocked`) shows the Start panel instead of its fields — from a list
 * row, a board card or anywhere else the button sits. After Start the panel reads the task again.
 */
export function TaskDetailsPanel(props: TaskDetailsPanelProps) {
  return (
    <SheetContent showCloseButton={false} className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md">
      <DetailsBody {...props} />
    </SheetContent>
  )
}

/** The list's row shape, for the list's editors. Money never travels into the panel's editors. Exported for its test. */
export function toListItem(task: TaskResponse, tags: TagCategoryResponse[]): TaskListItemResponse {
  return {
    id: task.id, title: task.title, status: task.status, type: task.type, kind: task.kind, deadline: task.deadline,
    // V103: how the deadline was set travels too, so the list editors read it in the viewer's zone (absent before V103).
    deadlineAllDay: task.deadlineAllDay, deadlineTimeZone: task.deadlineTimeZone, deadlineDate: task.deadlineDate,
    assigneeId: task.assigneeId, managerId: task.managerId ?? null, clientId: task.clientId,
    // D13: the removed-member marker travels with the people (absent from an older server, as before).
    assigneeRemoved: task.assigneeRemoved, assigneeRemovedFrom: task.assigneeRemovedFrom, assigneeRemovedName: task.assigneeRemovedName,
    managerRemoved: task.managerRemoved, managerRemovedFrom: task.managerRemovedFrom, managerRemovedName: task.managerRemovedName,
    projectFolderId: task.projectFolderId ?? null, workspaceId: task.workspaceId, payrollPeriodId: task.payrollPeriodId,
    payrollPeriodName: null, jobPriceUSD: null, profitVND: null, wageVND: null, clientCurrency: task.clientCurrency,
    clientPrice: null, exchangeRate: null, editorCurrency: task.editorCurrency, editorAmount: null,
    isArchived: task.isArchived, version: task.version, rawFootageUrl: null, createdAt: task.createdAt,
    updatedAt: task.updatedAt, notesEn: task.notesEn, notesVi: task.notesVi, fileLink: task.fileLink,
    resourceItems: task.resourceItems, tags, propertySet: task.propertySet, propertySetOrigin: task.propertySetOrigin,
  }
}

interface LatestProps {
  brandOf: (clientId: number | null) => number | null
  placeOf: (task: Pick<TaskResponse, "clientId" | "projectFolderId"> | null) => TaskDetailsPlace | null
  shownElsewhere?: readonly string[]
  canManage: boolean
  onTaskSaved?: (task: TaskResponse) => void
}

function placeFields(data: DetailsData, previous: DetailPlacement | null, props: LatestProps): DetailPlacement {
  const fields = detailFields({
    task: data.task, tags: data.tags, subfolder: props.placeOf(data.task)?.subfolder, columns: data.columns, values: data.values,
  })
  return arrangeDetailFields(fields, { shownElsewhere: props.shownElsewhere, canManage: props.canManage }, previous).placement
}

async function fetchDetails(taskId: string, workspaceId: string, brandOf: (clientId: number | null) => number | null) {
  const { data: task } = await getTask(taskId)
  // Start gate: a locked task has no properties to read yet (its tags would answer 1550) — the panel shows Start.
  if (task.contentLocked) return { task, tags: [], columns: [], values: new Map() } satisfies DetailsData
  const ws = task.workspaceId || workspaceId
  // Brand columns apply to every project under the brand, as in the list.
  const clientIds = [...new Set([task.clientId, brandOf(task.clientId)].filter((id): id is number => id != null))]
  const [tags, ...columnSets] = await Promise.all([getTaskTags(task.id), ...clientIds.map((id) => getTaskColumns(ws, id))])
  const values = new Map<string, string>()
  for (const set of columnSets) for (const value of set.data.values) if (value.taskId === task.id) values.set(value.columnId, value.value)
  return { task, tags: tags.data, columns: columnSets.flatMap((set) => set.data.columns), values } satisfies DetailsData
}

function DetailsBody({ taskId, workspaceId, title, context, shownElsewhere, variant = "row", onTaskSaved, place }: TaskDetailsPanelProps) {
  const { byId, foldersByClient, loading: treeLoading } = useClientTree()
  const { workspaces } = useActiveWorkspace()
  // Without the opener's place, the task's brand (and so the brand's custom columns) comes from the project tree:
  // read the details once it has loaded, or a panel opened early would miss the brand's columns until reopened.
  const waitForTree = !place && treeLoading === true
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [placement, setPlacement] = useState<DetailPlacement | null>(null)
  const [pickerColumn, setPickerColumn] = useState<{ column: TaskColumnView; link?: { folderId: string; assetId: string | null; label: string } } | null>(null)
  const mounted = useRef(true)
  const sequence = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  // The opener's place wins; otherwise the tree this panel was opened in (the overlay has the task's own board).
  const placeOf = (task: Pick<TaskResponse, "clientId" | "projectFolderId"> | null) =>
    place ?? (task ? taskPlace(byId, foldersByClient, task.clientId, task.projectFolderId ?? null) : null)
  const brandOf = (clientId: number | null) => {
    if (place) return place.project && place.brand ? place.brand.id : null
    const node = clientId == null ? undefined : byId.get(clientId)
    return node?.parentId ?? null
  }
  // Async work (the first load, the re-read after a save) reads the props of the latest render through this ref.
  const latest = useRef<LatestProps>({ brandOf, placeOf, shownElsewhere, canManage: context.canManage, onTaskSaved })
  useEffect(() => {
    latest.current = { brandOf, placeOf, shownElsewhere, canManage: context.canManage, onTaskSaved }
  })

  useEffect(() => {
    mounted.current = true
    let cancelled = false
    if (!waitForTree) {
      const run = ++sequence.current
      fetchDetails(taskId, workspaceId, latest.current.brandOf)
        .then((data) => {
          if (cancelled || run !== sequence.current) return
          // Opening (or Retry) places every field afresh.
          setPlacement(placeFields(data, null, latest.current))
          setResult({ attempt, data, refreshError: null })
        })
        .catch((error: unknown) => {
          if (!cancelled && run === sequence.current) setResult({ attempt, error: apiErrorMessage(error, LOAD_FAILED) })
        })
    }
    return () => {
      cancelled = true
      mounted.current = false
    }
  }, [taskId, workspaceId, attempt, waitForTree])

  /** After a write: tell the lists, re-read quietly (no skeleton), and hand the task back to the opener. */
  async function afterWrite() {
    notifyTasksChanged()
    const run = ++sequence.current
    try {
      const data = await fetchDetails(taskId, workspaceId, latest.current.brandOf)
      if (!mounted.current || run !== sequence.current) return
      // Fields keep their places while the panel is open; only new ones (a new custom column) get one.
      setPlacement((previous) => placeFields(data, previous, latest.current))
      setResult({ attempt, data, refreshError: null })
      latest.current.onTaskSaved?.(data.task)
    } catch {
      if (!mounted.current || run !== sequence.current) return
      setResult((current) => (current && "data" in current ? { ...current, refreshError: REFRESH_FAILED } : current))
    }
  }

  const loaded = result && result.attempt === attempt ? result : null
  const data = loaded && "data" in loaded ? loaded.data : null
  const task = data?.task ?? null
  const where = placeOf(task)
  const board = place?.board ?? workspaces.find((folder) => folder.id === (task?.workspaceId ?? workspaceId))?.name ?? null
  const meta = detailsMeta({ board, brand: where?.brand, project: where?.project })
  const canManage = context.canManage
  // Set once the fields are arranged: the tip names "Empty fields" only when that list is on screen.
  let emptyListed = false

  // For Storage pickers: the task's own node is the "project"; its parent brand only when it is a campaign.
  const pickerProject = where?.project ?? where?.brand ?? null
  const pickerBrand = where?.project ? where?.brand ?? null : null

  function resourceWrite(action: () => Promise<string | null>) {
    // One write at a time, as the list's cell does, so a later re-read can't be overtaken by an earlier one.
    const run = queue.current.catch(() => {}).then(async () => {
      const failure = await action()
      if (failure) throw new Error(failure)
    })
    queue.current = run
    return run
  }

  async function saveColumn(column: TaskColumnView, value: string): Promise<CellSaveFailure | null> {
    if (!task) return { message: "This task isn't loaded yet." }
    try {
      await setTaskColumnValue(task.id, column.id, value)
    } catch (err) {
      return { message: err instanceof ApiError ? err.message : "Couldn't save the value." }
    }
    await afterWrite()
    return null
  }

  function renderField(field: DetailField, listItem: TaskListItemResponse, current: DetailsData) {
    const editable = canEditDetail(field, { canManage })
    if (field.key === "subfolder") {
      // Read-only, styled like the reused cells' values beside it.
      return <Row key={field.key} label={field.label}><span className="block truncate px-1.5 py-1 text-xs text-foreground">{where?.subfolder || "—"}</span></Row>
    }
    if (field.section === "resources" && field.key !== "delivery") {
      const slot = RESOURCE_DETAIL_SLOTS[field.key as ResourceDetailKey]
      const items = (current.task.resourceItems ?? []).filter((item) => item.slot === slot)
      return (
        <ResourceSlotEditor
          key={field.key}
          slot={slot}
          label={field.label}
          items={items}
          workspaceId={current.task.workspaceId || workspaceId}
          taskId={current.task.id}
          canEdit={editable}
          project={pickerProject}
          brand={pickerBrand}
          onAdd={(item: ResourceInput) => resourceWrite(() => appendTaskResource([listItem], item, afterWrite))}
          onRemove={(index) => {
            const target: TaskResourceItem | undefined = items[index]
            if (!target) return Promise.resolve()
            return resourceWrite(() => editTaskSelection([listItem], async (row) => {
              const stored = (await getTaskResources(row.id)).data
              for (const item of stored.filter((candidate) => sameResource(candidate, target))) await removeTaskResource(row.id, item.id)
            }, afterWrite))
          }}
        />
      )
    }
    if (field.column) {
      const column = field.column
      return (
        <Row key={field.key} label={field.label}>
          {/* Escape in the cell's own text field cancels that edit, not the whole panel. */}
          <div onKeyDown={(event) => { if (event.key === "Escape" && (event.target as HTMLElement).tagName === "INPUT") event.stopPropagation() }}>
            <TaskColumnCell
              column={column}
              value={current.values.get(column.id) ?? null}
              canManage={editable}
              onSave={(value) => saveColumn(column, value)}
              onPickRawFiles={(link) => { if (pickerProject) setPickerColumn({ column, link }) }}
              workspaceId={current.task.workspaceId || workspaceId}
              onReload={() => void afterWrite()}
            />
          </div>
        </Row>
      )
    }
    const cell = (
      <TaskPropertyCell
        column={field.key as PropertyColumn}
        label={field.label}
        task={listItem}
        targets={[listItem]}
        members={context.members}
        canEdit={editable}
        onReload={afterWrite}
        project={pickerProject}
        brand={pickerBrand}
        display={field.key === "notes" ? "block" : "cell"}
      />
    )
    if (field.key === "notes") return <div key={field.key} className="min-w-0">{cell}</div>
    const href = field.key === "delivery" ? followableUrl(current.task.fileLink) : null
    return (
      <Row key={field.key} label={field.label}>
        <span className="flex min-w-0 items-center gap-1">
          <span className="min-w-0 flex-1">{cell}</span>
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${field.label}`}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring outline-none"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          )}
        </span>
      </Row>
    )
  }

  /**
   * Label/value rows and full-width blocks (resource cards, notes). In a section the blocks lead (Resources: the slot
   * cards, then Delivery folder); in the flat Empty fields list the short rows lead.
   */
  function renderFields(fields: DetailField[], listItem: TaskListItemResponse, current: DetailsData, blocksFirst: boolean) {
    const rows = fields.filter((field) => isRow(field))
    const blocks = fields.filter((field) => !isRow(field))
    const rowList = rows.length > 0 && <dl key="rows" className="flex flex-col gap-1.5">{rows.map((field) => renderField(field, listItem, current))}</dl>
    const blockList = blocks.length > 0 && <div key="blocks" className="flex flex-col gap-2">{blocks.map((field) => renderField(field, listItem, current))}</div>
    return blocksFirst ? [blockList, rowList] : [rowList, blockList]
  }

  function renderSections(fields: DetailField[], listItem: TaskListItemResponse, current: DetailsData, idPrefix: string) {
    return groupDetailFields(fields).map((section) => {
      const headingId = `${idPrefix}-${section.id}`
      return (
        <section key={section.id} aria-labelledby={headingId} className="flex flex-col gap-2">
          <h3 id={headingId} className="font-heading text-sm font-semibold text-foreground">{section.title}</h3>
          {renderFields(section.fields, listItem, current, true)}
        </section>
      )
    })
  }

  let body: React.ReactNode
  if (!loaded) {
    body = (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p role="status" className="sr-only">Loading details…</p>
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="grid grid-cols-[minmax(5.5rem,8rem)_minmax(0,1fr)] gap-3">
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
          </div>
        ))}
      </div>
    )
  } else if ("data" in loaded && loaded.data.task.contentLocked) {
    const locked = loaded.data.task
    body = (
      <StartTaskGate
        task={locked}
        members={context.members}
        currentUserId={context.currentUserId ?? null}
        projectName={
          where?.brand ? (where.project ? `${where.brand.name} › ${where.project.name}` : where.brand.name) : null
        }
        variant="panel"
        onStarted={(started) => {
          latest.current.onTaskSaved?.(started)
          setAttempt((value) => value + 1)
        }}
      />
    )
  } else if ("error" in loaded) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-foreground">{loaded.error}</p>
        <Button variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
      </div>
    )
  } else {
    const current = loaded.data
    const listItem = toListItem(current.task, current.tags)
    const fields = detailFields({ task: current.task, tags: current.tags, subfolder: where?.subfolder, columns: current.columns, values: current.values })
    const { shown, empty } = arrangeDetailFields(fields, { shownElsewhere, canManage }, placement)
    emptyListed = empty.length > 0
    body = (
      <div className="flex flex-col gap-5">
        {loaded.refreshError && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p role="alert" className="text-destructive">{loaded.refreshError}</p>
            <Button variant="outline" size="xs" onClick={() => void afterWrite()}>Retry</Button>
          </div>
        )}
        {shown.length > 0 ? renderSections(shown, listItem, current, `details-${current.task.id}`) : (
          <Empty className="flex-none p-4">
            <EmptyHeader>
              <EmptyTitle>No other details.</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
        {empty.length > 0 && (
          <details className="group rounded-lg border border-border">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
              Empty fields ({empty.length})
            </summary>
            <div className="flex flex-col gap-3 border-t border-border px-3 py-3">
              {renderFields(empty, listItem, current, false)}
            </div>
          </details>
        )}
      </div>
    )
  }

  const help = [
    "Details hold the fields that aren't in the list's columns.",
    emptyListed ? "Only fields with a value are listed. Empty fields lists the ones you can fill here." : "Only fields with a value are listed.",
  ]

  return (
    <>
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <SheetTitle className="truncate font-heading text-base font-semibold">{task?.title ?? title}</SheetTitle>
            <HelpTip topic="Details" content={help} />
          </div>
          {meta && <SheetDescription className="truncate text-xs text-muted-foreground">{meta}</SheetDescription>}
        </div>
        <SheetClose
          aria-label="Close details"
          className="shrink-0 rounded-md p-1.5 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" />
        </SheetClose>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4" data-variant={variant}>
        {body}
      </div>
      {pickerColumn && pickerProject && task && (
        <RawFilesPicker
          workspaceId={task.workspaceId || workspaceId}
          project={pickerProject}
          brand={pickerBrand}
          taskTitle={task.title}
          initialLink={pickerColumn.link ?? null}
          onClose={() => setPickerColumn(null)}
          onChoose={async (url) => {
            const failure = await saveColumn(pickerColumn.column, url)
            if (!failure) setPickerColumn(null)
            return failure?.message ?? null
          }}
        />
      )}
    </>
  )
}

/** Fields shown as a label/value row; resource slots are their own titled cards and notes fill the width. */
function isRow(field: DetailField) {
  return !(field.section === "resources" && field.key !== "delivery") && field.key !== "notes"
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(5.5rem,8rem)_minmax(0,1fr)] items-start gap-3">
      <dt className="pt-1 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}
