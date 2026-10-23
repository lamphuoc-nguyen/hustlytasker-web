"use client"

import { createContext, useContext, useState } from "react"
import { Check, ChevronDown } from "lucide-react"

import { updateTaskStatus } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import {
  BOARD_COLUMNS,
  COLUMN_ACCENTS,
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
import { StatusChip, statusChipStyle, statusChipText } from "@/components/ui/status-chip"
import { toast } from "@/components/ui/toast"
import NewDeadlineDialog, { type DeadlineTask } from "@/components/dashboard/task-view/new-deadline-dialog"
import { STATUS_OVERDUE, needsNewDeadline } from "@/components/dashboard/task-view/task-flow-rules"

/** Why a stage can't be picked here — the review screen's own actions move a task into it. Printed under the stage. */
export const LOCKED_HINT: Partial<Record<TaskColumn, string>> = {
  supervisor: "Submit the cut for review",
  client: "Send the cut to the client",
  posted: "Not tracked yet",
}

/**
 * Who acts next on the task in view, as the status chip's words ("with you", "with Mia", "with the client") — set by
 * `TaskViewHeader`, which reads the board's members itself (PLAN-REVIEW #10). A stage control rendered in the header's
 * status slot shows the turn without a new prop from the review views. Undefined outside a header: the status alone.
 */
export const TaskTurnContext = createContext<string | null | undefined>(undefined)

/**
 * The task view's status control, in the stages the list and board use (To Do … Posted). An admin picks a plain stage
 * (To Do, In Progress, In Revisions, Approved) here from any status — including taking a task back out of review
 * (spec §10: a manager moves freely). The approval stages only follow the review actions, since those send the share
 * link and notifications — so they're listed, and say how to get there. Everyone else reads the status.
 *
 * D9: the control shows the exact status plus who acts next as visible text ("Client requested changes · with you"),
 * on the stage's hue; the stage names stay in the menu. Presentation only — which stages may be picked is unchanged.
 *
 * AC26: when a move puts the task (back) into production and its deadline has passed, it asks for a new deadline.
 */
export default function TaskStageSelect({
  task,
  canEdit,
  onChanged,
  turn: turnProp,
}: {
  task: { id: string; status: string; version: number }
  canEdit: boolean
  onChanged: () => void
  /**
   * Who acts next ("with you", "with Mia" — lib/task-turn.ts `turnLabel`). Omitted, the header's {@link TaskTurnContext}
   * is used; null shows the status alone.
   */
  turn?: string | null
}) {
  const [saving, setSaving] = useState(false)
  const [deadlinePrompt, setDeadlinePrompt] = useState<DeadlineTask | null>(null)
  const turnFromHeader = useContext(TaskTurnContext)
  const turn = turnProp === undefined ? turnFromHeader ?? null : turnProp
  const column = taskColumnOf(task.status)
  const style = statusChipStyle(task.status)
  const chipText = statusChipText(task.status, turn)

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
        <span className="inline-flex max-w-full min-w-0">
          <span className="sr-only">Status: </span>
          <StatusChip status={task.status} turn={turn} size="md" />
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
        {/* The chip's own look (StatusChip md), as a menu button: the exact status and the turn stay visible text. */}
        <DropdownMenuTrigger
          data-stage={style.column ?? "none"}
          className={cn(
            "inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 text-sm font-medium whitespace-nowrap hover:opacity-90",
            style.tone
          )}
          disabled={saving}
          aria-label={`Status: ${chipText}. Change stage`}
        >
          {style.dot && <span className={cn("size-2 shrink-0 rounded-full", style.dot)} aria-hidden="true" />}
          <span className="min-w-0 truncate">{saving ? "Saving..." : chipText}</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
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
                  {!pickable && <span className="text-xs text-muted-foreground">{LOCKED_HINT[stage]}</span>}
                  {stage === "inProgress" && task.status === STATUS_OVERDUE && (
                    <span className="text-xs text-muted-foreground">Back into the flow (In progress)</span>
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
