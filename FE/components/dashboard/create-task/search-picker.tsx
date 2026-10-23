"use client"

import { useMemo, useState } from "react"
import { Search } from "lucide-react"

import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export interface SearchPickerItem {
  id: number
  label: string
}

/**
 * A field that opens a searchable list — the Brand and Project pickers of "Select Project for Task". The trigger
 * reads like an input (placeholder until something is picked); the list filters as you type and can end with one
 * extra action row (e.g. "+ New Project").
 */
export function SearchPicker({
  items,
  value,
  onChange,
  placeholder,
  searchPlaceholder = "Search...",
  disabled,
  emptyText = "Nothing found.",
  avatar,
  footer,
}: {
  items: SearchPickerItem[]
  value: number | null
  onChange: (id: number) => void
  placeholder: string
  searchPlaceholder?: string
  disabled?: boolean
  emptyText?: string
  /** Shows a letter avatar before each label — brands have one, projects don't. */
  avatar?: boolean
  /** Rendered under the list; gets `close` so an action can dismiss the popover. */
  footer?: (close: () => void, query: string) => React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const selected = items.find((i) => i.id === value) ?? null
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return needle ? items.filter((i) => i.label.toLowerCase().includes(needle)) : items
  }, [items, query])

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            className={cn(
              "flex h-9 w-full items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-left text-sm outline-none transition-colors",
              "hover:border-ring/60 focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-60"
            )}
          />
        }
      >
        {selected && avatar && <LetterAvatar label={selected.label} />}
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}>
          {selected?.label ?? placeholder}
        </span>
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-64 gap-1 p-1.5">
        <label className="flex items-center gap-2 rounded-md px-2 py-1.5">
          <Search className="size-3.5 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
        <div className="max-h-56 overflow-y-auto border-t border-border pt-1">
          {shown.length === 0 ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">{emptyText}</p>
          ) : (
            shown.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onChange(item.id)
                  setOpen(false)
                  setQuery("")
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted",
                  item.id === value && "bg-muted font-medium"
                )}
              >
                {avatar && <LetterAvatar label={item.label} />}
                <span className="min-w-0 truncate">{item.label}</span>
              </button>
            ))
          )}
        </div>
        {footer && <div className="border-t border-border pt-1">{footer(() => setOpen(false), query)}</div>}
      </PopoverContent>
    </Popover>
  )
}

export function LetterAvatar({ label, className }: { label: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-xs leading-none font-semibold text-secondary-foreground",
        className
      )}
    >
      {label.trim().charAt(0).toUpperCase() || "?"}
    </span>
  )
}
