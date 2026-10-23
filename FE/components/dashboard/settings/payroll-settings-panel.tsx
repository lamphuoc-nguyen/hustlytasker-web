"use client"

import { useEffect, useState } from "react"

import { getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { toast } from "@/components/ui/toast"
import { PolicyRow } from "@/components/dashboard/settings/team-permissions-panel"

export const MONTHLY_RANK_ADJUSTMENTS_TITLE = "Count adjustments in the Monthly rank"

/** Where the switch lives — the Monthly rank tab links here. */
export const PAYROLL_SETTINGS_HREF = "/dashboard/settings/workspace?tab=general"

/**
 * Agency settings → General → Payroll (payroll round E2, owner answer of 2026-10-14): whether the Monthly rank (Reports &
 * Analytics) adds each editor's adjustments of the period before ranking. Off by default. Edited as a draft and saved with
 * "Save changes" like the other settings panels — one PATCH carrying only this field, so a stale copy of the other settings
 * is never sent. Workspace owners and admins change it; everyone else sees it, read-only.
 */
export default function PayrollSettingsPanel({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const [saved, setSaved] = useState<boolean | null>(null)
  const [draft, setDraft] = useState<boolean | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getWorkspaceSettings(workspaceId)
      .then(({ data }) => {
        if (cancelled) return
        setSaved(data.monthlyRankCountsAdjustments)
        setDraft(data.monthlyRankCountsAdjustments)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(apiErrorMessage(err, "Couldn't load the payroll settings."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  if (loadError) return <FormAlert variant="error">{loadError}</FormAlert>
  if (saved === null || draft === null) return <p className="text-sm text-muted-foreground">Loading…</p>

  const dirty = draft !== saved

  async function save() {
    if (draft === null) return
    setSaving(true)
    try {
      const { data } = await updateWorkspaceSettings(workspaceId, { monthlyRankCountsAdjustments: draft })
      setSaved(data.monthlyRankCountsAdjustments)
      setDraft(data.monthlyRankCountsAdjustments)
      toast.add({ type: "success", title: "Payroll settings saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the payroll settings",
        description: apiErrorMessage(err, "Nothing was changed. Try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="payroll-settings-heading">
      <div>
        <div className="flex items-center gap-1.5">
          <h2 id="payroll-settings-heading" className="font-heading text-lg font-semibold">
            Payroll
          </h2>
          <HelpTip topic="Payroll" content="How pay is ranked in Reports & analytics." />
        </div>
        {!canEdit && <p className="text-xs text-muted-foreground">Only the folder&apos;s Owners and Supervisors can change this.</p>}
      </div>

      <PolicyRow
        title={MONTHLY_RANK_ADJUSTMENTS_TITLE}
        description="Off: editors are ranked by the pay of their completed tasks, the order bonus tiers use. On: each editor's adjustments in the period are added before ranking. Bonuses already given never change."
        checked={draft}
        disabled={!canEdit || saving}
        onChange={(on) => setDraft(on)}
      />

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
    </section>
  )
}
