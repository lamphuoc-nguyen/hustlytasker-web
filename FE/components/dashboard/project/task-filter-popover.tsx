"use client"

import { useState } from "react"
import { ListFilter, RotateCcw } from "lucide-react"

import { PAYROLL_PERIOD_NONE } from "@/lib/api"
import type { ReviewMediaKind, TaskKind, TaskListItemResponse, TaskMediaSummaryResponse } from "@/lib/api"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { TASK_KIND_OPTIONS } from "@/components/dashboard/create-task/task-kinds"
import { PeriodStatusBadge } from "@/components/dashboard/payroll/period-select"
import { ToolbarCount } from "@/components/dashboard/task-toolbar"

/** The assignee filter's "nobody holds it" choice — the same token the task list endpoint takes. */
export const UNASSIGNED = "UNASSIGNED"

/** The period filter's "tasks without a period" choice — the task list endpoint's `periodId=none`. */
export const NO_PERIOD = PAYROLL_PERIOD_NONE

/**
 * VX-D27 — what the task list is narrowed to. Empty sets mean "any". Assignees, task kinds and the payroll period are
 * filtered by the server (right for a project of any size); the rest by the page, over the tasks and media it has
 * (see `matchesTaskFilters`).
 */
export interface TaskFilters {
  /** Member ids, plus UNASSIGNED. */
  assignees: Set<string>
  /** What the task's uploaded outputs are — a file property, unlike the task type. */
  mediaKinds: Set<ReviewMediaKind>
  kinds: Set<TaskKind>
  /** The task's `type` — Short form, Reel, Script… */
  formats: Set<string>
  /** Any output's frame: "16:9", "9:16", "1:1", "4:5", "4:3" or "other". */
  aspects: Set<string>
  /** The poster video's length bucket (see LENGTH_OPTIONS). */
  lengths: Set<string>
  /** The latest version: "1" … "4", or "5+". */
  versions: Set<string>
  /** When the task was made (see CREATED_OPTIONS). */
  created: Set<string>
  /**
   * Payroll period round C — one payroll period id, NO_PERIOD ("Tasks without a period"), or null = any period. One
   * value, as the task list endpoint takes one (`periodId`).
   */
  period: string | null
}

export const EMPTY_TASK_FILTERS: TaskFilters = {
  assignees: new Set(),
  mediaKinds: new Set(),
  kinds: new Set(),
  formats: new Set(),
  aspects: new Set(),
  lengths: new Set(),
  versions: new Set(),
  created: new Set(),
  period: null,
}

/**
 * The filters a workspace switch keeps: a payroll period and the people belong to one workspace — sent to another, they
 * match nothing and the list goes silently empty — so they start afresh. The rest (kinds, formats…) carry over.
 */
export function filtersForAnotherWorkspace(f: TaskFilters): TaskFilters {
  if (f.period === null && f.assignees.size === 0) return f
  return { ...f, period: null, assignees: new Set() }
}

export function taskFilterCount(f: TaskFilters) {
  return (
    f.assignees.size +
    f.mediaKinds.size +
    f.kinds.size +
    f.formats.size +
    f.aspects.size +
    f.lengths.size +
    f.versions.size +
    f.created.size +
    (f.period ? 1 : 0)
  )
}

/** Storage holds video and images only — no audio upload exists, and documents are a task type, not a file. */
const MEDIA_KIND_OPTIONS: { value: ReviewMediaKind; label: string }[] = [
  { value: "VIDEO", label: "Video" },
  { value: "IMAGE", label: "Image" },
]

const ASPECT_OPTIONS = [
  { value: "16:9", label: "16:9 (Standard)", ratio: 16 / 9 },
  { value: "9:16", label: "9:16 (Vertical)", ratio: 9 / 16 },
  { value: "1:1", label: "1:1 (Square)", ratio: 1 },
  { value: "4:5", label: "4:5 (Portrait)", ratio: 4 / 5 },
  { value: "4:3", label: "4:3", ratio: 4 / 3 },
  { value: "other", label: "Other", ratio: 0 },
]

const LENGTH_OPTIONS = [
  { value: "lt15", label: "Less than 15 sec", min: 0, max: 15 },
  { value: "15-30", label: "15–30 sec", min: 15, max: 30 },
  { value: "30-60", label: "30–60 sec", min: 30, max: 60 },
  { value: "60-90", label: "60–90 sec", min: 60, max: 90 },
  { value: "90-120", label: "90–120 sec", min: 90, max: 120 },
  { value: "120+", label: "120+ sec", min: 120, max: Infinity },
]

const VERSION_OPTIONS = ["1", "2", "3", "4", "5+"].map((v) => ({ value: v, label: v }))

const DAY_MS = 24 * 60 * 60 * 1000
const CREATED_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 3 months" },
  { value: "180d", label: "Last 6 months" },
]

function aspectOf(width: number | null | undefined, height: number | null | undefined) {
  if (!width || !height) return null
  const ratio = width / height
  return ASPECT_OPTIONS.find((o) => o.ratio > 0 && Math.abs(ratio - o.ratio) < 0.02)?.value ?? "other"
}

function createdIn(createdAt: string, bucket: string, now: number) {
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const at = new Date(createdAt).getTime()
  const today = startOfToday.getTime()
  if (bucket === "today") return at >= today
  if (bucket === "yesterday") return at >= today - DAY_MS && at < today
  const days = Number(bucket.replace("d", ""))
  return at >= today - (days - 1) * DAY_MS
}

/**
 * The page-side half of the filters (everything but assignees and task kinds, which the server applies): media type,
 * format, aspect ratio, length, version and creation date. Within a question any ticked answer matches; across
 * questions all must.
 */
export function matchesTaskFilters(
  task: TaskListItemResponse,
  media: TaskMediaSummaryResponse | undefined,
  f: TaskFilters,
  now: number
) {
  const outputs = media?.outputs ?? []
  if (f.formats.size > 0 && !f.formats.has(task.type)) return false
  if (f.mediaKinds.size > 0 && !outputs.some((o) => o.mediaKind && f.mediaKinds.has(o.mediaKind as ReviewMediaKind))) {
    return false
  }
  if (f.aspects.size > 0 && !outputs.some((o) => f.aspects.has(aspectOf(o.width, o.height) ?? ""))) return false
  if (f.lengths.size > 0) {
    const seconds = media?.durationMs != null ? media.durationMs / 1000 : null
    if (seconds == null) return false
    const bucket = LENGTH_OPTIONS.find((o) => seconds >= o.min && seconds < o.max)?.value
    if (!bucket || !f.lengths.has(bucket)) return false
  }
  if (f.versions.size > 0) {
    const v = media?.latestVersion
    if (!v) return false
    if (!f.versions.has(v >= 5 ? "5+" : String(v))) return false
  }
  if (f.created.size > 0 && ![...f.created].some((b) => createdIn(task.createdAt, b, now))) return false
  return true
}

function toggled<T>(set: Set<T>, value: T) {
  const next = new Set(set)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  return next
}

/**
 * "Filter tasks": one wide panel with a column per question, applied together with "Apply filters" (nothing
 * refetches while boxes are being ticked). Columns stack on a narrow screen and each scrolls on its own.
 */
export default function TaskFilterPopover({
  value,
  onApply,
  people,
  formats,
  showPeople = true,
  periodWorkspaceId,
}: {
  value: TaskFilters
  onApply: (next: TaskFilters) => void
  people: { id: string; name: string }[]
  /** The "Editor" column — off for an editor, whose list is only ever their own tasks. */
  showPeople?: boolean
  /** The formats present on this project's tasks. */
  formats: string[]
  /** The workspace whose payroll periods the "Period" column lists; absent = no Period column. */
  periodWorkspaceId?: string | null
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<TaskFilters>(value)
  const count = taskFilterCount(value)
  // Read when the panel opens (the shared, cached list — usually there already).
  const periodList = usePayrollPeriods(periodWorkspaceId, { enabled: open })

  // One choice, so radios: "Any period", "No period", then each period (newest first) with its status.
  function periodColumn() {
    const choices: { value: string | null; label: string; status?: string }[] = [
      { value: null, label: "Any period" },
      { value: NO_PERIOD, label: "No period" },
      ...periodList.periods.map((p) => ({ value: p.id, label: p.name, status: p.status })),
    ]
    return (
      <fieldset className="flex min-w-0 flex-col gap-1" aria-busy={periodList.loading || undefined}>
        <legend className="mb-1.5 text-xs font-semibold text-foreground">Period</legend>
        <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto pr-1">
          {choices.map((choice) => (
            <label
              key={choice.value ?? "any"}
              className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted"
            >
              <input
                type="radio"
                name="task-filter-period"
                className="size-3.5 shrink-0 cursor-pointer accent-primary"
                checked={draft.period === choice.value}
                onChange={() => setDraft({ ...draft, period: choice.value })}
              />
              <span className="truncate">{choice.label}</span>
              {choice.status && (
                <>
                  <span className="sr-only">, </span>
                  <PeriodStatusBadge status={choice.status} />
                </>
              )}
            </label>
          ))}
          {periodList.loading && <p className="px-1 py-1 text-xs text-muted-foreground">Loading periods...</p>}
          {periodList.loaded && periodList.periods.length === 0 && (
            <p className="px-1 py-1 text-xs text-muted-foreground">No periods yet</p>
          )}
          {periodList.error && !periodList.loaded && (
            <div className="flex flex-wrap items-center gap-1 px-1 py-1">
              <p role="alert" className="text-xs text-destructive">
                {periodList.error}
              </p>
              <Button type="button" variant="ghost" size="xs" className="gap-1" onClick={() => void periodList.refresh()}>
                <RotateCcw aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}
        </div>
      </fieldset>
    )
  }

  function column<T extends string>(
    title: string,
    anyLabel: string | null,
    options: { value: T; label: string }[],
    selected: Set<T>,
    set: (next: Set<T>) => void
  ) {
    return (
      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1.5 text-xs font-semibold text-foreground">{title}</legend>
        <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto pr-1">
          {anyLabel && (
            <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted">
              <Checkbox checked={selected.size === 0} onCheckedChange={() => set(new Set())} />
              {anyLabel}
            </label>
          )}
          {options.map((o) => (
            <label
              key={o.value}
              className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted"
            >
              <Checkbox checked={selected.has(o.value)} onCheckedChange={() => set(toggled(selected, o.value))} />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Reopening starts from what is applied, not from boxes ticked and abandoned last time.
        if (next) setDraft(value)
        setOpen(next)
      }}
    >
      <PopoverTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
        <ListFilter className="size-3.5" />
        Filter
        {count > 0 && <ToolbarCount count={count} />}
      </PopoverTrigger>
      {/* Fits the room under the button and scrolls inside, rather than flipping above it and losing its top. */}
      <PopoverContent
        align="start"
        collisionAvoidance={{ side: "none", align: "shift" }}
        className="max-h-[min(36rem,var(--available-height))] w-[min(52rem,calc(100vw-2rem))] gap-3 overflow-y-auto p-4"
      >
        <PopoverTitle className="text-sm font-semibold">Quick filters · tasks</PopoverTitle>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {showPeople &&
            column(
              "Editor",
              "Anyone",
              [{ value: UNASSIGNED, label: "None assigned" }, ...people.map((p) => ({ value: p.id, label: p.name }))],
              draft.assignees,
              (assignees) => setDraft({ ...draft, assignees })
            )}
          {column("File type", "Any", MEDIA_KIND_OPTIONS, draft.mediaKinds, (mediaKinds) =>
            setDraft({ ...draft, mediaKinds })
          )}
          {column(
            "Task type",
            "Any",
            TASK_KIND_OPTIONS.map((o) => ({ value: o.kind, label: o.label })),
            draft.kinds,
            (kinds) => setDraft({ ...draft, kinds })
          )}
          {formats.length > 0 &&
            column(
              "Format",
              "Any",
              formats.map((f) => ({ value: f, label: f })),
              draft.formats,
              (next) => setDraft({ ...draft, formats: next })
            )}
          {column("Aspect ratio", "Any", ASPECT_OPTIONS, draft.aspects, (aspects) => setDraft({ ...draft, aspects }))}
          {column("Length", "Any", LENGTH_OPTIONS, draft.lengths, (lengths) => setDraft({ ...draft, lengths }))}
          {column("Versions", "Any", VERSION_OPTIONS, draft.versions, (versions) => setDraft({ ...draft, versions }))}
          {column("Task creation date", "All time", CREATED_OPTIONS, draft.created, (created) =>
            setDraft({ ...draft, created })
          )}
          {periodWorkspaceId && periodColumn()}
        </div>
        <p className="text-xs text-muted-foreground">
          File type, aspect ratio, length and versions come from what was uploaded (storage holds video and images);
          task type is what the task delivers.
        </p>
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="outline" size="sm" onClick={() => setDraft(EMPTY_TASK_FILTERS)}>
            Clear
          </Button>
          <Button
            size="sm"
            onClick={() => {
              onApply(draft)
              setOpen(false)
            }}
          >
            Apply filters
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
