"use client"

import Link from "next/link"
import { ArrowUpDown, Search, X } from "lucide-react"

import { TASK_SORT_LABELS, type SortDirection, type TaskSort, type TaskSortKey } from "@/lib/task-sort"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/** The task toolbar's search box: narrow until it's used. */
export function ToolbarSearch({
  value,
  onChange,
  label = "Search tasks",
}: {
  value: string
  onChange: (value: string) => void
  /** What the box searches, for assistive technology. */
  label?: string
}) {
  return (
    <label className="flex h-8 w-40 items-center gap-2 rounded-lg border border-border bg-background px-2.5 transition-[width] focus-within:w-56">
      <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search"
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="text-muted-foreground">
          <X className="size-3.5" />
        </button>
      )}
    </label>
  )
}

/** The count on a toolbar button ("Columns 4"). */
export function ToolbarCount({ count }: { count: number }) {
  return (
    <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4 font-semibold text-primary-foreground tabular-nums">
      {count}
    </span>
  )
}

/** "Sort by [column] [Ascending | Descending]", as on the reference. */
export function SortPopover({ value, onChange }: { value: TaskSort; onChange: (next: TaskSort) => void }) {
  const active = value.key !== "none"
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
        <ArrowUpDown className="size-3.5" />
        Sort
        {active && <span className="text-muted-foreground">: {TASK_SORT_LABELS[value.key as Exclude<TaskSortKey, "none">]}</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-2 p-3">
        <PopoverTitle className="text-xs font-semibold text-muted-foreground">Sort by</PopoverTitle>
        <div className="flex items-center gap-2">
          <select
            aria-label="Sort column"
            value={value.key}
            onChange={(e) => onChange({ ...value, key: e.target.value as TaskSortKey })}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
          >
            <option value="none">Choose column</option>
            {(Object.keys(TASK_SORT_LABELS) as Exclude<TaskSortKey, "none">[]).map((key) => (
              <option key={key} value={key}>
                {TASK_SORT_LABELS[key]}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort direction"
            value={value.dir}
            disabled={!active}
            onChange={(e) => onChange({ ...value, dir: e.target.value as SortDirection })}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring disabled:opacity-50"
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** The row of view icons at the toolbar's right end. */
export function ViewIcons({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-border p-0.5" role="group" aria-label="View">
      {children}
    </div>
  )
}

/** One view: switches in place (`onClick`), or goes to its own page (`href`). */
export function ViewIconButton({
  label,
  icon: Icon,
  active = false,
  onClick,
  href,
}: {
  label: string
  icon: React.ComponentType<{ className?: string }>
  active?: boolean
  onClick?: () => void
  href?: string
}) {
  const className = cn(
    "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
    active && "bg-muted text-foreground"
  )
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          href ? (
            <Link href={href} aria-label={label} className={className} />
          ) : (
            <button type="button" aria-label={label} aria-pressed={active} onClick={onClick} className={className} />
          )
        }
      >
        <Icon className="size-4" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
