"use client"

import { useState } from "react"
import { Check, ChevronDown } from "lucide-react"

import { updateTaskStatus } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import {
  BOARD_COLUMNS,
  COLUMN_ACCENTS,
  COLUMN_BADGE_STYLES,
  COLUMN_TITLES,
  DROP_COLUMN_TO_STATUS,
  taskColumnOf,
  type TaskColumn,
} from "@/lib/task-status"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "@/components/ui/toast"
import NewDeadlineDialog, { type DeadlineTask } from "@/components/dashboard/task-view/new-deadline-dialog"
import { statusLabel } from "@/components/dashboard/task-view/status-history-format"
import { STATUS_OVERDUE, needsNewDeadline } from "@/components/dashboard/task-view/task-flow-rules"

/** Why a stage can't be picked here — the review screen's own actions move a task into it. */
const LOCKED_HINT: Partial<Record<TaskColumn, string>> = {
  supervisor: "Submit the cut for review",
  client: "Send the cut to the client",
  posted: "Not tracked yet",
}

/**
 * The task view's status control, in the stages the list and board use (To Do … Posted). An admin picks a plain stage
 * (To Do, In Progress, In Revisions, Approved) here from any status — including taking a task back out of review
 * (spec §10: a manager moves freely). The approval stages only follow the review actions, since those send the share
 * link and notifications — so they're listed, and say how to get there. Everyone else reads the stage.
 *
 * AC26: when a move puts the task (back) into production and its deadline has passed, it asks for a new deadline.
 */
export default function TaskStageSelect({
  task,
  canEdit,
  onChanged,
}: {
  task: { id: string; status: string; version: number }
  canEdit: boolean
  onChanged: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [deadlinePrompt, setDeadlinePrompt] = useState<DeadlineTask | null>(null)
  const column = taskColumnOf(task.status)
  const exact = statusLabel(task.status)
  const label = column ? COLUMN_TITLES[column] : exact
  const pill = cn(
    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
    column ? COLUMN_BADGE_STYLES[column] : "border-border bg-muted text-muted-foreground"
  )
  const dot = column && <span className={cn("size-2 rounded-full", COLUMN_ACCENTS[column].dot)} aria-hidden="true" />
  // The stage rolls several statuses up ("In Progress" holds Overdue too) — the exact one is a hover away.
  const exactHint = exact !== label ? `Status: ${exact}` : undefined

  const deadlineDialog = (
    <NewDeadlineDialog
      key={deadlinePrompt ? `${deadlinePrompt.id}#${deadlinePrompt.version}` : "closed"}
      task={deadlinePrompt}
      onClose={(saved) => {
        setDeadlinePrompt(null)
        if (saved) onChanged()
      }}
    />
  )

  if (!canEdit || !column) {
    return (
      <>
        <span className={pill} title={exactHint} aria-label={`Status: ${exact}`}>
          {dot}
          <span aria-hidden="true">{label}</span>
        </span>
        {deadlineDialog}
      </>
    )
  }

  async function move(next: TaskColumn) {
    const status = DROP_COLUMN_TO_STATUS[next]
    // Same stage is a no-op — except Overdue, which sits under In Progress: picking In Progress puts it back in the flow.
    if (!status || (next === column && task.status !== STATUS_OVERDUE)) return
    setSaving(true)
    try {
      const { data } = await updateTaskStatus(task.id, { status, version: task.version })
      onChanged()
      if (needsNewDeadline(data.deadlinePassed, data.status)) {
        setDeadlinePrompt({ id: data.id, title: data.title, deadline: data.deadline, version: data.version })
      }
    } catch (err) {
      toast.add({
        type: "error",
        title: `Couldn't move to ${COLUMN_TITLES[next]}`,
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(pill, "hover:opacity-90")}
          disabled={saving}
          title={exactHint}
          aria-label={`Status: ${exact}. Change stage`}
        >
          {dot}
          {saving ? "Saving..." : label}
          <ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {BOARD_COLUMNS.map((stage) => {
            const pickable = DROP_COLUMN_TO_STATUS[stage] !== undefined
            return (
              <DropdownMenuItem
                key={stage}
                disabled={!pickable}
                onClick={() => void move(stage)}
                className="items-start gap-2"
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", COLUMN_ACCENTS[stage].dot)} aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>{COLUMN_TITLES[stage]}</span>
                  {!pickable && <span className="text-[11px] text-muted-foreground">{LOCKED_HINT[stage]}</span>}
                  {stage === "inProgress" && task.status === STATUS_OVERDUE && (
                    <span className="text-[11px] text-muted-foreground">Back into the flow (In progress)</span>
                  )}
                </span>
                {stage === column && task.status !== STATUS_OVERDUE && <Check className="mt-0.5 size-3.5" aria-hidden="true" />}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {deadlineDialog}
    </>
  )
}
