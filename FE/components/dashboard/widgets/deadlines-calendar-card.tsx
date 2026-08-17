"use client"

import { Card } from "@/components/ui/card"
import {
  Calendar,
  CalendarCurrentDate,
  CalendarDayView,
  CalendarMonthView,
  CalendarNextTrigger,
  CalendarPrevTrigger,
  CalendarViewTrigger,
  CalendarWeekView,
  CalendarYearView,
  type CalendarEvent,
} from "@/components/ui/full-calendar"
import { ChevronLeft, ChevronRight } from "lucide-react"

const deadlineEvents: CalendarEvent[] = [
  { id: "1", start: new Date(2026, 4, 2, 9, 0), end: new Date(2026, 4, 2, 10, 0), title: "Team Sync", color: "pink" },
  { id: "2", start: new Date(2026, 4, 6, 13, 30), end: new Date(2026, 4, 6, 14, 30), title: "Client Call", color: "blue" },
  { id: "3", start: new Date(2026, 4, 9, 11, 0), end: new Date(2026, 4, 9, 12, 0), title: "Design Review", color: "purple" },
  { id: "4", start: new Date(2026, 4, 14, 15, 0), end: new Date(2026, 4, 14, 16, 0), title: "Sprint Planning", color: "green" },
  { id: "5", start: new Date(2026, 4, 19, 12, 3), end: new Date(2026, 4, 19, 12, 45), title: "Event A", color: "pink" },
  { id: "6", start: new Date(2026, 4, 19, 13, 33), end: new Date(2026, 4, 19, 14, 15), title: "Event B", color: "blue" },
  { id: "7", start: new Date(2026, 4, 28, 10, 0), end: new Date(2026, 4, 28, 11, 0), title: "Invoice Review", color: "purple" },
]

const viewTriggerClass =
  "h-6 rounded-md px-2 text-xs text-muted-foreground aria-[current=true]:bg-background aria-[current=true]:text-foreground aria-[current=true]:shadow-xs"

export default function DeadlinesCalendarCard() {
  return (
    <Card className="flex flex-col gap-4 p-5">
      <Calendar
        events={deadlineEvents}
        defaultDate={new Date(2026, 4, 19)}
        view="month"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
            <CalendarViewTrigger view="day" className={viewTriggerClass}>
              Day
            </CalendarViewTrigger>
            <CalendarViewTrigger view="week" className={viewTriggerClass}>
              Week
            </CalendarViewTrigger>
            <CalendarViewTrigger view="month" className={viewTriggerClass}>
              Month
            </CalendarViewTrigger>
            <CalendarViewTrigger view="year" className={viewTriggerClass}>
              Year
            </CalendarViewTrigger>
          </div>

          <div className="flex items-center gap-1.5">
            <CalendarPrevTrigger className="size-6 rounded-md">
              <ChevronLeft className="size-3.5" />
            </CalendarPrevTrigger>
            <span className="text-xs font-medium text-foreground">
              <CalendarCurrentDate />
            </span>
            <CalendarNextTrigger className="size-6 rounded-md">
              <ChevronRight className="size-3.5" />
            </CalendarNextTrigger>
          </div>
        </div>

        <div className="h-[517px]">
          <CalendarDayView />
          <CalendarWeekView />
          <CalendarMonthView />
          <CalendarYearView />
        </div>
      </Calendar>
    </Card>
  )
}
