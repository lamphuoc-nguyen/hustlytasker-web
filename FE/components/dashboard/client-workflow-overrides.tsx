"use client"

import { useId, useState } from "react"
import { Lock } from "lucide-react"

import { ApiError, setClientRequireLinkPassword } from "@/lib/api"
import type { ClientResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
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
      <div>
        <h3 className="text-sm font-semibold">Client workflow overrides</h3>
        <p className="text-xs text-muted-foreground">Rules for {client.name} only.</p>
      </div>

      <OverrideRow
        title="Require a password for shared links"
        description={
          client.requireLinkPassword
            ? "On — a portal or review link for this brand only opens once it has a password, and an existing one can't be removed."
            : "Off — links for this brand open without one. Setting a password stays available per link."
        }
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

      <p className="text-xs text-muted-foreground">
        Locked rules aren&apos;t built yet, so nothing is saved for them. Agency-wide review rules live in Agency
        settings; these override nothing there.
      </p>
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
  description: string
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
        "flex items-start justify-between gap-4 rounded-xl border border-border bg-card p-3",
        locked && "opacity-70"
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium">
          {title}
          {locked && <Lock className="size-3.5 text-muted-foreground" aria-label="Not available" />}
        </label>
        <p id={`${id}-description`} className="text-xs text-muted-foreground">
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
    </div>
  )
}
