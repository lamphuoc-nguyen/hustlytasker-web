"use client"

import { useEffect, useMemo, useState } from "react"
import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from "date-fns"
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { canManageWorkspace } from "@/lib/access"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { dateKey, dayEnd, dayStart } from "@/lib/availability-range"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import {
  ApiError,
  createScheduleExceptions,
  deleteScheduleException,
  deleteScheduleRule,
  getMyAvailability,
  getTeamAvailability,
  saveDailyAvailability,
  upsertScheduleRule,
} from "@/lib/api"
import type {
  AvailabilitySlotValue,
  AvailabilityWeekResponse,
  DailyAvailabilityResponse,
  ScheduleExceptionResponse,
  ScheduleExceptionType,
  ScheduleRuleResponse,
} from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { DateField } from "@/components/ui/date-field"

/** ISO weekday numbers, the way the backend stores rules: 1 = Monday … 7 = Sunday. */
const DAYS = [
  { dayOfWeek: 1, label: "Monday", short: "Mon" },
  { dayOfWeek: 2, label: "Tuesday", short: "Tue" },
  { dayOfWeek: 3, label: "Wednesday", short: "Wed" },
  { dayOfWeek: 4, label: "Thursday", short: "Thu" },
  { dayOfWeek: 5, label: "Friday", short: "Fri" },
  { dayOfWeek: 6, label: "Saturday", short: "Sat" },
  { dayOfWeek: 7, label: "Sunday", short: "Sun" },
] as const

const DEFAULT_START = "09:00"
const DEFAULT_END = "18:00"
/** A window ends before its end time, and "24:00" doesn't parse server-side — so "all day" stops at 23:59. */
const ALL_DAY_START = "00:00"
const ALL_DAY_END = "23:59"
/** How far ahead "My availability" loads time off and hour grids. */
const LOOKAHEAD_DAYS = 90
/** The backend takes at most 50 time-off entries per request — one per day. */
const MAX_DAYS_PER_ENTRY = 50
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const REASON_MAX = 200

const AVAILABILITY_ERROR_MESSAGES: Record<number, string> = {
  1253: "Those working hours were already removed.",
  1254: "That entry was already removed.",
  1255: "You can't change a day that has already passed.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to make changes.",
}

function availabilityErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 429) return "You've made a lot of schedule changes in the last hour. Try again later."
  // Never `err.message`: the backend writes it in Vietnamese.
  return (err.code !== undefined && AVAILABILITY_ERROR_MESSAGES[err.code]) || apiErrorMessage(err, fallback)
}

/** Backend dates are local `YYYY-MM-DDT00:00:00`; the first ten characters are the day. */
const keyOf = (localDateTime: string) => localDateTime.slice(0, 10)
const hhmm = (time: string) => time.slice(0, 5)
const formatDay = (key: string) => format(parseISO(key), "EEE, MMM d")
const isAllDay = (start: string, end: string) => hhmm(start) === ALL_DAY_START && hhmm(end) === ALL_DAY_END

function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/**
 * Time off and hour grids are read in Vietnam time server-side (they carry no zone of their own).
 * Only worth mentioning to someone whose clock isn't already UTC+7.
 */
function isOutsideVietnamTime(): boolean {
  return new Date().getTimezoneOffset() !== -420
}

export default function AvailabilityView() {
  const { profile, workspaceId, workspaceRole, loading, error, reload } = useActiveWorkspace()

  if (loading) return <WorkspaceLoading />
  if (error) return <WorkspaceError message={error} onRetry={reload} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  const isAdmin = canManageWorkspace(workspaceRole)

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div className="flex items-center gap-1.5">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Availability</h1>
        <HelpTip
          topic="Availability"
          content="When tasks can be assigned to you. Assigning someone checks the task's deadline against their availability."
        />
      </div>

      {isAdmin ? (
        <Tabs defaultValue="mine" className="flex flex-col gap-4">
          <TabsList className="self-start">
            <TabsTrigger value="mine">My availability</TabsTrigger>
            <TabsTrigger value="team">Team</TabsTrigger>
          </TabsList>
          <TabsContent value="mine">
            <MyAvailability key={workspaceId} workspaceId={workspaceId} />
          </TabsContent>
          <TabsContent value="team">
            <TeamAvailability key={workspaceId} profileId={profile.id} workspaceId={workspaceId} />
          </TabsContent>
        </Tabs>
      ) : (
        <MyAvailability key={workspaceId} workspaceId={workspaceId} />
      )}
    </div>
  )
}

// ─── My availability ─────────────────────────────────────────────────────────

function MyAvailability({ workspaceId }: { workspaceId: string }) {
  const [range] = useState(() => {
    const today = new Date()
    const todayKey = dateKey(today)
    return { today: todayKey, start: dayStart(todayKey), end: dayEnd(dateKey(addDays(today, LOOKAHEAD_DAYS))) }
  })
  const [data, setData] = useState<AvailabilityWeekResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    getMyAvailability(workspaceId, range.start, range.end)
      .then(({ data }) => {
        if (cancelled) return
        setData(data)
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(availabilityErrorMessage(err, "Couldn't load your availability."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, range, reloadKey])

  const reloadData = () => setReloadKey((k) => k + 1)

  if (!data) {
    return loadError ? (
      <FormAlert variant="error">
        {loadError}{" "}
        <button type="button" onClick={reloadData} className="font-medium underline underline-offset-2">
          Try again
        </button>
      </FormAlert>
    ) : (
      <div className="flex justify-center py-12">
        <Spinner className="size-6" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Keyed on the saved rules, so the form resets to what the server has after every save. */}
      <WorkingHoursCard
        key={JSON.stringify(data.rules)}
        workspaceId={workspaceId}
        rules={data.rules}
        onChanged={reloadData}
      />
      <TimeOffCard workspaceId={workspaceId} today={range.today} exceptions={data.exceptions} onChanged={reloadData} />
      <BusyHoursCard
        workspaceId={workspaceId}
        today={range.today}
        lastDay={keyOf(range.end)}
        dailyRecords={data.dailyRecords}
        onChanged={reloadData}
      />
    </div>
  )
}

interface DayDraft {
  working: boolean
  start: string
  end: string
}

function WorkingHoursCard({
  workspaceId,
  rules,
  onChanged,
}: {
  workspaceId: string
  rules: ScheduleRuleResponse[]
  onChanged: () => void
}) {
  const [zone] = useState(browserTimeZone)
  const ruleByDay = useMemo(() => new Map(rules.map((r) => [r.dayOfWeek, r])), [rules])
  const hasRules = rules.length > 0
  const [drafts, setDrafts] = useState<Record<number, DayDraft>>(() => {
    const out: Record<number, DayDraft> = {}
    for (const { dayOfWeek } of DAYS) {
      const rule = rules.find((r) => r.dayOfWeek === dayOfWeek)
      out[dayOfWeek] = rule
        ? { working: rule.isActive, start: hhmm(rule.startTime), end: hhmm(rule.endTime) }
        : // Nothing saved yet: suggest a working week. Nothing is stored until Save.
          { working: rules.length === 0 && dayOfWeek <= 5, start: DEFAULT_START, end: DEFAULT_END }
    }
    return out
  })
  const [saving, setSaving] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const savedZones = [...new Set(rules.map((r) => r.timezone))].filter((z) => z !== zone)

  function patch(dayOfWeek: number, change: Partial<DayDraft>) {
    setDrafts((prev) => ({ ...prev, [dayOfWeek]: { ...prev[dayOfWeek], ...change } }))
  }

  const changedDays = DAYS.filter(({ dayOfWeek }) => {
    const draft = drafts[dayOfWeek]
    const rule = ruleByDay.get(dayOfWeek)
    // A day with no rule already counts as off once any rule exists.
    if (!rule) return draft.working
    return (
      rule.isActive !== draft.working ||
      hhmm(rule.startTime) !== draft.start ||
      hhmm(rule.endTime) !== draft.end ||
      rule.timezone !== zone
    )
  })

  async function handleSave() {
    const invalid = DAYS.find(({ dayOfWeek }) => {
      const d = drafts[dayOfWeek]
      return d.working && (!d.start || !d.end || d.start >= d.end)
    })
    if (invalid) {
      setError(`On ${invalid.label}, the end time must be after the start time.`)
      return
    }
    setSaving(true)
    setError(null)
    try {
      // One at a time: they share an hourly write limit, and a partial failure is easier to reason about.
      for (const { dayOfWeek } of changedDays) {
        const draft = drafts[dayOfWeek]
        await upsertScheduleRule(workspaceId, {
          dayOfWeek,
          startTime: draft.start,
          endTime: draft.end,
          timezone: zone,
          isActive: draft.working,
        })
      }
      toast.add({ type: "success", title: "Working hours saved" })
      onChanged()
    } catch (err) {
      setError(availabilityErrorMessage(err, "Couldn't save your working hours."))
      setSaving(false)
      // Some days may have saved before the failure; show what the server has now.
      onChanged()
    }
  }

  async function handleClear() {
    setSaving(true)
    setError(null)
    try {
      for (const rule of rules) {
        await deleteScheduleRule(workspaceId, rule.id)
      }
      toast.add({ type: "success", title: "Working hours cleared", description: "You can be assigned at any time." })
      onChanged()
    } catch (err) {
      setError(availabilityErrorMessage(err, "Couldn't clear your working hours."))
      setSaving(false)
      onChanged()
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-base font-semibold text-foreground">Working hours</h2>
            <HelpTip
              topic="Working hours"
              content={
                hasRules
                  ? "Tasks can only be assigned to you when they're due inside these hours. Days that are off count as unavailable."
                  : "Once you save hours, days you leave off count as unavailable."
              }
            />
          </div>
          {/* The state stays in view: with no hours saved, anyone can be assigned at any time. */}
          {!hasRules && (
            <p className="mt-0.5 text-sm text-muted-foreground">
              You haven&apos;t set working hours, so tasks can be assigned to you at any time.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col divide-y divide-border">
        {DAYS.map(({ dayOfWeek, label }) => {
          const draft = drafts[dayOfWeek]
          return (
            <div key={dayOfWeek} className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 py-2">
              <label className="flex w-36 cursor-pointer items-center gap-2.5">
                <Switch
                  checked={draft.working}
                  onCheckedChange={(checked) => patch(dayOfWeek, { working: checked })}
                  disabled={saving}
                />
                <span className="text-sm font-medium text-foreground">{label}</span>
              </label>
              {draft.working ? (
                <div className="flex items-center gap-2 text-sm">
                  <Input
                    type="time"
                    aria-label={`${label} start time`}
                    value={draft.start}
                    onChange={(e) => patch(dayOfWeek, { start: e.target.value })}
                    disabled={saving}
                    className="h-8 w-32"
                  />
                  <span className="text-muted-foreground">to</span>
                  <Input
                    type="time"
                    aria-label={`${label} end time`}
                    value={draft.end}
                    onChange={(e) => patch(dayOfWeek, { end: e.target.value })}
                    disabled={saving}
                    className="h-8 w-32"
                  />
                </div>
              ) : (
                <span className="text-sm text-muted-foreground">Unavailable</span>
              )}
            </div>
          )
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Times are in {zone}.
        {savedZones.length > 0 && ` Your saved hours are in ${savedZones.join(", ")}; saving switches them to ${zone}.`}
      </p>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {hasRules ? (
          confirmClear ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Remove all working hours?</span>
              <Button size="sm" variant="ghost" disabled={saving} onClick={() => setConfirmClear(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="destructive" disabled={saving} onClick={handleClear}>
                Remove
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" disabled={saving} onClick={() => setConfirmClear(true)}>
              Clear working hours
            </Button>
          )
        ) : (
          <span />
        )}
        <Button disabled={saving || changedDays.length === 0} onClick={handleSave}>
          {saving && <Spinner className="size-3.5" />}
          Save working hours
        </Button>
      </div>
    </Card>
  )
}

/** Consecutive days with the same type, window and reason, shown (and deleted) as one row. */
interface ExceptionGroup {
  ids: string[]
  from: string
  to: string
  type: ScheduleExceptionType
  startTime: string
  endTime: string
  reason: string | null
}

function groupExceptions(exceptions: ScheduleExceptionResponse[]): ExceptionGroup[] {
  const sorted = [...exceptions].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
  )
  const groups: ExceptionGroup[] = []
  for (const ex of sorted) {
    const key = keyOf(ex.date)
    const last = groups[groups.length - 1]
    if (
      last &&
      last.type === ex.type &&
      last.startTime === ex.startTime &&
      last.endTime === ex.endTime &&
      (last.reason ?? "") === (ex.reason ?? "") &&
      differenceInCalendarDays(parseISO(key), parseISO(last.to)) === 1
    ) {
      last.ids.push(ex.id)
      last.to = key
    } else {
      groups.push({
        ids: [ex.id],
        from: key,
        to: key,
        type: ex.type,
        startTime: ex.startTime,
        endTime: ex.endTime,
        reason: ex.reason,
      })
    }
  }
  return groups
}

const EXCEPTION_TYPE_LABELS: Record<ScheduleExceptionType, string> = {
  BLOCK: "Time off",
  ADD: "Extra hours",
}

function TimeOffCard({
  workspaceId,
  today,
  exceptions,
  onChanged,
}: {
  workspaceId: string
  today: string
  exceptions: ScheduleExceptionResponse[]
  onChanged: () => void
}) {
  const [type, setType] = useState<ScheduleExceptionType>("BLOCK")
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState("")
  const [allDay, setAllDay] = useState(true)
  const [start, setStart] = useState(DEFAULT_START)
  const [end, setEnd] = useState(DEFAULT_END)
  const [reason, setReason] = useState("")
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const groups = useMemo(() => groupExceptions(exceptions), [exceptions])

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    const lastDay = to || from
    if (!from) {
      setError("Pick a date.")
      return
    }
    const dayCount = differenceInCalendarDays(parseISO(lastDay), parseISO(from)) + 1
    if (dayCount < 1) {
      setError("The end date must be on or after the start date.")
      return
    }
    if (dayCount > MAX_DAYS_PER_ENTRY) {
      setError(`Pick at most ${MAX_DAYS_PER_ENTRY} days at a time.`)
      return
    }
    const startTime = allDay ? ALL_DAY_START : start
    const endTime = allDay ? ALL_DAY_END : end
    if (!startTime || !endTime || startTime >= endTime) {
      setError("The end time must be after the start time.")
      return
    }
    setAdding(true)
    setError(null)
    try {
      const trimmedReason = reason.trim()
      await createScheduleExceptions(
        workspaceId,
        Array.from({ length: dayCount }, (_, i) => ({
          date: dayStart(dateKey(addDays(parseISO(from), i))),
          startTime,
          endTime,
          type,
          reason: trimmedReason || undefined,
        }))
      )
      toast.add({ type: "success", title: type === "BLOCK" ? "Time off added" : "Extra hours added" })
      setTo("")
      setReason("")
      onChanged()
    } catch (err) {
      setError(availabilityErrorMessage(err, "Couldn't add that."))
    } finally {
      setAdding(false)
    }
  }

  async function handleDelete(group: ExceptionGroup) {
    const groupKey = group.ids[0]
    setDeleting(groupKey)
    setError(null)
    try {
      for (const id of group.ids) {
        await deleteScheduleException(workspaceId, id)
      }
      setConfirmDelete(null)
      onChanged()
    } catch (err) {
      setError(availabilityErrorMessage(err, "Couldn't remove that."))
      onChanged()
    } finally {
      setDeleting(null)
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div>
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-semibold text-foreground">Time off and extra hours</h2>
          <HelpTip
            topic="Time off and extra hours"
            content="Time off makes you unavailable for tasks due in that window, even during working hours. Extra hours make you available outside them. Time off wins if the two overlap."
          />
        </div>
        {isOutsideVietnamTime() && (
          <p className="mt-0.5 text-sm text-muted-foreground">These times are Vietnam time (UTC+7).</p>
        )}
      </div>

      <form onSubmit={handleAdd} className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Type
            <Select value={type} onValueChange={(next) => next && setType(next as ScheduleExceptionType)}>
              <SelectTrigger className="h-9 w-36">
                <SelectValue>{EXCEPTION_TYPE_LABELS[type]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BLOCK">{EXCEPTION_TYPE_LABELS.BLOCK}</SelectItem>
                <SelectItem value="ADD">{EXCEPTION_TYPE_LABELS.ADD}</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            From
            <DateField value={from} min={today} onChange={setFrom} disabled={adding} className="w-40" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            To (optional)
            <DateField value={to} min={from || today} onChange={setTo} disabled={adding} clearable className="w-40" />
          </label>
          <label className="flex h-9 cursor-pointer items-center gap-2 text-sm text-foreground">
            <Switch checked={allDay} onCheckedChange={setAllDay} disabled={adding} />
            All day
          </label>
          {!allDay && (
            <div className="flex items-end gap-2">
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Start
                <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} disabled={adding} className="w-32" />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                End
                <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} disabled={adding} className="w-32" />
              </label>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs text-muted-foreground">
            Note (optional)
            <Input
              value={reason}
              maxLength={REASON_MAX}
              placeholder="e.g. Holiday"
              onChange={(e) => setReason(e.target.value)}
              disabled={adding}
            />
          </label>
          <Button type="submit" className="h-9" disabled={adding}>
            {adding && <Spinner className="size-3.5" />}
            Add
          </Button>
        </div>
      </form>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing planned in the next {LOOKAHEAD_DAYS} days.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {groups.map((group) => {
            const groupKey = group.ids[0]
            return (
              <li key={groupKey} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <Badge
                  variant="secondary"
                  className={cn(
                    "shrink-0",
                    group.type === "BLOCK"
                      ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  )}
                >
                  {EXCEPTION_TYPE_LABELS[group.type]}
                </Badge>
                <span className="text-sm font-medium text-foreground">
                  {group.from === group.to ? formatDay(group.from) : `${formatDay(group.from)} – ${formatDay(group.to)}`}
                </span>
                <span className="text-sm text-muted-foreground">
                  {isAllDay(group.startTime, group.endTime)
                    ? "All day"
                    : `${hhmm(group.startTime)}–${hhmm(group.endTime)}`}
                </span>
                {group.reason && <span className="min-w-0 truncate text-sm text-muted-foreground">· {group.reason}</span>}
                <div className="ml-auto flex items-center gap-1">
                  {confirmDelete === groupKey ? (
                    <>
                      <Button size="xs" variant="ghost" disabled={deleting === groupKey} onClick={() => setConfirmDelete(null)}>
                        Cancel
                      </Button>
                      <Button size="xs" variant="destructive" disabled={deleting === groupKey} onClick={() => handleDelete(group)}>
                        {deleting === groupKey && <Spinner className="size-3" />}
                        Remove
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Remove"
                      className="hover:text-destructive"
                      disabled={deleting !== null}
                      onClick={() => setConfirmDelete(groupKey)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

const SLOT_CYCLE: Record<AvailabilitySlotValue, AvailabilitySlotValue> = {
  EMPTY: "BUSY",
  FREE: "BUSY",
  BUSY: "TENTATIVE",
  TENTATIVE: "FREE",
}

function BusyHoursCard({
  workspaceId,
  today,
  lastDay,
  dailyRecords,
  onChanged,
}: {
  workspaceId: string
  today: string
  lastDay: string
  dailyRecords: DailyAvailabilityResponse[]
  onChanged: () => void
}) {
  const [date, setDate] = useState(today)
  const record = dailyRecords.find((r) => keyOf(r.date) === date)

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-base font-semibold text-foreground">Busy hours</h2>
            <HelpTip
              topic="Busy hours"
              content="Mark hours on a day when you can't take work. Tasks due in a busy hour can't be assigned to you. “Maybe” is only a note for your team."
            />
          </div>
          {isOutsideVietnamTime() && (
            <p className="mt-0.5 text-sm text-muted-foreground">Hours are Vietnam time (UTC+7).</p>
          )}
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Day
          <DateField value={date} min={today} max={lastDay} onChange={(next) => next && setDate(next)} className="w-40" />
        </label>
      </div>
      {/* Keyed on the day and its saved grid, so switching days or saving starts from the server's copy. */}
      <HourGrid
        key={`${date}:${JSON.stringify(record?.schedule24slot ?? null)}`}
        workspaceId={workspaceId}
        date={date}
        saved={record?.schedule24slot ?? null}
        onChanged={onChanged}
      />
    </Card>
  )
}

function HourGrid({
  workspaceId,
  date,
  saved,
  onChanged,
}: {
  workspaceId: string
  date: string
  saved: Record<string, AvailabilitySlotValue> | null
  onChanged: () => void
}) {
  const initial = useMemo(() => {
    const grid: Record<string, AvailabilitySlotValue> = {}
    for (const hour of HOURS) grid[String(hour)] = saved?.[String(hour)] ?? "FREE"
    return grid
  }, [saved])
  const [grid, setGrid] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = HOURS.some((hour) => {
    const key = String(hour)
    const normalize = (v: AvailabilitySlotValue) => (v === "EMPTY" ? "FREE" : v)
    return normalize(grid[key]) !== normalize(initial[key])
  })

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      await saveDailyAvailability(workspaceId, { date: dayStart(date), schedule24slot: grid })
      toast.add({ type: "success", title: `Busy hours saved for ${formatDay(date)}` })
      onChanged()
    } catch (err) {
      setError(availabilityErrorMessage(err, "Couldn't save your busy hours."))
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-12">
        {HOURS.map((hour) => {
          const value = grid[String(hour)]
          return (
            <button
              key={hour}
              type="button"
              disabled={saving}
              aria-label={`${String(hour).padStart(2, "0")}:00, ${value === "BUSY" ? "busy" : value === "TENTATIVE" ? "maybe" : "free"}`}
              onClick={() => setGrid((prev) => ({ ...prev, [String(hour)]: SLOT_CYCLE[prev[String(hour)]] }))}
              className={cn(
                "flex h-12 flex-col items-center justify-center rounded-md border text-xs tabular-nums transition-colors disabled:opacity-60",
                value === "BUSY"
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-300"
                  : value === "TENTATIVE"
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    : "border-border bg-background text-muted-foreground hover:bg-muted"
              )}
            >
              <span className="font-medium">{String(hour).padStart(2, "0")}:00</span>
              <span className="text-xs">{value === "BUSY" ? "Busy" : value === "TENTATIVE" ? "Maybe" : "Free"}</span>
            </button>
          )
        })}
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Click an hour to switch between free, busy and maybe.</p>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            disabled={saving || HOURS.every((h) => grid[String(h)] === "FREE" || grid[String(h)] === "EMPTY")}
            onClick={() => setGrid(Object.fromEntries(HOURS.map((h) => [String(h), "FREE" as const])))}
          >
            Mark all free
          </Button>
          <Button disabled={saving || !dirty} onClick={handleSave}>
            {saving && <Spinner className="size-3.5" />}
            Save busy hours
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─── Team week (workspace admins) ────────────────────────────────────────────

function TeamAvailability({ profileId, workspaceId }: { profileId: string; workspaceId: string }) {
  const { members, loading: membersLoading, error: membersError } = useWorkspaceMembers(profileId, workspaceId)
  const [weekStart, setWeekStart] = useState(() => dateKey(startOfWeek(new Date(), { weekStartsOn: 1 })))
  const [result, setResult] = useState<{ week: string; data: AvailabilityWeekResponse } | null>(null)
  const [loadError, setLoadError] = useState<{ week: string; message: string } | null>(null)

  const days = useMemo(
    () => DAYS.map((day, i) => ({ ...day, key: dateKey(addDays(parseISO(weekStart), i)) })),
    [weekStart]
  )

  useEffect(() => {
    let cancelled = false
    const week = weekStart
    getTeamAvailability(workspaceId, dayStart(week), dayEnd(dateKey(addDays(parseISO(week), 6))))
      .then(({ data }) => {
        if (!cancelled) setResult({ week, data })
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError({ week, message: availabilityErrorMessage(err, "Couldn't load the team's availability.") })
        }
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, weekStart])

  const data = result?.week === weekStart ? result.data : null
  const error = loadError?.week === weekStart ? loadError.message : membersError

  function shiftWeek(weeks: number) {
    setWeekStart((current) => dateKey(addDays(parseISO(current), weeks * 7)))
  }

  const thisWeek = dateKey(startOfWeek(new Date(), { weekStartsOn: 1 }))

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-semibold text-foreground">Team week</h2>
          <HelpTip
            topic="Team week"
            content="Everyone's working hours, time off and busy hours. Only each person can change their own."
          />
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="icon-sm" variant="outline" aria-label="Previous week" onClick={() => shiftWeek(-1)}>
            <ChevronLeft />
          </Button>
          <span className="min-w-40 text-center text-sm font-medium tabular-nums text-foreground">
            {format(parseISO(days[0].key), "MMM d")} – {format(parseISO(days[6].key), "MMM d, yyyy")}
          </span>
          <Button size="icon-sm" variant="outline" aria-label="Next week" onClick={() => shiftWeek(1)}>
            <ChevronRight />
          </Button>
          {weekStart !== thisWeek && (
            <Button size="sm" variant="ghost" onClick={() => setWeekStart(thisWeek)}>
              This week
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <FormAlert variant="error">{error}</FormAlert>
      ) : !data || membersLoading ? (
        <div className="flex justify-center py-12">
          <Spinner className="size-6" />
        </div>
      ) : members.length === 0 ? (
        <p className="text-sm text-muted-foreground">No one is in this folder yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Person</th>
                {days.map((day) => (
                  <th key={day.key} className="px-2 py-2 font-medium">
                    {day.short} {format(parseISO(day.key), "d")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.userId} className="border-b border-border align-top last:border-0">
                  <td className="py-2.5 pr-3 font-medium text-foreground">{memberDisplayName(member)}</td>
                  {days.map((day) => (
                    <td key={day.key} className="px-2 py-2.5">
                      <TeamDayCell data={data} userId={member.userId} dayOfWeek={day.dayOfWeek} dayKey={day.key} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function TeamDayCell({
  data,
  userId,
  dayOfWeek,
  dayKey,
}: {
  data: AvailabilityWeekResponse
  userId: string
  dayOfWeek: number
  dayKey: string
}) {
  const rules = data.rules.filter((r) => r.userId === userId)
  const rule = rules.find((r) => r.dayOfWeek === dayOfWeek && r.isActive)
  const exceptions = data.exceptions
    .filter((e) => e.userId === userId && keyOf(e.date) === dayKey)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
  const record = data.dailyRecords.find((r) => r.userId === userId && keyOf(r.date) === dayKey)
  const busyHours = record ? Object.values(record.schedule24slot).filter((v) => v === "BUSY").length : 0

  return (
    <div className="flex flex-col gap-0.5 text-xs">
      {rules.length === 0 ? (
        <span className="text-muted-foreground">Any time</span>
      ) : rule ? (
        <span className="font-medium text-foreground" title={rule.timezone}>
          {hhmm(rule.startTime)}–{hhmm(rule.endTime)}
        </span>
      ) : (
        <span className="text-muted-foreground">Off</span>
      )}
      {exceptions.map((ex) => (
        <span
          key={ex.id}
          title={ex.reason ?? undefined}
          className={ex.type === "BLOCK" ? "text-rose-700 dark:text-rose-400" : "text-emerald-800 dark:text-emerald-400"}
        >
          {ex.type === "BLOCK" ? "Off" : "Extra"}{" "}
          {isAllDay(ex.startTime, ex.endTime) ? "all day" : `${hhmm(ex.startTime)}–${hhmm(ex.endTime)}`}
        </span>
      ))}
      {busyHours > 0 && (
        <span className="text-amber-800 dark:text-amber-400">
          {busyHours} busy {busyHours === 1 ? "hour" : "hours"}
        </span>
      )}
    </div>
  )
}
