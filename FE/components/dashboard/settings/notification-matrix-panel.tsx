"use client"

import { useEffect, useState } from "react"

import { ApiError, getNotificationDefaults, saveNotificationDefaults } from "@/lib/api"
import type { AgencyNotificationCell, AgencyNotificationChannel, AgencyNotificationEvent } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"

const EVENTS: { event: AgencyNotificationEvent; label: string; group: string }[] = [
  { event: "TASK_ASSIGNED", label: "Task assigned", group: "Assignment" },
  { event: "INTERNAL_REVIEW_REQUESTED", label: "Internal review requested", group: "Internal approvals" },
  { event: "INTERNAL_CHANGES_REQUESTED", label: "Internal changes requested", group: "Internal approvals" },
  { event: "CLIENT_APPROVAL_REQUESTED", label: "Client approval requested", group: "Client approvals" },
  { event: "CLIENT_FEEDBACK_RECEIVED", label: "Client feedback received", group: "Client approvals" },
  { event: "TASK_COMPLETED", label: "Task completed", group: "Delivery" },
]

const CHANNELS: { channel: AgencyNotificationChannel; label: string }[] = [
  { channel: "EMAIL", label: "Email" },
  { channel: "IN_APP", label: "In app" },
  { channel: "SLACK", label: "Slack" },
  { channel: "WHATSAPP", label: "WhatsApp" },
]

type Key = `${AgencyNotificationEvent}|${AgencyNotificationChannel}`
const key = (e: AgencyNotificationEvent, c: AgencyNotificationChannel): Key => `${e}|${c}`

/** Why a cell can't be switched — it has no send behind it. */
function unavailableReason(channel: AgencyNotificationChannel) {
  if (channel === "SLACK" || channel === "WHATSAPP") return "No channel connected — nothing can be sent there yet."
  return "Nothing is sent for this event on this channel yet."
}

/**
 * VX-E18 — Agency settings → Notifications: the agency's defaults for which work events notify by which channel. Honest
 * about its reach: only cells with a real send behind them switch (the rest are greyed with the reason), the matrix
 * covers these six events only, and a person's own settings still win. Column headers switch a whole channel at once.
 */
export default function NotificationMatrixPanel({ profileId, canEdit }: { profileId: string; canEdit: boolean }) {
  const [saved, setSaved] = useState<Map<Key, AgencyNotificationCell> | null>(null)
  const [draft, setDraft] = useState<Map<Key, boolean>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getNotificationDefaults(profileId)
      .then(({ data }) => {
        if (cancelled) return
        setSaved(new Map(data.map((c) => [key(c.event, c.channel), c])))
        setDraft(new Map(data.map((c) => [key(c.event, c.channel), c.enabled])))
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Couldn't load the notification defaults.")
      })
    return () => {
      cancelled = true
    }
  }, [profileId])

  if (error) return <FormAlert variant="error">{error}</FormAlert>
  if (!saved) return <p className="text-sm text-muted-foreground">Loading...</p>

  const changed = [...saved.values()].filter((c) => c.available && draft.get(key(c.event, c.channel)) !== c.enabled)
  const editable = canEdit && !saving

  function setCell(e: AgencyNotificationEvent, c: AgencyNotificationChannel, on: boolean) {
    setDraft((d) => new Map(d).set(key(e, c), on))
  }

  // Quick toggle: every switchable cell of a channel on or off.
  function setColumn(c: AgencyNotificationChannel, on: boolean) {
    setDraft((d) => {
      const next = new Map(d)
      for (const { event } of EVENTS) if (saved!.get(key(event, c))?.available) next.set(key(event, c), on)
      return next
    })
  }

  async function save() {
    const changes: Partial<Record<AgencyNotificationEvent, Partial<Record<AgencyNotificationChannel, boolean>>>> = {}
    for (const c of changed) (changes[c.event] ??= {})[c.channel] = draft.get(key(c.event, c.channel))!
    setSaving(true)
    try {
      const { data } = await saveNotificationDefaults(profileId, changes)
      setSaved(new Map(data.map((c) => [key(c.event, c.channel), c])))
      setDraft(new Map(data.map((c) => [key(c.event, c.channel), c.enabled])))
      toast.add({ type: "success", title: "Notification defaults saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the notification defaults",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Notification event matrix">
      <div>
        <h2 className="font-heading text-lg font-semibold">Notification event matrix</h2>
        {!canEdit && <p className="text-xs text-muted-foreground">Only agency admins can change these.</p>}
      </div>

      <div className="rounded-xl bg-secondary px-4 py-3 text-sm text-secondary-foreground">
        <p className="font-medium">Agency defaults · personal settings are kept</p>
        <p className="mt-1 text-xs">
          Covers these six work events only — comments, deadlines, invitations and billing notices aren&apos;t in it. Someone
          who turned their own email off still gets none. Switching a cell off stops that notice for everyone in the agency.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Event</th>
              {CHANNELS.map(({ channel, label }) => {
                const cells = EVENTS.map(({ event }) => saved.get(key(event, channel))).filter((c) => c?.available)
                const all = cells.length > 0 && cells.every((c) => draft.get(key(c!.event, channel)))
                return (
                  <th key={channel} className="w-24 py-2 text-center font-medium">
                    <span className="flex flex-col items-center gap-1">
                      {label}
                      {cells.length > 0 ? (
                        <Checkbox
                          aria-label={`All ${label}`}
                          checked={all}
                          disabled={!editable}
                          onCheckedChange={(on) => setColumn(channel, on === true)}
                        />
                      ) : (
                        <span className="text-[10px] font-normal">not connected</span>
                      )}
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {EVENTS.map(({ event, label, group }, i) => (
              <tr key={event} className="border-b border-border">
                <td className="py-2.5 pr-3">
                  {(i === 0 || EVENTS[i - 1].group !== group) && (
                    <span className="block text-[10px] font-medium tracking-wide text-muted-foreground uppercase">{group}</span>
                  )}
                  {label}
                </td>
                {CHANNELS.map(({ channel, label: channelLabel }) => {
                  const cell = saved.get(key(event, channel))
                  const available = !!cell?.available
                  return (
                    <td key={channel} className="py-2.5 text-center">
                      <span
                        className={cn("inline-flex", !available && "opacity-40")}
                        title={available ? undefined : unavailableReason(channel)}
                      >
                        <Checkbox
                          aria-label={`${label} by ${channelLabel}`}
                          checked={available && !!draft.get(key(event, channel))}
                          disabled={!available || !editable}
                          onCheckedChange={(on) => setCell(event, channel, on === true)}
                        />
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Greyed cells have nothing behind them yet: the event doesn&apos;t send on that channel, and Slack and WhatsApp need a
        connected channel — none can be connected yet.
      </p>

      {canEdit && (
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={changed.length === 0 || saving}
            onClick={() => setDraft(new Map([...saved.values()].map((c) => [key(c.event, c.channel), c.enabled])))}
          >
            Cancel
          </Button>
          <Button disabled={changed.length === 0 || saving} onClick={() => void save()}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </div>
      )}
    </section>
  )
}
