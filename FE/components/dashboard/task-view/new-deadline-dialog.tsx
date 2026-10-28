"use client"

import { useId, useState } from "react"
import { CalendarClock } from "lucide-react"

import { updateTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Button } from "@/components/ui/button"
import { DateField } from "@/components/ui/date-field"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import {
  deadlinePayload,
  describeTimeZone,
  formatDeadline,
  isFutureDeadline,
  suggestedNewDeadline,
  todayInZone,
  viewerTimeZone,
} from "@/lib/deadline"
import type { DeadlinePromptTask } from "@/components/dashboard/task-view/task-flow-rules"

/** What keeping the old deadline leads to — behind the (?) next to the title. */
const OVERDUE_AGAIN = "Without a new deadline the next hourly check can mark it Overdue again."

/** The task as it is right after the move or restore — its version is the one the save must carry. */
export type DeadlineTask = DeadlinePromptTask

/**
 * AC26 (spec §9.6) — a manager just moved a task (back) into production, or restored it, and its deadline has passed:
 * ask for a new one, in the manager's own time zone (an empty time = all day). Not required — "Keep the old deadline" closes it, and the next hourly check will
 * then mark the task Overdue (when the agency has that switch on). Mount it with `key={task.id}` per prompt.
 */
export default function NewDeadlineDialog({
  task,
  onClose,
}: {
  /** null = closed. */
  task: DeadlineTask | null
  /** The saved task, or null when the old deadline was kept. */
  onClose: (saved: TaskResponse | null) => void
}) {
  const zone = viewerTimeZone()
  const initial = suggestedNewDeadline(task)
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dateId = useId()
  const timeId = useId()
  const hintId = useId()
  const errorId = useId()

  const today = todayInZone(zone)
  const inFuture = isFutureDeadline(date, time, new Date(), zone)
  const showPastError = date !== "" && !inFuture

  async function save() {
    const payload = deadlinePayload(date, time, zone)
    if (!task || !payload || !inFuture) return
    setSaving(true)
    setError(null)
    try {
      const { data } = await updateTask(task.id, { ...payload, version: task.version })
      toast.add({ type: "success", title: "Deadline updated", description: formatDeadline(data, { zone, zoneHint: true }) })
      onClose(data)
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't save the new deadline. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={task !== null} onOpenChange={(open) => !open && !saving && onClose(null)}>
      {/* The date is what this dialog asks for — focus it first, as before the (?) joined the header. A touch open keeps
          Base UI's default (the popup itself). */}
      <DialogContent
        className="max-w-md"
        initialFocus={(openType) => (openType === "touch" ? true : document.getElementById(dateId))}
      >
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" />
              Set a new deadline?
            </DialogTitle>
            <HelpTip label="About setting a new deadline" content={OVERDUE_AGAIN} />
          </div>
          {/* The fact stays printed; what keeping the old date leads to is in the (?) — and still read with the dialog. */}
          <DialogDescription>
            “{task?.title}” was due {formatDeadline(task, { zone, zoneHint: true })}, which has passed.
            <span className="sr-only"> {OVERDUE_AGAIN}</span>
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem]">
            <Field>
              <FieldLabel htmlFor={dateId}>Date</FieldLabel>
              <DateField id={dateId} value={date} onChange={setDate} min={today} disabled={saving} aria-label="Deadline date" />
            </Field>
            <Field>
              <div className="flex items-center gap-1.5">
                <FieldLabel htmlFor={timeId}>Time</FieldLabel>
                <HelpTip
                  topic="Time"
                  content={`Your time zone (${describeTimeZone(zone)}). Leave the time empty for all day: due at the end of that day.`}
                  descriptionId={hintId}
                />
              </div>
              <Input
                id={timeId}
                type="time"
                value={time}
                disabled={saving}
                aria-describedby={showPastError ? `${hintId} ${errorId}` : hintId}
                aria-invalid={showPastError || undefined}
                onChange={(e) => setTime(e.target.value)}
              />
            </Field>
          </div>
          {showPastError && <FieldError id={errorId}>Pick a date and time that hasn&apos;t passed yet.</FieldError>}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="mt-1 flex-wrap">
            <Button type="button" variant="outline" disabled={saving} onClick={() => onClose(null)}>
              Keep the old deadline
            </Button>
            <Button type="submit" className="gap-1.5" disabled={saving || !date || !inFuture}>
              {saving && <Spinner className="size-3.5" />}
              Save deadline
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
