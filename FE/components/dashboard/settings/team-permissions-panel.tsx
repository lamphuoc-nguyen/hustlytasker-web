"use client"

import { useEffect, useId, useState } from "react"
import { Lock } from "lucide-react"

import { ApiError, getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import type { WorkspaceSettingsResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"

type Policies = Pick<WorkspaceSettingsResponse, "extendedEditorPermissions" | "supervisorReviewEveryRound">

/**
 * Agency settings → Team permissions (VX-R01): who may put work in front of the client, and whether revisions go back
 * through a supervisor. Each toggle says what it changes, not just its name. Edited as a draft and saved together
 * (Cancel / Save changes), since the two interact. Workspace admins edit; everyone else sees the rules they work under.
 *
 * <p>"Direct to client after first review" is the stored `supervisorReviewEveryRound` turned around: the setting is
 * named after what it allows, not what it blocks.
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
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Couldn't load the team permissions.")
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  if (loadError) return <FormAlert variant="error">{loadError}</FormAlert>
  if (!saved || !draft) return <p className="text-sm text-muted-foreground">Loading...</p>

  const dirty =
    draft.extendedEditorPermissions !== saved.extendedEditorPermissions ||
    draft.supervisorReviewEveryRound !== saved.supervisorReviewEveryRound

  async function save() {
    if (!draft) return
    setSaving(true)
    try {
      // Only this panel's policies — the loaded settings also carry the Media & workflow rules, and sending a stale
      // copy of those would undo a change saved there meanwhile.
      const { data } = await updateWorkspaceSettings(workspaceId, {
        extendedEditorPermissions: draft.extendedEditorPermissions,
        supervisorReviewEveryRound: draft.supervisorReviewEveryRound,
      })
      setSaved(data)
      setDraft(data)
      toast.add({ type: "success", title: "Team permissions saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the team permissions",
        description: err instanceof ApiError ? err.message : undefined,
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
        <div className="flex justify-end gap-2">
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
  onChange,
}: {
  title: string
  description: string
  checked: boolean
  disabled: boolean
  /** Not offered at all (plan or product) — shown, with a lock, so people know it exists. */
  locked?: boolean
  onChange: (on: boolean) => void
}) {
  const id = useId()
  return (
    <Card className={cn("flex flex-row items-start justify-between gap-4 p-4", locked && "opacity-70")}>
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-semibold">
          {title}
          {locked && <Lock className="size-3.5 text-muted-foreground" aria-label="Not available" />}
        </label>
        <p className="text-xs text-muted-foreground" id={`${id}-description`}>
          {description}
        </p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-describedby={`${id}-description`}
      />
    </Card>
  )
}
