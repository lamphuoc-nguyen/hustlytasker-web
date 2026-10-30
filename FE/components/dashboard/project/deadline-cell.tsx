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
import {
  deadlineInputs,
  deadlineLabel,
  deadlinePayload,
  describeTimeZone,
  isForeignZone,
  offsetLabel,
  readDeadline,
  viewerTimeZone,
  type DeadlineSource,
  type DeadlineWrite,
} from "@/lib/deadline"

/** Quick times in the picker, beside "All day" (an empty time: due at the end of that day). */
const QUICK_TIMES = ["09:00", "12:00", "17:00", "18:00"]

/** "Oct 29, 18:00" in the viewer's zone, "Oct 29" for an all-day deadline — lib/deadline.ts, shared with the phone line. */
export { deadlineLabel }

function toDay(date: string): Date {
  const [y, m, d] = date.split("-").map(Number)
  return new Date(y, m - 1, d)
}

function fromDay(day: Date): string {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`
}

/**
 * The task list's Deadline column (and the Properties panel's). An admin clicks it for a calendar and a time, both in
 * their own time zone: picking a day saves at once at the time shown ("All day" unless one is chosen), and changing the
 * time saves too — as the new write forms of the deadline contract (lib/deadline.ts `deadlinePayload`). "Clear" removes
 * it. Everyone else reads the date (and the time, in their own zone, when there is one). An all-day deadline is its own
 * date for everyone; set in another zone, the cell says which on hover.
 */
export function DeadlineCell({
  value,
  canEdit,
  onSave,
}: {
  /** The task (or its deadline fields / the bare `deadline` string); null for no deadline. */
  value: DeadlineSource
  canEdit: boolean
  /** The request fields to save, or null to clear. Resolves to an error message, or null once saved. */
  onSave: (deadline: DeadlineWrite | null) => Promise<string | null>
}) {
  const zone = viewerTimeZone()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const read = readDeadline(value)
  const stored = deadlineInputs(value, zone)
  // "" = all day.
  const [time, setTime] = useState(stored?.time ?? "")
  const timeId = useId()
  const label = deadlineLabel(value, zone)
  const foreignAllDay = read?.allDay && isForeignZone(read, zone) ? `All day in ${read.timeZone}` : undefined

  if (!canEdit) {
    return (
      <span className="text-sm tabular-nums" title={foreignAllDay}>
        {label ?? "—"}
      </span>
    )
  }

  function changeOpen(next: boolean) {
    // Each opening starts from what is saved, not from an unsaved time left behind.
    if (next) setTime(stored?.time ?? "")
    setOpen(next)
  }

  async function save(next: DeadlineWrite | null, { close }: { close: boolean }) {
    if (close) setOpen(false)
    setSaving(true)
    const failure = await onSave(next)
    setSaving(false)
    if (failure) toast.add({ type: "error", title: "Couldn't change the deadline", description: failure })
  }

  /** A new time for the day already set saves at once; with no day yet it waits for one. "" = all day. */
  function pickTime(next: string) {
    setTime(next)
    if (!stored || next === stored.time || (next !== "" && !/^\d{2}:\d{2}$/.test(next))) return
    const payload = deadlinePayload(stored.date, next, zone)
    if (payload) void save(payload, { close: false })
  }

  function pickDay(day: Date) {
    const payload = deadlinePayload(fromDay(day), time, zone)
    if (payload) void save(payload, { close: true })
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={saving}
            aria-label={label ? `Deadline ${label}, change` : "Set a deadline"}
            title={foreignAllDay}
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
          onSelect={(day) => day && pickDay(day)}
        />
        <div className="flex flex-col gap-2 border-t border-border p-3">
          <div className="flex items-center gap-2">
            <label htmlFor={timeId} className="text-xs font-medium text-muted-foreground">
              Time
            </label>
            <HelpTip
              topic="Deadline time"
              content={`Your time zone (${describeTimeZone(zone)}). All day means due at the end of that day.`}
            />
            <span className="text-xs text-muted-foreground tabular-nums">{offsetLabel(zone)}</span>
            <Input
              id={timeId}
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              onBlur={(e) => pickTime(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") pickTime(e.currentTarget.value)
              }}
              aria-label="Deadline time"
              className="ml-auto h-8 w-28 tabular-nums"
            />
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Quick times">
            <TimeChip active={time === ""} onClick={() => pickTime("")}>
              All day
            </TimeChip>
            {QUICK_TIMES.map((t) => (
              <TimeChip key={t} active={time === t} onClick={() => pickTime(t)}>
                {t}
              </TimeChip>
            ))}
          </div>
          {foreignAllDay && <p className="text-xs text-muted-foreground">{foreignAllDay}.</p>}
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
