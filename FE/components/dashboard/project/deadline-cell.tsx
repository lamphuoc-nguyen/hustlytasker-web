"use client"

import { useState } from "react"
import { format } from "date-fns"
import { CalendarIcon, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { toast } from "@/components/ui/toast"

const dueFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

/**
 * The task list's Deadline column. An admin clicks it for a calendar and the day is saved at once — the same
 * "yyyy-MM-ddT00:00:00" the task's detail panel saves; "Clear" removes it. Everyone else reads the date.
 */
export function DeadlineCell({
  deadline,
  canEdit,
  onSave,
}: {
  /** ISO date-time, or null for no deadline. */
  deadline: string | null
  canEdit: boolean
  /** Resolves to an error message, or null once saved. */
  onSave: (deadline: string | null) => Promise<string | null>
}) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const selected = deadline ? new Date(deadline) : undefined
  const label = selected ? dueFormatter.format(selected) : null

  if (!canEdit) return <span className="text-sm">{label ?? "—"}</span>

  async function save(next: string | null) {
    setOpen(false)
    setSaving(true)
    const failure = await onSave(next)
    setSaving(false)
    if (failure) toast.add({ type: "error", title: "Couldn't change the deadline", description: failure })
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={saving}
            aria-label={label ? `Deadline ${label}, change` : "Set a deadline"}
            className={cn(
              "flex h-7 max-w-full items-center gap-1.5 rounded-md px-1.5 text-sm outline-none transition-colors",
              "hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
              !label && "text-muted-foreground"
            )}
          />
        }
      >
        {saving ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        {/* The column is narrow: an empty one reads "—" like its neighbours; the button's label says "Set a deadline". */}
        <span className="truncate tabular-nums">{label ?? "—"}</span>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(date) => date && void save(`${format(date, "yyyy-MM-dd")}T00:00:00`)}
        />
        {selected && (
          <div className="flex justify-end border-t border-border p-2">
            <Button variant="ghost" size="sm" onClick={() => void save(null)}>
              Clear
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
