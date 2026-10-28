"use client"

import { useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import type { PortalTask } from "@/lib/api"
import { PORTAL_DELIVERABLE_BADGES, PORTAL_STATUS_STYLES } from "@/lib/constants/portal"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { deadlineDay } from "@/lib/deadline"

/** Which date places a piece on the calendar — always spelled out, since "the 18th" alone could mean either. */
export type CalendarDateBy = "due" | "sent"

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const MONTH_FORMATTER = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" })
const DAY_FORMATTER = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" })

/** Local calendar day of a backend `LocalDateTime` (read as local time, like the rest of the portal). */
function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function placedAt(task: PortalTask, by: CalendarDateBy): Date | null {
  if (by === "due") {
    // The deadline's day for this viewer: an all-day one on its own date, a timed one in the browser's zone.
    const day = deadlineDay(task)
    if (!day) return null
    const [y, m, d] = day.split("-").map(Number)
    return new Date(y, m - 1, d, 12)
  }
  const iso = task.deliverable?.uploadedAt
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * The client's pieces on a month grid (Mon–Sun), by due date or by the day they were sent. Pure — the live portal
 * and the admin's sample preview both render it. Chips keep the grid's badge colours; one the client can open (sent
 * to them) opens its review, work still in progress is shown but not clickable. Narrow containers (a phone, or the
 * preview's mobile frame) get the same month as a day-by-day agenda instead of seven squeezed columns.
 */
export default function DeliverableCalendar({
  tasks,
  onOpen,
}: {
  tasks: PortalTask[]
  onOpen: (task: PortalTask) => void
}) {
  const [by, setBy] = useState<CalendarDateBy>("due")
  // Month survives a project switch (this stays mounted), so a client can compare campaigns on the same weeks.
  const [month, setMonth] = useState(() => startOfMonth())

  const byDay = new Map<string, PortalTask[]>()
  let undated = 0
  for (const task of tasks) {
    const date = placedAt(task, by)
    if (!date) {
      undated++
      continue
    }
    const key = dayKey(date)
    byDay.set(key, [...(byDay.get(key) ?? []), task])
  }

  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const leading = (month.getDay() + 6) % 7 // Monday-first
  const days = Array.from(
    { length: new Date(year, monthIndex + 1, 0).getDate() },
    (_, i) => new Date(year, monthIndex, i + 1)
  )
  const todayKey = dayKey(new Date())
  const inMonth = days.reduce((n, d) => n + (byDay.get(dayKey(d))?.length ?? 0), 0)
  const shift = (delta: number) => setMonth(new Date(year, monthIndex + delta, 1))

  const chip = (task: PortalTask) => {
    const openable = task.status !== "IN_PROGRESS"
    return (
      <button
        key={task.id}
        type="button"
        disabled={!openable}
        onClick={() => onOpen(task)}
        title={`${task.title} · ${PORTAL_DELIVERABLE_BADGES[task.status]}`}
        className={cn(
          "w-full truncate rounded-md px-1.5 py-1 text-left text-xs font-medium transition-opacity enabled:hover:opacity-80 disabled:cursor-default",
          PORTAL_STATUS_STYLES[task.status]
        )}
      >
        {task.title}
      </button>
    )
  }

  return (
    <section className="@container flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => shift(1)}>
            <ChevronRight className="size-4" />
          </Button>
          <h2 className="min-w-36 text-sm font-semibold text-foreground" aria-live="polite">
            {MONTH_FORMATTER.format(month)}
          </h2>
          <Button variant="outline" size="sm" onClick={() => setMonth(startOfMonth())}>
            Today
          </Button>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <SegmentedToggle
            value={by}
            onChange={setBy}
            options={[
              { value: "due", label: "Due date" },
              { value: "sent", label: "Sent to you" },
            ]}
          />
          <HelpTip
            label="About calendar dates"
            content={[
              "Due date: each piece sits on the day it's due.",
              "Sent to you: each piece sits on the day its latest version was sent to you.",
            ]}
          />
        </div>
      </div>
      {/* A count of what the grid leaves out is a figure, so it stays printed. */}
      {undated > 0 && (
        <p className="text-xs text-muted-foreground">
          {`${undated} ${undated === 1 ? "piece has" : "pieces have"} no ${by === "due" ? "due date" : "delivery yet"} and ${undated === 1 ? "isn't" : "aren't"} shown.`}
        </p>
      )}

      {/* Wide: a Mon–Sun month grid. */}
      <div className="hidden @2xl:block">
        <div className="grid grid-cols-7 gap-1 pb-1">
          {WEEKDAYS.map((d) => (
            <span key={d} className="px-1 text-xs font-medium text-muted-foreground">
              {d}
            </span>
          ))}
        </div>
        <ol className="grid grid-cols-7 gap-1">
          {Array.from({ length: leading }, (_, i) => (
            <li key={`blank-${i}`} aria-hidden />
          ))}
          {days.map((d) => {
            const key = dayKey(d)
            const items = byDay.get(key) ?? []
            return (
              <li
                key={key}
                aria-label={`${DAY_FORMATTER.format(d)}${items.length ? `, ${items.length} ${items.length === 1 ? "piece" : "pieces"}` : ""}`}
                className="flex min-h-24 min-w-0 flex-col gap-1 rounded-md border border-border bg-card p-1.5"
              >
                <span
                  className={cn(
                    "text-xs tabular-nums text-muted-foreground",
                    key === todayKey &&
                      "flex size-5 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground"
                  )}
                >
                  {d.getDate()}
                </span>
                {items.map(chip)}
              </li>
            )
          })}
        </ol>
      </div>

      {/* Narrow: only the days that have something, as an agenda. */}
      <ol className="flex flex-col gap-3 @2xl:hidden">
        {days
          .filter((d) => byDay.has(dayKey(d)))
          .map((d) => (
            <li key={dayKey(d)} className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">{DAY_FORMATTER.format(d)}</span>
              {byDay.get(dayKey(d))!.map(chip)}
            </li>
          ))}
      </ol>
      {inMonth === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Nothing {by === "due" ? "due" : "sent to you"} in {MONTH_FORMATTER.format(month)}.
        </p>
      )}
    </section>
  )
}
