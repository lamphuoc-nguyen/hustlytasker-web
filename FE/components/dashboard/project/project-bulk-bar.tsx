"use client"

import { useState } from "react"
import { Trash2, X } from "lucide-react"

import { cn } from "@/lib/utils"
import {
  bulkAssignTasks,
  bulkSetTaskFolder,
  bulkSetTaskPeriod,
  bulkUpdateTaskStatus,
  bulkUpdateTasks,
} from "@/lib/api"
import type {
  PayrollPeriod,
  ProjectFolderResponse,
  TaskBulkResultResponse,
  TaskListItemResponse,
  TaskStatusValue,
} from "@/lib/api"
import { apiCodeMessage, apiErrorMessage } from "@/lib/api-error-messages"
import { refreshPayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { payrollCodeMessage, payrollErrorMessage } from "@/lib/payroll-errors"
import { STATUS_ITEMS } from "@/lib/constants/task"
import { CLIENT_REVIEW_STATUSES, isClosedTask, returnsToQueue } from "@/lib/task-transition-rules"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { DateField } from "@/components/ui/date-field"
import { deadlinePayload } from "@/lib/deadline"

// Cancelling has its own confirmed button below — not a quiet option in the status list. The client's statuses aren't
// here either: Sent to client is a real send (one task at a time, after a confirmation), and the client's rounds need a
// live client link. Each task still goes through the single-task rules — a closed one, for instance, is reopened only
// on its own (spec v2 R1), so it comes back as failed with the reason.
const BULK_STATUS_ITEMS = STATUS_ITEMS.filter(
  (item) => item.value !== "Đã huỷ" && !CLIENT_REVIEW_STATUSES.has(item.value)
)

/** Select value for "no folder" — can't collide with a folder id (those are UUIDs). */
const TOP_LEVEL = "__top__"

/** The bulk routes are workspace ADMIN only, so whoever holds this bar moves as an admin. */
const BULK_ACTOR = { isAdmin: true }

/** "Move to period" lists the OPEN periods only — the only ones that take tasks (1604 otherwise). */
const isOpenPeriod = (period: PayrollPeriod) => period.status === "OPEN"

/** How a failed row's code, or a whole-request failure, reads in the result toast. */
interface ResultWords {
  code: (code: number | null | undefined, fallback: string) => string
  error: (err: unknown, fallback: string) => string
}

const DEFAULT_WORDS: ResultWords = { code: apiCodeMessage, error: apiErrorMessage }

/** Status moves (cancel included): 1197 = a task of a LOCKED period can't enter or leave Completed / cancelled. */
const STATUS_WORDS: ResultWords = {
  code: (code, fallback) => payrollCodeMessage(code, "taskStatus", fallback),
  error: (err, fallback) => payrollErrorMessage(err, "taskStatus", fallback),
}

const PERIOD_WORDS: ResultWords = {
  code: (code, fallback) => payrollCodeMessage(code, "taskPeriod", fallback),
  error: (err, fallback) => payrollErrorMessage(err, "taskPeriod", fallback),
}

/**
 * Actions for the selected rows, through the backend's bulk routes: each task still goes through the
 * single-task rules, and the result says which ones failed and why. Cancel is bulk status "Đã huỷ" —
 * restorable per task — but still asks first, since it removes the tasks from every view at once.
 */
export default function ProjectBulkBar({
  workspaceId,
  tasks,
  members,
  currentUserId,
  folders,
  onDone,
  onClear,
}: {
  workspaceId: string
  /** The selected tasks, with the versions the list last loaded. */
  tasks: TaskListItemResponse[]
  members: WorkspaceMemberRow[]
  currentUserId?: string | null
  /**
   * This project's subfolders — "Move to folder" files the selection into one (or back to the top level). Absent on
   * Global View, where a selection can span projects and a folder belongs to one.
   */
  folders?: ProjectFolderResponse[]
  /** Called after any bulk call, successful or not — the caller reloads and clears the selection. */
  onDone: () => void
  onClear: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [deadline, setDeadline] = useState("")
  const [confirmCancel, setConfirmCancel] = useState(false)
  // The status picked, waiting for "Return to queue"; null = no confirmation open.
  const [confirmQueue, setConfirmQueue] = useState<TaskStatusValue | null>(null)
  const groups = new Map<string, { taskId: string; version: number }[]>()
  for (const task of tasks) {
    const source = task.workspaceId || workspaceId
    if (!groups.has(source)) groups.set(source, [])
    groups.get(source)!.push({ taskId: task.id, version: task.version })
  }
  const singleWorkspaceId = groups.size === 1 ? groups.keys().next().value as string : null
  const crossFolderSelection = groups.size > 1
  // QA VQ-32: bulk Waiting to assign returns each of these to the queue — editor off, deadline cleared. A closed task
  // isn't one of them: it comes back as failed (reopened only on its own, R1). r3-final: so does Assigned on a working
  // task with nobody on it (its editor's account was deleted) — the server derives Waiting to assign there.
  const returningFor = (status: TaskStatusValue) =>
    tasks.filter((t) => returnsToQueue(t, status, BULK_ACTOR) && !isClosedTask(t))
  const returningTasks = confirmQueue ? returningFor(confirmQueue) : []
  const returning = returningTasks.length
  const returningHaveEditors = returningTasks.some((t) => t.assigneeId)

  async function run(
    action: string,
    call: (sourceWorkspaceId: string, items: { taskId: string; version: number }[]) => Promise<{ data: TaskBulkResultResponse }>,
    // Payroll codes are worded per action.
    words: ResultWords = DEFAULT_WORDS,
  ) {
    setBusy(true)
    try {
      const data: TaskBulkResultResponse = { requested: 0, succeeded: 0, failed: 0, results: [] }
      let firstFailure: string | undefined
      for (const [source, items] of groups) {
        try {
          const result = (await call(source, items)).data
          data.requested += result.requested ?? items.length
          data.succeeded += result.succeeded
          data.failed += result.failed
          data.results.push(...result.results)
          const failure = result.results.find(row => !row.ok)
          if (failure && !firstFailure) firstFailure = words.code(failure.code, "Some tasks couldn't be changed.")
        } catch (err) {
          if (groups.size === 1) throw err
          data.requested += items.length
          data.failed += items.length
          firstFailure ??= words.error(err, "Some tasks couldn't be changed.")
        }
      }
      toast.add({
        type: data.failed === 0 ? "success" : "error",
        title:
          data.failed === 0
            ? `${action}: ${data.succeeded} task${data.succeeded === 1 ? "" : "s"}`
            : `${action}: ${data.succeeded} done, ${data.failed} failed`,
        // Row messages are the backend's (Vietnamese) — show the English text for the row's code.
        description: firstFailure,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: `${action} failed`,
        description: words.error(err, "Please try again."),
      })
    } finally {
      setBusy(false)
      onDone()
    }
  }

  function setBulkStatus(status: TaskStatusValue) {
    void run("Status changed", (source, items) => bulkUpdateTaskStatus(source, { items, status }), STATUS_WORDS)
  }

  function moveToPeriod(payrollPeriodId: string) {
    if (!singleWorkspaceId) return
    // The periods' task counts changed: read the shared list again once the moves are in.
    void run("Moved to period", (source, items) => bulkSetTaskPeriod(source, { items, payrollPeriodId }), PERIOD_WORDS).then(
      () => refreshPayrollPeriods(singleWorkspaceId),
    )
  }

  return (
    <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-card px-3 py-2 shadow-sm">
      <span className="text-sm font-medium">
        {tasks.length} selected
      </span>
      {/* AssigneePicker has no disabled prop — block it while a bulk call runs, or a second pick resends stale versions. */}
      <div className={cn("w-44", busy && "pointer-events-none opacity-50")} aria-disabled={busy || undefined}>
        <AssigneePicker
          members={members}
          agencyFolderId={singleWorkspaceId}
          value={null}
          placeholder="Assign to..."
          onValueChange={(assigneeId) =>
            void run(assigneeId ? "Assigned" : "Unassigned", (source, items) => bulkAssignTasks(source, { items, assigneeId }))
          }
          currentUserId={currentUserId}
          triggerClassName="h-8 w-full text-xs"
        />
      </div>
      <Select
        items={BULK_STATUS_ITEMS}
        value={null}
        onValueChange={(status) => {
          if (!status) return
          const picked = status as TaskStatusValue
          if (returningFor(picked).length > 0) setConfirmQueue(picked)
          else setBulkStatus(picked)
        }}
      >
        <SelectTrigger className="h-8 w-44 text-xs" disabled={busy}>
          <SelectValue placeholder="Set status..." />
        </SelectTrigger>
        <SelectContent>
          {BULK_STATUS_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {folders && (
      <Select
        items={[{ value: TOP_LEVEL, label: "Project top level" }, ...folders.map((f) => ({ value: f.id, label: f.name }))]}
        value={null}
        onValueChange={(target) =>
          target && singleWorkspaceId &&
          void run("Moved", (source, items) =>
            bulkSetTaskFolder(source, { items, projectFolderId: target === TOP_LEVEL ? null : target })
          )
        }
      >
        <SelectTrigger className="h-8 w-44 text-xs" disabled={busy || crossFolderSelection}>
          <SelectValue placeholder="Move to sub project..." />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TOP_LEVEL}>Project top level</SelectItem>
          {folders.map((folder) => (
            <SelectItem key={folder.id} value={folder.id}>
              {folder.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      )}
      {/* Payroll period round C (plan §2.2) — "Move to period": an OPEN period of this workspace. A task in a LOCKED or
          CLOSED period stays there and comes back as failed with the reason (1604). */}
      <PeriodSelect
        workspaceId={singleWorkspaceId}
        value={null}
        onValueChange={moveToPeriod}
        include={isOpenPeriod}
        placeholder="Move to period..."
        // Starts with the visible words, so "click Move to period" works by voice (WCAG 2.5.3 Label in Name).
        ariaLabel={`Move to period: ${tasks.length} selected task${tasks.length === 1 ? "" : "s"}`}
        showStatus={false}
        disabled={busy || crossFolderSelection}
        size="sm"
        className="w-auto"
        triggerClassName="h-8 w-44 min-w-0 text-xs"
      />
      {crossFolderSelection && <p className="text-xs text-muted-foreground">Select tasks from one folder to change their period or sub project.</p>}
      {/* VX-TASK-MULTISELECT-001 — "Set deadline". The bulk route already took a deadline; nothing asked for one.
          A date input rather than a menu: there is no list of sensible dates, and each task keeps everything else. */}
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        Deadline
        <DateField
          // The bulk bar's compact h-8 / text-xs controls.
          className="w-36 [&>button]:h-8 [&>button]:px-2 [&>button]:text-xs"
          disabled={busy}
          value={deadline}
          aria-label={`Set a deadline for ${tasks.length} selected task${tasks.length === 1 ? "" : "s"}`}
          onChange={(next) => {
            setDeadline(next)
            const payload = next ? deadlinePayload(next, "") : null
            if (!payload) return
            void run("Deadline set", (source, items) =>
              // All day in the manager's own zone, the same as "New task" writes — the column shows a day, not a time.
              bulkUpdateTasks(source, { items, ...payload })
            ).then(() => setDeadline(""))
          }}
        />
      </label>
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5 text-destructive"
        disabled={busy}
        onClick={() => setConfirmCancel(true)}
      >
        <Trash2 className="size-3.5" />
        Cancel tasks
      </Button>
      <Button variant="ghost" size="sm" className="ml-auto gap-1" onClick={onClear} disabled={busy}>
        <X className="size-3.5" />
        Clear
      </Button>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Cancel {tasks.length} task{tasks.length === 1 ? "" : "s"}?
            </DialogTitle>
            <DialogDescription>
              They leave this project&apos;s list and board. Each one can be restored later from the cancelled
              tasks list.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>
              Keep them
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                setConfirmCancel(false)
                void run(
                  "Cancelled",
                  (source, items) => bulkUpdateTaskStatus(source, { items, status: "Đã huỷ" }),
                  STATUS_WORDS,
                )
              }}
            >
              Cancel tasks
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmQueue !== null} onOpenChange={(open) => !open && setConfirmQueue(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Return {returning} task{returning === 1 ? "" : "s"} to the queue?
            </DialogTitle>
            <DialogDescription>
              {returningHaveEditors
                ? returning === 1
                  ? "Its editor is taken off and its deadline is cleared."
                  : "Their editors are taken off and their deadlines are cleared."
                : returning === 1
                  ? "Its deadline is cleared."
                  : "Their deadlines are cleared."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmQueue(null)}>
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                const status = confirmQueue
                setConfirmQueue(null)
                if (status) setBulkStatus(status)
              }}
            >
              Return to queue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
