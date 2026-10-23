"use client"

import { useEffect, useId, useState } from "react"

import { ApiError, getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import type { ClientDownloadPolicy } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { toast } from "@/components/ui/toast"

const OPTIONS: { value: ClientDownloadPolicy; title: string; description: string }[] = [
  {
    value: "ALWAYS",
    title: "Always allow",
    description: "Clients may download any deliverable they can already see, approved or not.",
  },
  {
    value: "AFTER_APPROVAL",
    title: "After approval",
    description:
      "Clients may download a deliverable once they have approved it — on the review link or in the portal. Until then the review link says downloads open on approval.",
  },
  {
    value: "MANUAL",
    title: "Manual access",
    description:
      "Nothing is downloadable, including approved work, until someone on your team opens downloads for that task from its review page.",
  },
]

/**
 * VX-R02 — Agency settings → Client portal: the one rule for when a client may download a deliverable. It covers both
 * client-facing surfaces (the /r/ review link and the portal's Files tab); a link your team makes by hand on the Files
 * page keeps its own settings.
 */
export default function DownloadPolicyPanel({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const name = useId()
  const [saved, setSaved] = useState<ClientDownloadPolicy | null>(null)
  const [draft, setDraft] = useState<ClientDownloadPolicy | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getWorkspaceSettings(workspaceId)
      .then(({ data }) => {
        if (cancelled) return
        setSaved(data.clientDownloadPolicy)
        setDraft(data.clientDownloadPolicy)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Couldn't load the download policy.")
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  if (loadError) return <FormAlert variant="error">{loadError}</FormAlert>
  if (!saved || !draft) return <p className="text-sm text-muted-foreground">Loading…</p>

  const dirty = draft !== saved

  async function save() {
    if (!draft) return
    setSaving(true)
    try {
      // Only this panel's field — the loaded settings also carry the review policies, and sending a stale copy of
      // those would undo a change saved on another tab meanwhile.
      const { data } = await updateWorkspaceSettings(workspaceId, { clientDownloadPolicy: draft })
      setSaved(data.clientDownloadPolicy)
      setDraft(data.clientDownloadPolicy)
      toast.add({ type: "success", title: "Download policy saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the download policy",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-4" aria-label="Download policy">
      <div>
        <div className="flex items-center gap-1.5">
          <h2 className="font-heading text-lg font-semibold">Download policy</h2>
          <HelpTip
            topic="Download policy"
            content={[
              "When clients of this folder may download a deliverable — on the review link and in the portal.",
              "Downloads are the original file. Video is streamed either way, so this doesn't stop a client recording their screen — it decides whether we hand them the master.",
            ]}
          />
        </div>
        {!canEdit && <p className="text-xs text-muted-foreground">Only the folder&apos;s Owners and Supervisors can change this.</p>}
      </div>

      <div className="flex flex-col gap-3" role="radiogroup" aria-label="Download policy">
        {OPTIONS.map((option) => {
          const selected = draft === option.value
          const id = `${name}-${option.value}`
          const editable = canEdit && !saving
          return (
            // The whole card selects the option: the label stretches over it, and the (?) sits above the stretch.
            <div
              key={option.value}
              className={cn(
                "relative flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors",
                selected && "border-primary",
                editable && "hover:border-ring"
              )}
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                disabled={!canEdit || saving}
                onChange={() => setDraft(option.value)}
                aria-describedby={`${id}-help`}
                className="size-4 accent-primary"
              />
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor={id}
                  className={cn(
                    "text-sm font-semibold after:absolute after:inset-0 after:rounded-xl",
                    editable ? "cursor-pointer" : "cursor-default"
                  )}
                >
                  {option.title}
                </label>
                <HelpTip topic={option.title} content={option.description} descriptionId={`${id}-help`} className="z-10" />
              </div>
            </div>
          )
        })}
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
    </section>
  )
}
