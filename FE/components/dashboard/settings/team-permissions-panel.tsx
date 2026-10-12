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
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"

type Policies = Pick<
  WorkspaceSettingsResponse,
  "extendedEditorPermissions" | "supervisorReviewEveryRound" | "lockStatusForEditors"
>

const POLICY_KEYS: (keyof Policies)[] = ["extendedEditorPermissions", "supervisorReviewEveryRound", "lockStatusForEditors"]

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
 */
export default function TeamPermissionsPanel({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const [saved, setSaved] = useState<WorkspaceSettingsResponse | null>(null)
  const [draft, setDraft] = useState<Policies | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getWorkspaceSettings(workspaceId)
      .then(({ data }) => {
        if (cancelled) return
        setSaved(data)
        setDraft(data)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(apiErrorMessage(err, "Couldn't load the team permissions."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  if (loadError) return <FormAlert variant="error">{loadError}</FormAlert>
  if (!saved || !draft) return <p className="text-sm text-muted-foreground">Loading...</p>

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
      setSaved(data)
      setDraft(data)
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
        <h2 className="font-heading text-lg font-semibold">Team permissions</h2>
        <p className="text-xs text-muted-foreground">
          Applies to everyone in this workspace.{!canEdit && " Only workspace admins can change these."}
        </p>
      </div>

      <PolicyRow
        title="Extended editor permissions"
        description="Editors stop at internal review when this is off — only workspace admins send work to the client. On: the editor assigned to a task can Approve & send their own cut, and copy its client link."
        checked={draft.extendedEditorPermissions}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, extendedEditorPermissions: on })}
      />
      <PolicyRow
        title="Direct to client after first review"
        description={
          draft.extendedEditorPermissions
            ? "Let later rounds skip internal approval: once a cut has been with the client, the editor sends revisions themselves. Off: only the first round is theirs — every round after it goes back through an admin."
            : "Let later rounds skip internal approval. Nothing changes while editors stop at internal review — every send already goes through an admin."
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
        title="Require two-factor authentication"
        description="Agency enforcement is separate from personal security — this would require it of everyone in the workspace."
        checked={false}
        disabled
        locked
        onChange={() => {}}
      />

      <div className="flex items-start gap-3 rounded-xl border border-border bg-muted p-4">
        <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-semibold">This feature is not available for this agency</p>
          <p className="text-xs text-muted-foreground">
            Workspace-wide two-factor isn&apos;t part of any plan yet, and accounts can&apos;t set up two-factor sign-in
            on their own either. Contact your agency administrator to review availability.
          </p>
        </div>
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
  description: string
  checked: boolean
  disabled: boolean
  /** Not offered at all (plan or product) — shown, with a lock, so people know it exists. */
  locked?: boolean
  /** Can't be switched until another setting is on: the title and description fade, and `note` says why. */
  dimmed?: boolean
  /** A line under the description that never fades — e.g. why the switch can't be used right now. */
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
          <label
            htmlFor={id}
            className={cn("flex items-center gap-1.5 text-sm font-semibold", dimmed && "text-muted-foreground")}
          >
            {title}
            {locked && <Lock className="size-3.5 text-muted-foreground" aria-label="Not available" />}
          </label>
          <p className={cn("text-xs text-muted-foreground", dimmed && "opacity-70")} id={`${id}-description`}>
            {description}
          </p>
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
