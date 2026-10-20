import type { TaskColumnView } from "@/lib/api"
import type { ResourceSlot } from "@/lib/api/task-resources"
import { hasTaskProperty, TASK_PROPERTY_LABELS } from "@/lib/task-properties"

/**
 * Owner decision D10 (2026-10-21): the list's default columns for Owner, Supervisor and Editor, in display order.
 * The Details panel never repeats one of them. Ids are the list's column ids (`ListColumn` in project-task-list.tsx;
 * "due" is Deadline), except "task" (always shown, never an optional column) and "openFeedback", which the list calls
 * "revisions" (task-list-defaults.test.ts maps it). The panel has no field for either, so neither id can hide one.
 */
export const D10_DEFAULT_COLUMNS = [
  "task", "status", "due", "project", "openFeedback", "chat", "assignee", "manager", "pricing", "period",
] as const

/**
 * What the task's own view already shows (PLAN §7.1). The task header's Details button passes this as
 * `shownElsewhere`: of these, only `notes` (the Instructions tab) is not a D10 default anyway.
 */
export const TASK_VIEW_SHOWN_FIELDS = ["status", "due", "brand", "project", "assignee", "manager", "notes"] as const

export type DetailSection = "properties" | "resources" | "notes" | "custom"

export const DETAIL_SECTIONS: readonly { id: DetailSection; title: string }[] = [
  { id: "properties", title: "Properties" },
  { id: "resources", title: "Resources" },
  { id: "notes", title: "Notes" },
  { id: "custom", title: "Custom fields" },
]

/** The list's resource columns and their slots — the same map as `RESOURCE_COLUMNS` in task-property-cell.tsx. */
export const RESOURCE_DETAIL_SLOTS = {
  raw: "RAW_FOOTAGE", brolls: "BROLLS", collect: "COLLECT_FILES", submission: "SUBMISSION_FOLDER",
  references: "REFERENCES", script: "SCRIPT",
} as const satisfies Record<string, ResourceSlot>

export type ResourceDetailKey = keyof typeof RESOURCE_DETAIL_SLOTS
export type DetailKey = "type" | "tags" | "subfolder" | ResourceDetailKey | "delivery" | "notes" | `custom:${string}`

export interface DetailField {
  /** The list's column id (or `custom:<columnId>`), so an opener can say it's already on screen. */
  key: DetailKey
  label: string
  section: DetailSection
  hasValue: boolean
  /** The task's property set includes it (a legacy null set includes everything). */
  belongs: boolean
  /** A manager can fill it from the panel while it's empty. Sub project and the legacy Script slot can't be. */
  fillable: boolean
  /** Custom fields only: the column and its stored value. */
  column?: TaskColumnView
  value?: string | null
}

export interface DetailsSource {
  task: {
    type?: string | null
    propertySet?: string[] | null
    resourceItems?: readonly { slot: ResourceSlot }[] | null
    fileLink?: string | null
    notesEn?: string | null
    notesVi?: string | null
  }
  /** Every tag on the task (`getTaskTags`). */
  tags: readonly unknown[]
  /** The sub project (project subfolder) the task is filed in, when known. */
  subfolder?: string | null
  /** Custom columns of the task's project, then of its brand. */
  columns?: readonly TaskColumnView[]
  /** columnId → this task's stored value. */
  values?: ReadonlyMap<string, string>
}

const RESOURCE_PROPERTY: Record<ResourceDetailKey, string> = {
  raw: "RAW_FOOTAGE", brolls: "BROLLS", collect: "COLLECT_FILES", submission: "SUBMISSION_FOLDER",
  references: "REFERENCES",
  // The legacy Script slot rides on References (as TaskPropertiesPanel shows it).
  script: "REFERENCES",
}

const RESOURCE_LABELS: Record<ResourceDetailKey, string> = {
  raw: TASK_PROPERTY_LABELS.RAW_FOOTAGE, brolls: TASK_PROPERTY_LABELS.BROLLS, collect: TASK_PROPERTY_LABELS.COLLECT_FILES,
  submission: TASK_PROPERTY_LABELS.SUBMISSION_FOLDER, references: TASK_PROPERTY_LABELS.REFERENCES, script: "Script",
}

export const customDetailKey = (columnId: string): `custom:${string}` => `custom:${columnId}`

/** Notes are rich text: an emptied editor still leaves `<p><br></p>` behind, which is no note. */
export function notesHaveText(html: string | null | undefined): boolean {
  return (html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").trim() !== ""
}

/** A custom column's value counts when it says something; an unticked checkbox says nothing. */
export function customValueIsSet(column: Pick<TaskColumnView, "type">, value: string | null | undefined): boolean {
  if (value == null) return false
  return column.type === "CHECKBOX" ? value === "true" : value.trim() !== ""
}

/** Every field the panel knows for this task, in display order — valued or not. */
export function detailFields(source: DetailsSource): DetailField[] {
  const { task } = source
  const items = task.resourceItems ?? []
  const count = (slot: ResourceSlot) => items.filter((item) => item.slot === slot).length
  const fields: DetailField[] = [
    {
      key: "type", label: TASK_PROPERTY_LABELS.TASK_TYPE, section: "properties", hasValue: (task.type ?? "").trim() !== "",
      belongs: hasTaskProperty(task, "TASK_TYPE"), fillable: true,
    },
    {
      key: "tags", label: TASK_PROPERTY_LABELS.TAGS, section: "properties", hasValue: source.tags.length > 0,
      belongs: hasTaskProperty(task, "TAGS"), fillable: true,
    },
    {
      key: "subfolder", label: "Sub project", section: "properties", hasValue: (source.subfolder ?? "").trim() !== "",
      belongs: true, fillable: false,
    },
  ]
  for (const key of Object.keys(RESOURCE_DETAIL_SLOTS) as ResourceDetailKey[]) {
    fields.push({
      key, label: RESOURCE_LABELS[key], section: "resources", hasValue: count(RESOURCE_DETAIL_SLOTS[key]) > 0,
      belongs: hasTaskProperty(task, RESOURCE_PROPERTY[key]), fillable: key !== "script",
    })
  }
  fields.push(
    {
      key: "delivery", label: "Delivery folder", section: "resources", hasValue: (task.fileLink ?? "").trim() !== "",
      belongs: true, fillable: true,
    },
    {
      key: "notes", label: "Notes", section: "notes", hasValue: notesHaveText(task.notesEn || task.notesVi),
      belongs: true, fillable: true,
    },
  )
  for (const column of source.columns ?? []) {
    const value = source.values?.get(column.id) ?? null
    fields.push({
      key: customDetailKey(column.id), label: column.name, section: "custom", hasValue: customValueIsSet(column, value),
      belongs: hasTaskProperty(task, `col:${column.id}`), fillable: true, column, value,
    })
  }
  return fields
}

export interface DetailViewer {
  canManage: boolean
}

/**
 * The list's own edit rules (project-task-list.tsx: property cells and custom columns take `canManage`). Sub project
 * is read-only there too. Pricing would be `canManage && canViewMoney`, but Pricing is a D10 column and never reaches
 * the panel.
 */
export function canEditDetail(field: Pick<DetailField, "key">, viewer: DetailViewer): boolean {
  return field.key !== "subfolder" && viewer.canManage
}

export type DetailPlacement = ReadonlyMap<string, "shown" | "empty">

export interface DetailArrangement {
  /** Fields with a value (or that had one when the panel loaded). */
  shown: DetailField[]
  /** Managers only: empty fields that belong to the task and can be filled here. */
  empty: DetailField[]
  placement: DetailPlacement
}

/**
 * Which fields the panel lists, and where. Never a D10 default, never a key the opener already shows. A field keeps
 * the place it got when the panel loaded (`previous`), so filling an empty field — or emptying a valued one — does
 * not move it while the panel is open. Pass `previous = null` to place everything afresh (on open and on Retry).
 */
export function arrangeDetailFields(
  fields: readonly DetailField[],
  options: { shownElsewhere?: readonly string[]; canManage: boolean },
  previous: DetailPlacement | null = null,
): DetailArrangement {
  const hidden = new Set<string>([...D10_DEFAULT_COLUMNS, ...(options.shownElsewhere ?? [])])
  const candidates = fields.filter((field) => !hidden.has(field.key))
  const valued = candidates.filter((field) => field.hasValue)
  const fillable = options.canManage
    ? candidates.filter((field) => !field.hasValue && field.belongs && field.fillable)
    : []
  const placement = new Map(previous ?? [])
  for (const field of valued) if (!placement.has(field.key)) placement.set(field.key, "shown")
  for (const field of fillable) if (!placement.has(field.key)) placement.set(field.key, "empty")
  const listed = new Set([...valued, ...fillable].map((field) => field.key))
  // A field that lost its value stays where it was for a manager (still fillable); otherwise it leaves the list.
  for (const field of candidates) {
    if (placement.has(field.key) && !listed.has(field.key) && options.canManage && field.fillable) listed.add(field.key)
  }
  return {
    shown: candidates.filter((field) => listed.has(field.key) && placement.get(field.key) === "shown"),
    empty: candidates.filter((field) => listed.has(field.key) && placement.get(field.key) === "empty"),
    placement,
  }
}

/** Sections in display order, each with its fields; sections with no field are left out. */
export function groupDetailFields(fields: readonly DetailField[]) {
  return DETAIL_SECTIONS.map((section) => ({ ...section, fields: fields.filter((field) => field.section === section.id) }))
    .filter((section) => section.fields.length > 0)
}

/** "Board · Brand › Project" — the panel's meta line. A task filed straight on a brand has the brand as its project. */
export function detailsMeta(place: {
  board?: string | null
  brand?: { name: string } | null
  project?: { name: string } | null
}): string {
  const where = place.brand && place.project ? `${place.brand.name} › ${place.project.name}` : place.brand?.name ?? place.project?.name
  return [place.board, where].filter((part): part is string => !!part && part.trim() !== "").join(" · ")
}

/** Only addresses a browser follows become an "Open" link. */
export function followableUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null
  } catch {
    return null
  }
}
