"use client"

import { Search } from "lucide-react"

import { HQ_ORDERS, type HqOrder } from "@/lib/hq-board"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export type HqBoardViewMode = "board" | "files"

const VIEWS: { value: HqBoardViewMode; label: string }[] = [
  { value: "board", label: "Board" },
  { value: "files", label: "Files" },
]

/**
 * VX-E20 — the board's controls on one row. It never wraps: when the screen is narrow the row scrolls sideways and
 * every control keeps its size. Assignee and order only apply to the board, so the Files view hides them.
 */
export default function HqBoardToolbar({
  view,
  onViewChange,
  query,
  onQueryChange,
  assignee,
  assigneeOptions,
  onAssigneeChange,
  order,
  onOrderChange,
  dragHint,
}: {
  view: HqBoardViewMode
  onViewChange: (view: HqBoardViewMode) => void
  query: string
  onQueryChange: (query: string) => void
  assignee: string
  assigneeOptions: { value: string; label: string }[]
  onAssigneeChange: (assignee: string) => void
  order: HqOrder
  onOrderChange: (order: HqOrder) => void
  /** Why cards can't be dragged right now, if they can't. */
  dragHint: string | null
}) {
  const searchLabel = view === "board" ? "Search items" : "Search files"
  return (
    <div className="-mx-1 flex flex-nowrap items-center gap-2 overflow-x-auto px-1 pb-1">
      <div role="group" aria-label="View" className="flex shrink-0 gap-1">
        {VIEWS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => onViewChange(value)}
            className={cn(
              "h-9 rounded-lg border px-3 text-sm font-medium transition-colors",
              view === value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="relative shrink-0">
        <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={`${searchLabel}…`}
          aria-label={searchLabel}
          className="h-9 w-56 pl-8"
        />
      </div>
      {view === "board" && (
        <>
          <Select items={assigneeOptions} value={assignee} onValueChange={(v) => v && onAssigneeChange(v as string)}>
            <SelectTrigger className="h-9 w-44 shrink-0" aria-label="Assignee">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {assigneeOptions.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select items={HQ_ORDERS} value={order} onValueChange={(v) => v && onOrderChange(v as HqOrder)}>
            <SelectTrigger className="h-9 w-44 shrink-0" aria-label="Order">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HQ_ORDERS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {dragHint && <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{dragHint}</span>}
        </>
      )}
    </div>
  )
}
