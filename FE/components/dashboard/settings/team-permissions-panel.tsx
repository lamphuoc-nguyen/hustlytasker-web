"use client"

import { useEffect, useId, useState, type ReactNode } from "react"
import { Lock } from "lucide-react"

import { getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import type { UpdateWorkspaceSettingsRequest, WorkspaceSettingsResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"

type Policies = Pick<
  WorkspaceSettingsResponse,
  "extendedEditorPermissions" | "supervisorReviewEveryRound" | "lockStatusForEditors"
> & { requireStartToView: boolean }

const POLICY_KEYS: (keyof Policies)[] = [
  "extendedEditorPermissions",
  "supervisorReviewEveryRound",
  "lockStatusForEditors",
  "requireStartToView",
]

/** What "Require Start before editors see a task" does — behind its (?). */
export const REQUIRE_START_HELP =
  "An editor opens an assigned task, but its brief, links, pay, properties and files stay hidden until they press Start. Owners, supervisors and the task's manager are never blocked."

/** The loaded settings with the start gate read as off when the server doesn't send it yet (before V102). */
function withPolicyDefaults(data: WorkspaceSettingsResponse): WorkspaceSettingsResponse & Policies {
  return { ...data, requireStartToView: data.requireStartToView ?? false }
}

/**
 * Agency settings → Team permissions (VX-R01): who may put work in front of the client, whether revisions go back
 * through a supervisor, and whether editors may move task statuses by hand. Each toggle says what it changes, not just
 * its name. Edited as a draft and saved together (Cancel / Save changes), since they interact. Workspace admins edit;
 * everyone else sees the rules they work under.
 *
 * <p>"Direct to client after first review" is the stored `supervisorReviewEveryRound` turned around: the setting is
 * named after what it allows, not what it blocks.
 *
 * <p>Status automation v2 (spec 7.3) — T4 "Lock task status for editors" lives here, next to the other rules about what
 * editors may do. Off until an admin turns it on.
 *
 * <p>Start gate — "Require Start before editors see a task" (`requireStartToView`) sits next to T4 and saves the same
 * way; it is a separate switch (T4 only locks status moves). Off until an admin turns it on.
 */
export default function TeamPermissionsPanel({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const [saved, setSaved] = useState<(WorkspaceSettingsResponse & Policies) | null>(null)
  const [draft, setDraft] = useState<Policies | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getWorkspaceSettings(workspaceId)
      .then(({ data }) => {
        if (cancelled) return
        setSaved(withPolicyDefaults(data))
        setDraft(withPolicyDefaults(data))
      })
      .catch((err) => {
        if (!cancelled) setLoadError(apiErrorMessage(err, "Couldn't load the team permissions."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  if (loadError) return <FormAlert variant="error">{loadError}</FormAlert>
  if (!saved || !draft) return <p className="text-sm text-muted-foreground">Loading…</p>

  const dirty = POLICY_KEYS.some((k) => draft[k] !== saved[k])

  async function save() {
    if (!draft || !saved) return
    setSaving(true)
    try {
      // Only the policies changed here — the loaded settings also carry the Media & workflow rules, and sending a
      // stale copy of those (or of a policy another admin saved meanwhile) would undo that change.
      const changes: UpdateWorkspaceSettingsRequest = {}
      for (const k of POLICY_KEYS) if (draft[k] !== saved[k]) changes[k] = draft[k]
      const { data } = await updateWorkspaceSettings(workspaceId, changes)
      setSaved(withPolicyDefaults(data))
      setDraft(withPolicyDefaults(data))
      toast.add({ type: "success", title: "Team permissions saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the team permissions",
        description: apiErrorMessage(err, "Nothing was changed. Try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex items-center gap-1.5">
          <h2 className="font-heading text-lg font-semibold">Team permissions</h2>
          <HelpTip topic="Team permissions" content="Applies to everyone in this folder." />
        </div>
        {!canEdit && <p className="text-xs text-muted-foreground">Only the folder&apos;s Owners and Supervisors can change these.</p>}
      </div>

      <PolicyRow
        title="Extended editor permissions"
        description="Editors stop at internal review when this is off — only the folder's Owners and Supervisors send work to the client. On: the editor assigned to a task can Approve & send their own cut, and copy its client link."
        checked={draft.extendedEditorPermissions}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, extendedEditorPermissions: on })}
      />
      <PolicyRow
        title="Direct to client after first review"
        description={
          draft.extendedEditorPermissions
            ? "Let later rounds skip internal approval: once a cut has been with the client, the editor sends revisions themselves. Off: only the first round is theirs — every round after it goes back through an Owner or Supervisor."
            : "Let later rounds skip internal approval. Nothing changes while editors stop at internal review — every send already goes through an Owner or Supervisor."
        }
        checked={!draft.supervisorReviewEveryRound}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, supervisorReviewEveryRound: !on })}
      />
      <PolicyRow
        title="Lock task status for editors"
        description="When on, editors can't drag tasks between statuses or use the status menu. They can still use the guided buttons (Start, Submit for review, Confirm fix done) and upload videos. Automatic moves keep running. Off: editors can move their own tasks within production and internal review."
        checked={draft.lockStatusForEditors}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, lockStatusForEditors: on })}
      />
      <PolicyRow
        title="Require Start before editors see a task"
        description={REQUIRE_START_HELP}
        checked={draft.requireStartToView}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, requireStartToView: on })}
      />
      <PolicyRow
        title="Require two-factor authentication"
        description="Agency enforcement is separate from personal security — this would require it of everyone in the folder."
        checked={false}
        disabled
        locked
        onChange={() => {}}
      />

      <div className="flex items-center gap-3 rounded-xl border border-border bg-muted p-4">
        <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-semibold">This feature is not available for this agency</p>
        <HelpTip
          topic="two-factor availability"
          content="Folder-wide two-factor isn't part of any plan yet, and accounts can't set up two-factor sign-in on their own either. Contact your agency's Owner to review availability."
        />
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty && (
            <span className="mr-auto text-xs text-muted-foreground" role="status">
              Unsaved changes
            </span>
          )}
          <Button variant="outline" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
            Cancel
          </Button>
          <Button disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </div>
      )}
    </div>
  )
}

/**
 * One workspace rule with its switch. The title is the only text on the row; what the rule does sits behind the (?)
 * next to it, and stays the switch's accessible description. `note` (why the switch can't be used right now) is state,
 * so it stays visible.
 */
export function PolicyRow({
  title,
  description,
  checked,
  disabled,
  locked = false,
  dimmed = false,
  note,
  children,
  onChange,
}: {
  title: string
  /** What the rule does — shown in the title's help tip. */
  description: string
  checked: boolean
  disabled: boolean
  /** Not offered at all (plan or product) — shown, with a lock, so people know it exists. */
  locked?: boolean
  /** Can't be switched until another setting is on: the title fades, and `note` says why. */
  dimmed?: boolean
  /** A line under the title that never fades — e.g. why the switch can't be used right now. */
  note?: ReactNode
  /** Further controls under the row (a switch's sub-settings), full width inside the card. */
  children?: ReactNode
  onChange: (on: boolean) => void
}) {
  const id = useId()
  return (
    <Card className={cn("flex flex-col gap-3 p-4", locked && "opacity-70")}>
      <div className="flex flex-row items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={id}
              className={cn("flex items-center gap-1.5 text-sm font-semibold", dimmed && "text-muted-foreground")}
            >
              {title}
              {locked && <Lock className="size-3.5 text-muted-foreground" aria-label="Not available" />}
            </label>
            <HelpTip topic={title} content={description} descriptionId={`${id}-description`} />
          </div>
          {note && (
            <p className="text-xs font-medium text-foreground" id={`${id}-note`}>
              {note}
            </p>
          )}
        </div>
        <Switch
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
          aria-describedby={note ? `${id}-description ${id}-note` : `${id}-description`}
        />
      </div>
      {children}
    </Card>
  )
}
