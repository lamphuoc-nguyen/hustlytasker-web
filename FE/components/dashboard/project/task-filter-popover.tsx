"use client"

import { useState } from "react"
import { ListFilter } from "lucide-react"

import type { ReviewMediaKind, TaskKind } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { TASK_KIND_OPTIONS } from "@/components/dashboard/create-task/task-kinds"

/** The assignee filter's "nobody holds it" choice — the same token the task list endpoint takes. */
export const UNASSIGNED = "UNASSIGNED"

/**
 * VX-D27 — what the project list is narrowed to. Empty sets mean "any". Assignees and task kinds are filtered by the
 * server (right for a project of any size); media type and format by the page, over the tasks it has.
 */
export interface TaskFilters {
  /** Member ids, plus UNASSIGNED. */
  assignees: Set<string>
  /** What the task's uploaded outputs are — a file property, unlike the task type. */
  mediaKinds: Set<ReviewMediaKind>
  kinds: Set<TaskKind>
  /** The task's `type` — Short form, Reel, Script… */
  formats: Set<string>
}

export const EMPTY_TASK_FILTERS: TaskFilters = {
  assignees: new Set(),
  mediaKinds: new Set(),
  kinds: new Set(),
  formats: new Set(),
}

export function taskFilterCount(f: TaskFilters) {
  return f.assignees.size + f.mediaKinds.size + f.kinds.size + f.formats.size
}

/** Storage holds video and images only — no audio upload exists, and documents are a task type, not a file. */
const MEDIA_KIND_OPTIONS: { value: ReviewMediaKind; label: string }[] = [
  { value: "VIDEO", label: "Video" },
  { value: "IMAGE", label: "Image" },
]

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
}: {
  value: TaskFilters
  onApply: (next: TaskFilters) => void
  people: { id: string; name: string }[]
  /** The formats present on this project's tasks. */
  formats: string[]
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<TaskFilters>(value)
  const count = taskFilterCount(value)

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
        Filter{count > 0 && ` · ${count}`}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(46rem,calc(100vw-2rem))] gap-3 p-4">
        <PopoverTitle className="text-sm font-semibold">Filter tasks</PopoverTitle>
        <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${formats.length > 0 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
          {column(
            "Assignee",
            "Anyone",
            [{ value: UNASSIGNED, label: "Unassigned" }, ...people.map((p) => ({ value: p.id, label: p.name }))],
            draft.assignees,
            (assignees) => setDraft({ ...draft, assignees })
          )}
          {column("Media type", "Any", MEDIA_KIND_OPTIONS, draft.mediaKinds, (mediaKinds) =>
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
        </div>
        <p className="text-xs text-muted-foreground">
          Media type is what was uploaded (storage holds video and images); task type is what the task delivers.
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
