"use client"

import { useId, useState } from "react"
import { Lock } from "lucide-react"

import { ApiError, setClientRequireLinkPassword } from "@/lib/api"
import type { ClientResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
import { HelpTip } from "@/components/ui/help-tip"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"

/**
 * VX-R08 — one brand's overrides of how its client work behaves. Only rules the product can actually apply live here
 * as switches; the rest are shown with a lock and the reason, so nobody saves a value that does nothing.
 *
 * <p>Brand-scoped on purpose: it sits beside this brand's links, because that is what it governs. The agency-wide
 * review policies stay in Agency settings, and there is no inheritance between the two yet — each rule says its own
 * scope in its description rather than implying a chain.
 */
export default function ClientWorkflowOverrides({
  workspaceId,
  client,
  canEdit,
  onClientChange,
}: {
  workspaceId: string
  client: ClientResponse
  /** Profile admins only — the backend refuses the rest anyway. */
  canEdit: boolean
  onClientChange: (client: ClientResponse) => void
}) {
  const [saving, setSaving] = useState(false)

  async function setRequirePassword(next: boolean) {
    setSaving(true)
    try {
      const { data } = await setClientRequireLinkPassword(workspaceId, client.id, next)
      onClientChange(data)
      toast.add({
        type: "success",
        title: next ? "Links for this brand now need a password" : "Password no longer required",
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't change the rule",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Client workflow overrides">
      <div className="flex items-center gap-1.5">
        <h3 className="text-sm font-semibold">Client workflow overrides</h3>
        <HelpTip
          topic="Client workflow overrides"
          content={[
            `Rules for ${client.name} only.`,
            "Locked rules aren't built yet, so nothing is saved for them. The folder's review rules live in Folder settings; these override nothing there.",
          ]}
        />
      </div>

      <OverrideRow
        title="Require a password for shared links"
        // Both positions, whichever is on: the switch itself shows the state.
        description={[
          "On — a portal or review link for this brand only opens once it has a password, and an existing one can't be removed.",
          "Off — links for this brand open without one. Setting a password stays available per link.",
        ]}
        checked={!!client.requireLinkPassword}
        disabled={!canEdit || saving}
        onChange={(next) => void setRequirePassword(next)}
      />

      <OverrideRow
        title="Review window"
        description="Nothing closes or approves a client review on a timer, so there's no window to set. Work waits for the client until someone on your team acts."
        checked={false}
        disabled
        locked
        onChange={() => {}}
      />
      <OverrideRow
        title="Reminder before review window closes"
        description="Needs the window above. Clients aren't sent reminders today — the only deadline reminder goes to the editor assigned to a task."
        checked={false}
        disabled
        locked
        onChange={() => {}}
      />

      <p className="text-xs text-muted-foreground">Locked rules aren&apos;t built yet.</p>
    </section>
  )
}

function OverrideRow({
  title,
  description,
  checked,
  disabled,
  locked = false,
  onChange,
}: {
  title: string
  /** What the rule does — shown in the title's help tip, and kept as the switch's accessible description. */
  description: string | string[]
  checked: boolean
  disabled: boolean
  /** Not offered at all — shown, with a lock, so people know what the row would mean. */
  locked?: boolean
  onChange: (on: boolean) => void
}) {
  const id = useId()
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-3",
        locked && "opacity-70"
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium">
          {title}
          {locked && <Lock className="size-3.5 text-muted-foreground" aria-label="Not available" />}
        </label>
        <HelpTip topic={title} content={description} descriptionId={`${id}-description`} />
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-describedby={`${id}-description`}
      />
    </div>
  )
}
