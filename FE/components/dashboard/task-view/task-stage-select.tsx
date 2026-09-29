"use client"

import { useState } from "react"
import { Check, ChevronDown } from "lucide-react"

import { ApiError, updateTaskStatus } from "@/lib/api"
import { REVIEW_PIPELINE_STATUSES, isKnownTaskStatus } from "@/lib/constants/task"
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

/** Why a stage can't be picked here — the review screen's own actions move a task into it. */
const LOCKED_HINT: Partial<Record<TaskColumn, string>> = {
  supervisor: "Submit the cut for review",
  client: "Send the cut to the client",
  posted: "Not tracked yet",
}

/**
 * The task view's status control, in the stages the list and board use (To Do … Posted). A plain stage (To Do, In
 * Progress, In Revisions, Approved) is picked here; the approval stages only follow the review actions, since those
 * send the share link and notifications — so they're listed, and say how to get there. While a cut is in the review
 * pipeline the stage is the review's to change, and this reads only.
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
  const column = taskColumnOf(task.status)
  const inPipeline = isKnownTaskStatus(task.status) && REVIEW_PIPELINE_STATUSES.includes(task.status)
  const label = column ? COLUMN_TITLES[column] : task.status === "Đã huỷ" ? "Cancelled" : task.status
  const pill = cn(
    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
    column ? COLUMN_BADGE_STYLES[column] : "border-border bg-muted text-muted-foreground"
  )
  const dot = column && <span className={cn("size-2 rounded-full", COLUMN_ACCENTS[column].dot)} aria-hidden="true" />

  if (!canEdit || !column || inPipeline) {
    return (
      <span className={pill} title={inPipeline ? "Moves with the review — submit, send or approve the cut" : undefined}>
        {dot}
        {label}
      </span>
    )
  }

  async function move(next: TaskColumn) {
    const status = DROP_COLUMN_TO_STATUS[next]
    if (!status || next === column) return
    setSaving(true)
    try {
      await updateTaskStatus(task.id, { status, version: task.version })
      onChanged()
    } catch (err) {
      toast.add({
        type: "error",
        title: `Couldn't move to ${COLUMN_TITLES[next]}`,
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(pill, "hover:opacity-90")} disabled={saving} aria-label={`Status: ${label}`}>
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
              </span>
              {stage === column && <Check className="mt-0.5 size-3.5" aria-hidden="true" />}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
