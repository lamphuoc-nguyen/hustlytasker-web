"use client"

import { useId, useState } from "react"
import { CalendarIcon, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { toast } from "@/components/ui/toast"
import { deadlineValue, splitDeadline } from "@/components/dashboard/task-view/task-flow-rules"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Quick times in the picker. 00:00 is "All day" (the server reads it as due at the end of that day). */
const QUICK_TIMES = ["09:00", "12:00", "17:00", "18:00"]

/**
 * "Oct 29" for a whole-day deadline, "Oct 29, 18:00" with a time — read from the stored Vietnam wall time, never through
 * the viewer's time zone, so the cell, the phone line and the task page agree.
 */
export function deadlineLabel(deadline: string | null | undefined): string | null {
  const parts = splitDeadline(deadline)
  if (!parts) return null
  const [, m, d] = parts.date.split("-").map(Number)
  const day = `${MONTHS[m - 1] ?? ""} ${d}`
  return parts.time === "00:00" ? day : `${day}, ${parts.time}`
}

function toDay(date: string): Date {
  const [y, m, d] = date.split("-").map(Number)
  return new Date(y, m - 1, d)
}

function fromDay(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`
}

/**
 * The task list's Deadline column (and the Properties panel's). An admin clicks it for a calendar and a time: picking a
 * day saves at once at the time shown ("All day" unless one is chosen), and changing the time saves too — the same
 * "yyyy-MM-ddTHH:mm:00" Vietnam wall time the task page's deadline dialog saves. "Clear" removes it. Everyone else
 * reads the date (and the time when there is one).
 */
export function DeadlineCell({
  deadline,
  canEdit,
  onSave,
}: {
  /** ISO date-time (Vietnam wall time), or null for no deadline. */
  deadline: string | null
  canEdit: boolean
  /** Resolves to an error message, or null once saved. */
  onSave: (deadline: string | null) => Promise<string | null>
}) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const stored = splitDeadline(deadline)
  const [time, setTime] = useState(stored?.time ?? "00:00")
  const timeId = useId()
  const label = deadlineLabel(deadline)

  if (!canEdit) return <span className="text-sm tabular-nums">{label ?? "—"}</span>

  function changeOpen(next: boolean) {
    // Each opening starts from what is saved, not from an unsaved time left behind.
    if (next) setTime(stored?.time ?? "00:00")
    setOpen(next)
  }

  async function save(next: string | null, { close }: { close: boolean }) {
    if (close) setOpen(false)
    setSaving(true)
    const failure = await onSave(next)
    setSaving(false)
    if (failure) toast.add({ type: "error", title: "Couldn't change the deadline", description: failure })
  }

  /** A new time for the day already set saves at once; with no day yet it waits for one. */
  function pickTime(next: string) {
    setTime(next)
    if (stored && next !== stored.time && /^\d{2}:\d{2}$/.test(next)) void save(deadlineValue(stored.date, next), { close: false })
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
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
          selected={stored ? toDay(stored.date) : undefined}
          defaultMonth={stored ? toDay(stored.date) : undefined}
          onSelect={(day) => day && void save(deadlineValue(fromDay(day), time), { close: true })}
        />
        <div className="flex flex-col gap-2 border-t border-border p-3">
          <div className="flex items-center gap-2">
            <label htmlFor={timeId} className="text-xs font-medium text-muted-foreground">
              Time
            </label>
            <HelpTip topic="Deadline time" content="Vietnam time. All day means due at the end of that day." />
            <Input
              id={timeId}
              type="time"
              value={time === "00:00" ? "" : time}
              onChange={(e) => setTime(e.target.value || "00:00")}
              onBlur={(e) => pickTime(e.target.value || "00:00")}
              onKeyDown={(e) => {
                if (e.key === "Enter") pickTime(e.currentTarget.value || "00:00")
              }}
              aria-label="Deadline time"
              className="ml-auto h-8 w-28 tabular-nums"
            />
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Quick times">
            <TimeChip active={time === "00:00"} onClick={() => pickTime("00:00")}>
              All day
            </TimeChip>
            {QUICK_TIMES.map((t) => (
              <TimeChip key={t} active={time === t} onClick={() => pickTime(t)}>
                {t}
              </TimeChip>
            ))}
          </div>
          {stored && (
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => void save(null, { close: true })}>
                Clear
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function TimeChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-7 rounded-md border px-2 text-xs tabular-nums transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-muted"
      )}
    >
      {children}
    </button>
  )
}
