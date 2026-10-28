"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { EventCalendar } from "@/components/reui/event-calendar/event-calendar"
import { EventCalendarContent } from "@/components/reui/event-calendar/event-calendar-content"
import {
  EventCalendarNav,
  EventCalendarToolbar,
} from "@/components/reui/event-calendar/event-calendar-nav"
import type {
  CalendarEvent,
  CalendarView,
  EventCalendarInteractions,
  EventCalendarOccurrence,
  EventCalendarResource,
  EventCalendarViewSettings,
} from "@/components/reui/event-calendar/event-calendar-types"
import { addMinutes } from "date-fns"

import { readDeadline, startOfDayInZone, startOfNextDayInZone, viewerTimeZone } from "@/lib/deadline"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { getCalendarTasks, type CalendarTaskItem } from "@/lib/api/calendar"
import type { ViewLocation } from "@/lib/api/view-scope"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { ViewScopeLine } from "@/components/dashboard/profile/your-access-card"
import {
  NoProfile,
  NoWorkspace,
  WorkspaceError,
  WorkspaceLoading,
} from "@/components/dashboard/workspace-gate"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs"
import { Settings2Icon } from "lucide-react"

// Colors cycle through per assignee (in workspace-member order) so each
// editor's deadlines read as one consistent color across the calendar.
const RESOURCE_COLORS = [
  "var(--color-blue-500)",
  "var(--color-violet-500)",
  "var(--color-emerald-500)",
  "var(--color-amber-500)",
  "var(--color-rose-500)",
  "var(--color-indigo-500)",
  "var(--color-cyan-500)",
  "var(--color-sky-500)",
]


/** A timed deadline is a single instant, not a range — rendered as a
 *  fixed-length block starting at the deadline so it still reads as "due at". */
const DEADLINE_EVENT_MINUTES = 30

/** Unassigned tasks still show up on the calendar, just without a resource color. */
const UNASSIGNED_EVENT_COLOR = "var(--color-muted-foreground)"
const NO_TASKS: CalendarTaskItem[] = []

/**
 * One task on the calendar, in the viewer's zone (the calendar's display zone is the browser's): a timed deadline at
 * its local time, an all-day one as a whole-day bar on its own date (`deadlineDate`, never shifted into this zone —
 * contract §3). Exported for its test.
 */
export function taskToEvent(
  task: CalendarTaskItem,
  resourceColor: string | undefined,
  zone: string = viewerTimeZone()
): CalendarEvent<CalendarTaskItem> | null {
  const deadline = readDeadline(task)
  if (!deadline) return null
  // All day: the bounds must be this zone's midnights (CalendarEvent.allDay) or the bar paints on the wrong days.
  const start = deadline.allDay ? startOfDayInZone(deadline.date, zone) : deadline.instant
  const end = deadline.allDay ? startOfNextDayInZone(deadline.date, zone) : addMinutes(start, DEADLINE_EVENT_MINUTES)
  return {
    id: task.id,
    title: task.title,
    start,
    end,
    allDay: deadline.allDay,
    color: resourceColor ?? UNASSIGNED_EVENT_COLOR,
    resourceId: task.assigneeId ?? undefined,
    // Deadlines are only editable through the task detail modal — dragging
    // or resizing them here wouldn't persist anything.
    readOnly: true,
    data: task,
  }
}

/** Everything the settings panel drives, as one resettable object. */
interface CalendarSettings {
  viewSettings: EventCalendarViewSettings
  interactions: EventCalendarInteractions
  weekStartsOn: 0 | 1
  dayStartHour: number
  dayEndHour: number
  interval: number
  snapDuration: number
  eventTooltip: boolean
  showDayAddButton: boolean
}

const DEFAULT_SETTINGS: CalendarSettings = {
  viewSettings: {
    weekends: true,
    weekNumbers: false,
    nowIndicator: true,
    offDays: false,
  },
  interactions: { drag: true, resize: true, selectSlot: true },
  weekStartsOn: 0,
  dayStartHour: 0,
  dayEndHour: 24,
  interval: 60,
  snapDuration: 15,
  eventTooltip: false,
  showDayAddButton: false,
}

function SettingsSwitch({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}

function SettingsSelect({
  id,
  label,
  value,
  options,
  onValueChange,
}: {
  id: string
  label: string
  value: number
  options: Array<{ value: number; label: string }>
  onValueChange: (value: number) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <Select
        value={String(value)}
        onValueChange={(next) => onValueChange(Number(next))}
      >
        <SelectTrigger id={id} size="sm" className="w-28">
          {/* Base UI's Value renders the raw value string by default; the
              selected option's label reads better for every control here. */}
          <SelectValue>
            {options.find((option) => option.value === value)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={String(option.value)}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export default function CalendarView({ clientId, projectFolderId }: ViewLocation = {}) {
  const {
    profile,
    workspaceId,
    access,
    handleAccessError,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  // A task clicked on the calendar opens in the full task view, over the calendar.
  const openTask = useOpenTask()

  const [result, setResult] = useState<{ key: string; tasks: CalendarTaskItem[]; truncated: boolean } | null>(null)
  const [range, setRange] = useState<{ from: string; to: string } | null>(null)
  const requestSeq = useRef(0)
  const requestKey = JSON.stringify([workspaceId, clientId, projectFolderId, range, access?.permissions.VIEW_CALENDAR])
  const tasks = result?.key === requestKey ? result.tasks : NO_TASKS
  const [error, setError] = useState<string | null>(null)

  const [settings, setSettings] = useState<CalendarSettings>(DEFAULT_SETTINGS)
  // Mirror the active view so the settings panel can show the time-grid
  // internals tab only where those options are visible (week/day/N-days and
  // the resource time grid - month and agenda render no hour track).
  const [view, setView] = useState<CalendarView>("month")
  const isTimeGridView = view !== "month" && view !== "agenda"

  const patch = (partial: Partial<CalendarSettings>) =>
    setSettings((current) => ({ ...current, ...partial }))

  const resources = useMemo<EventCalendarResource[]>(
    () =>
      members.map((member, i) => ({
        id: member.userId,
        title: memberDisplayName(member),
        color: RESOURCE_COLORS[i % RESOURCE_COLORS.length],
      })),
    [members]
  )
  const resourceColorById = useMemo(
    () => new Map(resources.map((r) => [r.id, r.color])),
    [resources]
  )

  const loadTasks = useCallback(async () => {
    if (!workspaceId || !range) return
    const seq = ++requestSeq.current
    try {
      // V103: from/to are days on this screen — the browser's zone, the one the grid is drawn in.
      const { data } = await getCalendarTasks(workspaceId, { clientId, projectFolderId, ...range, timeZone: viewerTimeZone() })
      if (seq === requestSeq.current) {
        setResult({ key: requestKey, tasks: data.items, truncated: data.truncated })
        setError(null)
      }
    } catch (err) {
      if (seq !== requestSeq.current) return
      handleAccessError?.(err)
      setResult(null)
      setError(apiErrorMessage(err, "Couldn't load the calendar."))
    }
  }, [workspaceId, range, clientId, projectFolderId, requestKey, handleAccessError])

  useEffect(() => {
    // HTTP completion updates state asynchronously; the loader has no synchronous state write.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTasks()
    const changed = () => { void loadTasks() }
    window.addEventListener(TASKS_CHANGED_EVENT, changed)
    // This counter invalidates HTTP responses, not a DOM ref; increment its current value on cleanup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { ++requestSeq.current; window.removeEventListener(TASKS_CHANGED_EVENT, changed) }
  }, [loadTasks])

  const events = useMemo(
    () =>
      tasks
        .map((task) => taskToEvent(task, task.assigneeId ? resourceColorById.get(task.assigneeId) : undefined))
        .filter((event): event is CalendarEvent<CalendarTaskItem> => event !== null),
    [tasks, resourceColorById]
  )

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="font-heading text-2xl font-semibold text-foreground">Calendar</h1>
            <HelpTip topic="Calendar" content="Task deadlines within your access, colored by assignee." />
          </div>
          {/* WP3.E: whose tasks this view covers, from the caller's VIEW_CALENDAR scope (AUDIT 2.9). */}
          <ViewScopeLine access={access} view="CALENDAR" className="mt-1" />
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}
      {result?.key === requestKey && result.truncated && <p role="status">Showing the first 1,000 tasks. Choose a smaller date range.</p>}

      <Card className="w-full py-0">
        <CardContent className="p-0">
          <EventCalendar
            events={events}
            defaultView="month"
            onViewChange={setView}
            onRangeChange={({ range }) => {
              const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
              const next = { from: iso(range.start), to: iso(new Date(range.end.getTime() - 1)) }
              setRange((old) => old?.from === next.from && old.to === next.to ? old : next)
            }}
            resources={resources}
            onEventClick={(occurrence: EventCalendarOccurrence<CalendarTaskItem>) =>
              openTask(occurrence.eventId)
            }
            viewSettings={settings.viewSettings}
            onViewSettingsChange={(viewSettings) => patch({ viewSettings })}
            interactions={settings.interactions}
            onInteractionsChange={(interactions) => patch({ interactions })}
            weekStartsOn={settings.weekStartsOn}
            dayStartHour={settings.dayStartHour}
            dayEndHour={settings.dayEndHour}
            interval={settings.interval}
            snapDuration={settings.snapDuration}
            eventTooltip={settings.eventTooltip}
            showDayAddButton={settings.showDayAddButton}
            offDays
            className="h-[70vh] min-h-[520px] w-full"
          >
            <div className="flex flex-wrap items-center gap-2 pe-2">
              <EventCalendarNav className="min-w-0 flex-1" />
              <EventCalendarToolbar>
                <Popover>
                  <PopoverTrigger
                    render={<Button variant="outline" size="sm" />}
                  >
                    <Settings2Icon className="size-4" aria-hidden="true" />
                    Settings
                  </PopoverTrigger>
                  <PopoverContent align="end" sideOffset={8} className="w-80">
                    <Tabs defaultValue="view">
                      <TabsList className="w-full">
                        <TabsTrigger value="view" className="flex-1">
                          View
                        </TabsTrigger>
                        {/* time-grid internals only exist where an hour track
                            renders, so the tab follows the active view */}
                        {isTimeGridView && (
                          <TabsTrigger value="time" className="flex-1">
                            Time grid
                          </TabsTrigger>
                        )}
                        <TabsTrigger value="behavior" className="flex-1">
                          Behavior
                        </TabsTrigger>
                      </TabsList>
                      <TabsContent value="view" className="flex flex-col gap-3">
                        <SettingsSwitch
                          id="ec-set-weekends"
                          label="Weekends"
                          checked={settings.viewSettings.weekends ?? true}
                          onCheckedChange={(weekends) =>
                            patch({
                              viewSettings: {
                                ...settings.viewSettings,
                                weekends,
                              },
                            })
                          }
                        />
                        <SettingsSwitch
                          id="ec-set-week-numbers"
                          label="Week numbers"
                          checked={settings.viewSettings.weekNumbers ?? false}
                          onCheckedChange={(weekNumbers) =>
                            patch({
                              viewSettings: {
                                ...settings.viewSettings,
                                weekNumbers,
                              },
                            })
                          }
                        />
                        <SettingsSwitch
                          id="ec-set-now"
                          label="Now indicator"
                          checked={settings.viewSettings.nowIndicator ?? true}
                          onCheckedChange={(nowIndicator) =>
                            patch({
                              viewSettings: {
                                ...settings.viewSettings,
                                nowIndicator,
                              },
                            })
                          }
                        />
                        <SettingsSwitch
                          id="ec-set-off-days"
                          label="Mark off days"
                          checked={settings.viewSettings.offDays ?? false}
                          onCheckedChange={(offDays) =>
                            patch({
                              viewSettings: {
                                ...settings.viewSettings,
                                offDays,
                              },
                            })
                          }
                        />
                        <SettingsSwitch
                          id="ec-set-day-add"
                          label="Day add button"
                          checked={settings.showDayAddButton}
                          onCheckedChange={(showDayAddButton) =>
                            patch({ showDayAddButton })
                          }
                        />
                        {/* week start shapes month and week grids alike, so
                            it lives here rather than in time-grid internals */}
                        <SettingsSelect
                          id="ec-set-week-start"
                          label="Week starts"
                          value={settings.weekStartsOn}
                          options={[
                            { value: 0, label: "Sunday" },
                            { value: 1, label: "Monday" },
                          ]}
                          onValueChange={(weekStartsOn) =>
                            patch({ weekStartsOn: weekStartsOn as 0 | 1 })
                          }
                        />
                      </TabsContent>
                      <TabsContent value="time" className="flex flex-col gap-3">
                        <SettingsSelect
                          id="ec-set-day-start"
                          label="Day starts"
                          value={settings.dayStartHour}
                          options={[
                            { value: 0, label: "00:00" },
                            { value: 6, label: "06:00" },
                            { value: 8, label: "08:00" },
                          ]}
                          onValueChange={(dayStartHour) =>
                            patch({ dayStartHour })
                          }
                        />
                        <SettingsSelect
                          id="ec-set-day-end"
                          label="Day ends"
                          value={settings.dayEndHour}
                          options={[
                            { value: 18, label: "18:00" },
                            { value: 20, label: "20:00" },
                            { value: 24, label: "24:00" },
                          ]}
                          onValueChange={(dayEndHour) => patch({ dayEndHour })}
                        />
                        <SettingsSelect
                          id="ec-set-interval"
                          label="Grid interval"
                          value={settings.interval}
                          options={[
                            { value: 30, label: "30 min" },
                            { value: 60, label: "60 min" },
                          ]}
                          onValueChange={(interval) => patch({ interval })}
                        />
                        <SettingsSelect
                          id="ec-set-snap"
                          label="Drag snap"
                          value={settings.snapDuration}
                          options={[
                            { value: 5, label: "5 min" },
                            { value: 15, label: "15 min" },
                            { value: 30, label: "30 min" },
                          ]}
                          onValueChange={(snapDuration) =>
                            patch({ snapDuration })
                          }
                        />
                      </TabsContent>
                      <TabsContent
                        value="behavior"
                        className="flex flex-col gap-3"
                      >
                        <SettingsSwitch
                          id="ec-set-drag"
                          label="Drag to move"
                          checked={settings.interactions.drag}
                          onCheckedChange={(drag) =>
                            patch({
                              interactions: { ...settings.interactions, drag },
                            })
                          }
                        />
                        <SettingsSwitch
                          id="ec-set-resize"
                          label="Drag to resize"
                          checked={settings.interactions.resize}
                          onCheckedChange={(resize) =>
                            patch({
                              interactions: {
                                ...settings.interactions,
                                resize,
                              },
                            })
                          }
                        />
                        <SettingsSwitch
                          id="ec-set-select-slot"
                          label="Drag to create"
                          checked={settings.interactions.selectSlot}
                          onCheckedChange={(selectSlot) =>
                            patch({
                              interactions: {
                                ...settings.interactions,
                                selectSlot,
                              },
                            })
                          }
                        />
                        <SettingsSwitch
                          id="ec-set-tooltip"
                          label="Event tooltips"
                          checked={settings.eventTooltip}
                          onCheckedChange={(eventTooltip) =>
                            patch({ eventTooltip })
                          }
                        />
                      </TabsContent>
                    </Tabs>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4 w-full"
                      onClick={() => setSettings(DEFAULT_SETTINGS)}
                    >
                      Reset to defaults
                    </Button>
                  </PopoverContent>
                </Popover>
              </EventCalendarToolbar>
            </div>
            <EventCalendarContent />
          </EventCalendar>
        </CardContent>
      </Card>
    </div>
  )
}
