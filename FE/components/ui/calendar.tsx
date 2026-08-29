"use client"

import * as React from "react"
import {
  addMonths,
  addYears,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns"
import { ChevronDown, ChevronUp } from "lucide-react"

import { cn } from "@/lib/utils"

const WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"]

function buildMonthGrid(month: Date): Date[] {
  const start = startOfWeek(startOfMonth(month), { weekStartsOn: 1 })
  const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 })
  const days: Date[] = []
  for (let d = start; d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    days.push(d)
  }
  return days
}

interface CalendarProps {
  mode?: "single"
  selected?: Date
  onSelect?: (date: Date | undefined) => void
  defaultMonth?: Date
  className?: string
}

function Calendar({ selected, onSelect, defaultMonth, className }: CalendarProps) {
  const [month, setMonth] = React.useState(() => startOfMonth(defaultMonth ?? selected ?? new Date()))
  const [pickerOpen, setPickerOpen] = React.useState(false)

  React.useEffect(() => {
    if (defaultMonth) setMonth(startOfMonth(defaultMonth))
  }, [defaultMonth])

  const days = React.useMemo(() => buildMonthGrid(month), [month])
  const years = React.useMemo(() => {
    const current = new Date().getFullYear()
    return Array.from({ length: 21 }, (_, i) => current - 10 + i)
  }, [])

  return (
    <div className={cn("flex w-64 flex-col gap-2 p-3", className)}>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setPickerOpen((v) => !v)}
          className="flex items-center gap-1 rounded-md px-1.5 py-1 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
        >
          {format(month, "MMMM yyyy")}
          <ChevronDown className={cn("size-3.5 transition-transform", pickerOpen && "rotate-180")} />
        </button>
        <div className="flex flex-col">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonth((m) => subMonths(m, 1))}
            className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronDown className="size-3.5" />
          </button>
        </div>
      </div>

      {pickerOpen ? (
        <div className="flex items-center gap-2 py-1">
          <select
            value={month.getMonth()}
            onChange={(e) => setMonth((m) => new Date(m.getFullYear(), Number(e.target.value), 1))}
            className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i}>
                {format(new Date(2000, i, 1), "MMMM")}
              </option>
            ))}
          </select>
          <select
            value={month.getFullYear()}
            onChange={(e) => setMonth((m) => new Date(Number(e.target.value), m.getMonth(), 1))}
            className="h-8 w-24 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 gap-y-1 text-center text-xs font-medium text-muted-foreground">
            {WEEKDAY_LABELS.map((label, i) => (
              <span key={i}>{label}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center text-sm">
            {days.map((day) => {
              const outside = !isSameMonth(day, month)
              const active = selected && isSameDay(day, selected)
              const today = isToday(day)
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => onSelect?.(active ? undefined : day)}
                  className={cn(
                    "mx-auto flex size-8 items-center justify-center rounded-full transition-colors",
                    outside && "text-muted-foreground/40",
                    !outside && !active && "text-foreground hover:bg-muted",
                    today && !active && "font-semibold text-primary",
                    active && "bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
                  )}
                >
                  {day.getDate()}
                </button>
              )
            })}
          </div>
        </>
      )}

      <div className="flex items-center justify-between border-t border-border pt-2 text-xs font-medium">
        <button
          type="button"
          onClick={() => onSelect?.(undefined)}
          className="text-primary hover:underline"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={() => {
            const now = new Date()
            setMonth(startOfMonth(now))
            onSelect?.(now)
          }}
          className="text-primary hover:underline"
        >
          Today
        </button>
      </div>
    </div>
  )
}

export { Calendar }
