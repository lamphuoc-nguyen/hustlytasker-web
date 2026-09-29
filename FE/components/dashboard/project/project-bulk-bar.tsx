"use client"

import { useState } from "react"
import { Trash2, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { ApiError, bulkAssignTasks, bulkSetTaskFolder, bulkUpdateTaskStatus, bulkUpdateTasks } from "@/lib/api"
import type { ProjectFolderResponse, TaskBulkResultResponse, TaskListItemResponse, TaskStatusValue } from "@/lib/api"
import { EDITABLE_STATUS_ITEMS } from "@/lib/constants/task"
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
import { DateField } from "@/components/ui/date-field"

// Cancelling has its own confirmed button below — not a quiet option in the status list.
const BULK_STATUS_ITEMS = EDITABLE_STATUS_ITEMS.filter((item) => item.value !== "Đã huỷ")

/** Select value for "no folder" — can't collide with a folder id (those are UUIDs). */
const TOP_LEVEL = "__top__"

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
  const items = tasks.map((t) => ({ taskId: t.id, version: t.version }))

  async function run(action: string, call: () => Promise<{ data: TaskBulkResultResponse }>) {
    setBusy(true)
    try {
      const { data } = await call()
      const firstFailure = data.results.find((r) => !r.ok)
      toast.add({
        type: data.failed === 0 ? "success" : "error",
        title:
          data.failed === 0
            ? `${action}: ${data.succeeded} task${data.succeeded === 1 ? "" : "s"}`
            : `${action}: ${data.succeeded} done, ${data.failed} failed`,
        description: firstFailure?.message ?? undefined,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: `${action} failed`,
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setBusy(false)
      onDone()
    }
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
          value={null}
          placeholder="Assign to..."
          onValueChange={(assigneeId) =>
            void run(assigneeId ? "Assigned" : "Unassigned", () => bulkAssignTasks(workspaceId, { items, assigneeId }))
          }
          currentUserId={currentUserId}
          triggerClassName="h-8 w-full text-xs"
        />
      </div>
      <Select
        items={BULK_STATUS_ITEMS}
        value={null}
        onValueChange={(status) =>
          status &&
          void run("Status changed", () =>
            bulkUpdateTaskStatus(workspaceId, { items, status: status as TaskStatusValue })
          )
        }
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
          target &&
          void run("Moved", () =>
            bulkSetTaskFolder(workspaceId, { items, projectFolderId: target === TOP_LEVEL ? null : target })
          )
        }
      >
        <SelectTrigger className="h-8 w-44 text-xs" disabled={busy}>
          <SelectValue placeholder="Move to folder..." />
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
            if (!next) return
            void run("Deadline set", () =>
              // Midnight local, the same shape "New task" writes — the column shows a day, not a time.
              bulkUpdateTasks(workspaceId, { items, deadline: `${next}T00:00:00` })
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
                void run("Cancelled", () => bulkUpdateTaskStatus(workspaceId, { items, status: "Đã huỷ" }))
              }}
            >
              Cancel tasks
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
