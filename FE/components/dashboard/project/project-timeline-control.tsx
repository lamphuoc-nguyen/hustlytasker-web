"use client"

import { useState } from "react"
import { CalendarRange } from "lucide-react"

import { ApiError, setClientTimeline } from "@/lib/api"
import type { ClientResponse, ProjectProgressResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DateField } from "@/components/ui/date-field"
import { FormAlert } from "@/components/ui/form-alert"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const dayFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
const day = (iso: string) => dayFormatter.format(new Date(`${iso.slice(0, 10)}T00:00:00`))

/**
 * VX-NAV-TIMELINE — the project header's period chip ("From Sep 15"): the dates it was given, or else the span of its
 * tasks' deadlines. Admins open it to set both dates, or clear them back to automatic.
 */
export default function ProjectTimelineControl({
  workspaceId,
  project,
  progress,
  canEdit,
  onSaved,
}: {
  workspaceId: string
  project: ClientResponse
  progress: ProjectProgressResponse | null
  canEdit: boolean
  onSaved: (client: ClientResponse) => void
}) {
  const own = project.startDate && project.endDate ? { start: project.startDate, end: project.endDate } : null
  const auto =
    progress?.firstDeadline && progress.lastDeadline ? { start: progress.firstDeadline, end: progress.lastDeadline } : null
  const period = own ?? auto
  const label = period ? `From ${day(period.start)}` : "No dates"
  const title = period
    ? `${day(period.start)} – ${day(period.end)}${own ? "" : " (from task deadlines)"}`
    : "No dates yet — set them, or give tasks deadlines"

  const [open, setOpen] = useState(false)
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(next: { startDate: string | null; endDate: string | null }) {
    setSaving(true)
    setError(null)
    try {
      const { data } = await setClientTimeline(workspaceId, project.id, next)
      onSaved(data)
      setOpen(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the dates.")
    } finally {
      setSaving(false)
    }
  }

  const chip = cn(
    "flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium",
    canEdit ? "hover:bg-muted" : "cursor-default"
  )

  if (!canEdit) {
    return (
      <span className={chip} title={title}>
        <CalendarRange className="size-3.5" aria-hidden="true" />
        {label}
      </span>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setStart(project.startDate ?? "")
          setEnd(project.endDate ?? "")
          setError(null)
        }
      }}
    >
      <PopoverTrigger className={chip} title={title}>
        <CalendarRange className="size-3.5" aria-hidden="true" />
        {label}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-4">
        <p className="text-sm font-semibold">Project timeline</p>
        <p className="text-xs text-muted-foreground">
          {own ? "Set by hand." : "Automatic — from task deadlines until you set dates."}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-xs font-medium">
            Start date
            <DateField value={start} onChange={setStart} clearable />
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium">
            End date
            <DateField value={end} min={start || undefined} onChange={setEnd} clearable />
          </label>
        </div>
        {error && <FormAlert variant="error">{error}</FormAlert>}
        <div className="flex items-center justify-between gap-2">
          {own ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => void save({ startDate: null, endDate: null })}
            >
              Use task deadlines
            </Button>
          ) : (
            <span />
          )}
          <Button
            size="sm"
            disabled={saving || !start || !end || end < start}
            onClick={() => void save({ startDate: start, endDate: end })}
          >
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
