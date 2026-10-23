"use client"

import { useEffect, useId, useState } from "react"
import { Lock } from "lucide-react"

import { getTeamAvailability } from "@/lib/api"
import type { ScheduleRuleResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { availabilityRange } from "@/lib/availability-range"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Switch } from "@/components/ui/switch"

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

function hoursOf(rule: ScheduleRuleResponse) {
  const [sh, sm] = rule.startTime.split(":").map(Number)
  const [eh, em] = rule.endTime.split(":").map(Number)
  return Math.max(0, eh + em / 60 - (sh + sm / 60))
}

/** "Monday – Friday" for a run of days, else "Monday, Wednesday, Friday". */
function daysLabel(days: number[]) {
  if (days.length === 0) return "No working days set"
  const sorted = [...days].sort((a, b) => a - b)
  const run = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1)
  return run && sorted.length > 2
    ? `${DAY_NAMES[sorted[0]]} – ${DAY_NAMES[sorted.at(-1)!]}`
    : sorted.map((d) => DAY_NAMES[d]).join(", ")
}

/**
 * VX-E16 — Agency settings → Workload capacity, in its access-limited state. No plan includes workload yet and nothing
 * calculates capacity, so the controls are shown locked, never as if they worked: the rows show what capacity would be
 * built from — who counts (editors, not supervisors/QC by default), and the working days and weekly hours the team has
 * actually set in Availability. Nothing here is saved.
 */
export default function WorkloadCapacityPanel({
  workspaceId,
  members,
  canReadTeam,
  available,
}: {
  workspaceId: string
  members: WorkspaceMemberRow[]
  /** Team working hours are readable by workspace admins only. */
  canReadTeam: boolean
  /** The plan feature ("WORKLOAD"). No plan has it yet. */
  available: boolean
}) {
  const [rules, setRules] = useState<ScheduleRuleResponse[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!canReadTeam) return
    let cancelled = false
    // This week from today. The range only windows exceptions and hour grids; rules always come back whole.
    const { start, end } = availabilityRange(new Date(), 7)
    getTeamAvailability(workspaceId, start, end)
      .then(({ data }) => {
        if (!cancelled) setRules(data.rules.filter((r) => r.isActive))
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, "Couldn't read the team's working hours."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, canReadTeam])

  // Editors are the members who do the work; owners and admins supervise and QC — their time isn't editing capacity.
  const editors = members.filter((m) => m.role === "MEMBER")
  const supervisors = members.length - editors.length
  const editorIds = new Set(editors.map((e) => e.userId))
  const editorRules = (rules ?? []).filter((r) => editorIds.has(r.userId))
  const byEditor = new Map<string, ScheduleRuleResponse[]>()
  for (const r of editorRules) byEditor.set(r.userId, [...(byEditor.get(r.userId) ?? []), r])
  const withHours = byEditor.size
  // The day set most editors work, and the hours they've set per week.
  const dayCounts = new Map<string, number>()
  for (const list of byEditor.values()) {
    const key = [...new Set(list.map((r) => r.dayOfWeek))].sort((a, b) => a - b).join(",")
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1)
  }
  const commonDays = [...dayCounts.entries()].sort((a, b) => b[1] - a[1])[0]
  const totalHours = editorRules.reduce((sum, r) => sum + hoursOf(r), 0)
  const avgHours = withHours > 0 ? Math.round(totalHours / withHours) : 0

  const locked = !available

  return (
    <section className="flex flex-col gap-3" aria-label="Workload capacity">
      <div className="flex items-center gap-1.5">
        <h2 className="font-heading text-lg font-semibold">Workload capacity</h2>
        <HelpTip
          topic="Workload capacity"
          content="What a team's capacity would be built from. Shown from your real data; nothing is calculated or saved yet."
        />
      </div>

      <Row
        title="Editors included in capacity"
        description="Editors count toward capacity. Owners and Supervisors — supervision and QC — aren't counted by default: their time goes to managing, not editing."
        value={`${editors.length} ${editors.length === 1 ? "editor" : "editors"} counted · ${supervisors} ${supervisors === 1 ? "supervisor" : "supervisors"} not counted`}
        checked
      />
      <Row
        title="Working days"
        description="Taken from each editor's working hours in Availability."
        value={
          !canReadTeam
            ? "Visible to the folder's Owners and Supervisors"
            : rules === null
              ? error ?? "Loading…"
              : !commonDays
                ? "No editor has set working hours yet"
                : `${daysLabel(commonDays[0].split(",").map(Number))} — ${commonDays[1]} of ${editors.length} ${editors.length === 1 ? "editor" : "editors"}${withHours < editors.length ? ` · ${editors.length - withHours} without hours set` : ""}`
        }
        checked
      />
      <Row
        title="Weekly capacity"
        description="The hours editors have set per week. Tasks carry no hour estimates yet, so this can't be compared with assigned work — only the number of tasks could be."
        value={
          !canReadTeam
            ? "Visible to the folder's Owners and Supervisors"
            : rules === null
              ? error ?? "Loading…"
              : withHours === 0
                ? "No hours set"
                : `About ${avgHours} h per editor per week · ${Math.round(totalHours)} h in total`
        }
        checked
      />

      {locked && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-muted p-4">
          <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-semibold">This feature is not available for this agency</p>
          <HelpTip
            topic="workload availability"
            content="Workload capacity isn't part of any plan yet, and nothing calculates capacity from these settings — the figures above are your team's own working hours, not a capacity result. Contact your agency's Owner to review availability."
          />
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled>
          Cancel
        </Button>
        <Button disabled title="Nothing to save while workload is locked">
          Save changes
        </Button>
      </div>
    </section>
  )
}

function Row({ title, description, value, checked }: { title: string; description: string; value: string; checked: boolean }) {
  const id = useId()
  return (
    <Card className="flex flex-row items-start justify-between gap-4 p-4 opacity-80">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-semibold">
            {title}
            <Lock className="size-3.5 text-muted-foreground" aria-label="Locked" />
          </label>
          <HelpTip topic={title} content={description} descriptionId={`${id}-d`} />
        </div>
        <p className="text-xs font-medium text-foreground">{value}</p>
      </div>
      <Switch id={id} checked={checked} disabled aria-describedby={`${id}-d`} />
    </Card>
  )
}
