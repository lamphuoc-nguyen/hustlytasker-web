"use client"

import { useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { Card } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Calendar,
  CalendarCurrentDate,
  CalendarDayView,
  CalendarMonthView,
  CalendarNextTrigger,
  CalendarPrevTrigger,
  CalendarTodayTrigger,
  CalendarViewTrigger,
  CalendarWeekView,
  CalendarYearView,
  useCalendar,
} from "@/components/ui/full-calendar"
import { calendarEvents, type AppCalendarEvent, type CalendarScope } from "@/lib/mock/calendar"

const viewTriggerClassName =
  "aria-[current=true]:bg-muted aria-[current=true]:text-foreground"

// <Calendar> only reads its `events` prop once (on mount), so pushing a
// filtered list back in on scope change has to go through its own context.
function CalendarEventsSync({ events }: { events: AppCalendarEvent[] }) {
  const { setEvents } = useCalendar()

  useEffect(() => {
    setEvents(events)
  }, [events, setEvents])

  return null
}

export default function CalendarView() {
  const [scope, setScope] = useState<CalendarScope>("personal")

  const filteredEvents = useMemo(
    () => calendarEvents.filter((event) => event.scope === scope),
    [scope]
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-bold text-foreground">Calendar</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Meetings, client calls, and deliverable deadlines across your team.
          </p>
        </div>

        <Tabs value={scope} onValueChange={(v) => v && setScope(v as CalendarScope)}>
          <TabsList>
            <TabsTrigger
              className="data-active:bg-primary data-active:text-primary-foreground"
              value="personal"
            >
              Personal
            </TabsTrigger>
            <TabsTrigger
              className="data-active:bg-primary data-active:text-primary-foreground"
              value="group"
            >
              Group
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <Card className="flex flex-col gap-3 p-4">
        <Calendar events={filteredEvents} defaultDate={new Date(2026, 7, 21)}>
          <CalendarEventsSync events={filteredEvents} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <CalendarViewTrigger className={viewTriggerClassName} view="day">
                Day
              </CalendarViewTrigger>
              <CalendarViewTrigger className={viewTriggerClassName} view="week">
                Week
              </CalendarViewTrigger>
              <CalendarViewTrigger className={viewTriggerClassName} view="month">
                Month
              </CalendarViewTrigger>
              <CalendarViewTrigger className={viewTriggerClassName} view="year">
                Year
              </CalendarViewTrigger>
            </div>

            <div className="flex items-center gap-2">
              <CalendarTodayTrigger>Today</CalendarTodayTrigger>
              <CalendarPrevTrigger>
                <ChevronLeft className="size-4" />
              </CalendarPrevTrigger>
              <span className="min-w-32 text-center text-sm font-medium text-foreground">
                <CalendarCurrentDate />
              </span>
              <CalendarNextTrigger>
                <ChevronRight className="size-4" />
              </CalendarNextTrigger>
            </div>
          </div>

          <div className="h-[70vh] min-h-[520px]">
            <CalendarDayView />
            <CalendarWeekView />
            <CalendarMonthView />
            <CalendarYearView />
          </div>
        </Calendar>
      </Card>
    </div>
  )
}
