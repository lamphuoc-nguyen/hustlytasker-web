"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { updateTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { canManageWorkspace } from "@/lib/access"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import { HelpTip } from "@/components/ui/help-tip"

/** Where the manager notices go while a task has no Manager — the server's fallback (TaskManagerResolver). */
export const NO_MANAGER_HINT = "Notices go to whoever assigned the task, or else to the folder's Owners and Supervisors."

/** The server counts a Manager only while they are an owner or admin here (TaskManagerResolver) — say so when not. */
export const DEMOTED_MANAGER_HINT =
  "No longer an Owner or Supervisor here, so notices go to whoever assigned the task, or else to the folder's Owners and Supervisors."

/** The task's Manager as a member of this workspace; `undefined` when there is none or they left. */
function managerOf(task: TaskResponse, members: WorkspaceMemberRow[]) {
  return task.managerId ? members.find((m) => m.userId === task.managerId) : undefined
}

/** "Managed by Mia" for a task header's summary line; null without a Manager (or before the roster loaded). */
export function managedByLabel(task: TaskResponse | null, members: WorkspaceMemberRow[]): string | null {
  const manager = task ? managerOf(task, members) : undefined
  return manager ? `Managed by ${memberDisplayName(manager)}` : null
}

/**
 * QA VQ-16 — the task's Manager on its detail: the name, or "No manager" with where notices go instead. Admins change it
 * with the wizard's own picker (the workspace's OWNERs and ADMINs) through the task's update call; everyone else reads.
 */
export default function TaskManagerField({
  task,
  members,
  canEdit,
  currentUserId,
  onTaskSaved,
}: {
  task: TaskResponse
  members: WorkspaceMemberRow[]
  canEdit: boolean
  currentUserId?: string | null
  /** The task as the update returned it — the page keeps its copy (and version) current. */
  onTaskSaved: (task: TaskResponse) => void
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const managerId = task.managerId ?? null
  const manager = managerOf(task, members)
  const demoted = manager !== undefined && !canManageWorkspace(manager.role)
  const name = manager
    ? memberDisplayName(manager)
    : managerId
      ? members.length === 0
        ? "Loading…"
        : "A former member"
      : null

  async function change(next: string | null) {
    if (saving || next === managerId) return
    setSaving(true)
    setError(null)
    try {
      // "" clears the Manager; absent would keep it.
      const { data } = await updateTask(task.id, { managerId: next ?? "", version: task.version })
      onTaskSaved(data)
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't change the manager. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  // The wizard's list; a Manager whose role changed since stays listed so the picker can still show them.
  const candidates = members.filter((m) => canManageWorkspace(m.role) || m.userId === managerId)

  return (
    <section aria-label="Manager" className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Manager</h4>
        {/* "No manager" is the state on the face; where the notices go instead waits behind the (?). */}
        {!managerId && <HelpTip topic="Manager" content={NO_MANAGER_HINT} />}
      </div>
      {canEdit ? (
        <fieldset disabled={saving} className="min-w-0">
          <AssigneePicker
            members={candidates}
            value={managerId}
            onValueChange={(userId) => void change(userId)}
            currentUserId={currentUserId}
            placeholder="No manager"
            triggerClassName="h-9 w-full max-w-full"
          />
        </fieldset>
      ) : (
        <p className="text-foreground">{name ?? "No manager"}</p>
      )}
      {saving ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          <Loader2 className="size-3 animate-spin" />
          Saving…
        </p>
      ) : error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : !managerId ? null : demoted ? (
        <p className="text-xs text-muted-foreground">
          {DEMOTED_MANAGER_HINT}
          {canEdit ? " Pick another one." : ""}
        </p>
      ) : canEdit && !manager && members.length > 0 ? (
        <p className="text-xs text-muted-foreground">The Manager left this folder. Pick another one.</p>
      ) : null}
    </section>
  )
}
