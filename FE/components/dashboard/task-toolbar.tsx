"use client"

import Link from "next/link"
import { Search, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/** The task toolbar's search box: narrow until it's used. */
export function ToolbarSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex h-8 w-40 items-center gap-2 rounded-lg border border-border bg-background px-2.5 transition-[width] focus-within:w-56">
      <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search"
        aria-label="Search tasks"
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
    <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">
      {count}
    </span>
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
