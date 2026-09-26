"use client"

import { useEffect, useState } from "react"

import { ApiError, getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import type { WorkspaceSettingsResponse } from "@/lib/api"
import { CLIENT_FEEDBACK_REOPEN_DELAY_MINUTES } from "@/lib/api/types"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"
import { PolicyRow } from "@/components/dashboard/settings/team-permissions-panel"

type Rules = Pick<
  WorkspaceSettingsResponse,
  "advanceParentOnOutputsApproved" | "reopenAfterClientFeedback" | "autoSubmitRevisedVersions"
>

const KEYS: (keyof Rules)[] = ["advanceParentOnOutputsApproved", "reopenAfterClientFeedback", "autoSubmitRevisedVersions"]

/**
 * VX-E06 — Agency settings → Media & workflow: review steps the system may take by itself. Each row says exactly what
 * will happen and when, since an automation nobody expects is worse than none. All off until an admin turns one on;
 * edited as a draft and saved together, like Team permissions.
 */
export default function MediaWorkflowPanel({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const [saved, setSaved] = useState<Rules | null>(null)
  const [draft, setDraft] = useState<Rules | null>(null)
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
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Couldn't load the workflow settings.")
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  if (loadError) return <FormAlert variant="error">{loadError}</FormAlert>
  if (!saved || !draft) return <p className="text-sm text-muted-foreground">Loading...</p>

  const dirty = KEYS.some((k) => draft[k] !== saved[k])

  async function save() {
    if (!draft) return
    setSaving(true)
    try {
      const { data } = await updateWorkspaceSettings(workspaceId, {
        advanceParentOnOutputsApproved: draft.advanceParentOnOutputsApproved,
        reopenAfterClientFeedback: draft.reopenAfterClientFeedback,
        autoSubmitRevisedVersions: draft.autoSubmitRevisedVersions,
      })
      setSaved(data)
      setDraft(data)
      toast.add({ type: "success", title: "Workflow settings saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the workflow settings",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="font-heading text-lg font-semibold">Media &amp; workflow</h2>
        <p className="text-xs text-muted-foreground">
          Review steps that run by themselves. Every automatic move is recorded in the task&apos;s status history.
          {!canEdit && " Only workspace admins can change these."}
        </p>
      </div>

      <PolicyRow
        title="Advance parent after all outputs approved"
        description="When the last output of a parent deliverable is approved, the parent moves to client review by itself — every output goes on the client link, and the outputs' decisions are reset so the client decides each one. Only happens when the person approving last may send to the client; otherwise they're told someone else must send it."
        checked={draft.advanceParentOnOutputsApproved}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, advanceParentOnOutputsApproved: on })}
      />
      <PolicyRow
        title="Reopen after new feedback"
        description={`When a client comments on a cut without pressing "Request changes", the task reopens for changes ${CLIENT_FEEDBACK_REOPEN_DELAY_MINUTES} minutes after their last comment — so related notes arrive as one round. The review page shows the time it will happen. Pressing "Request changes" still reopens it at once.`}
        checked={draft.reopenAfterClientFeedback}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, reopenAfterClientFeedback: on })}
      />
      <PolicyRow
        title="Submit revised versions automatically"
        description={`After changes were requested, a revised cut goes back for review by itself once it has finished processing — never while it is still uploading or processing. It does what "Confirm fix done" does (open notes on the cut are resolved, managers are told), and only for the task's editor or an admin.`}
        checked={draft.autoSubmitRevisedVersions}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft({ ...draft, autoSubmitRevisedVersions: on })}
      />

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
    </section>
  )
}
