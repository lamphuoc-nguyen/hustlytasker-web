"use client"

import { useEffect, useState } from "react"
import { Lock } from "lucide-react"

import { getNotificationDefaults, saveNotificationDefaults } from "@/lib/api"
import type { AgencyNotificationCell, AgencyNotificationChannel, AgencyNotificationEvent } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  matrixRows,
  switchableCells,
  type MatrixRow,
} from "@/components/dashboard/settings/notification-matrix"

const CHANNELS: { channel: AgencyNotificationChannel; label: string }[] = [
  { channel: "EMAIL", label: "Email" },
  { channel: "IN_APP", label: "In app" },
  { channel: "SLACK", label: "Slack" },
  { channel: "WHATSAPP", label: "WhatsApp" },
]

/** Why a locked cell can't be switched. */
const ALWAYS_ON = "Always on — required by the workflow"

type Key = `${AgencyNotificationEvent}|${AgencyNotificationChannel}`
const key = (e: AgencyNotificationEvent, c: AgencyNotificationChannel): Key => `${e}|${c}`

/** Why a cell can't be switched — it has no send behind it. */
function unavailableReason(channel: AgencyNotificationChannel) {
  if (channel === "SLACK" || channel === "WHATSAPP") return "No channel connected — nothing can be sent there yet."
  return "Nothing is sent for this event on this channel yet."
}

/**
 * VX-E18 — Agency settings → Notifications: the agency's defaults for which work events notify by which channel. Honest
 * about its reach: only cells with a real send behind them switch (the rest are greyed with the reason), rows the
 * workflow depends on are shown always on and never switched (status automation v2, `locked`), and a person's own
 * settings still win. Column headers switch a whole channel at once.
 */
export default function NotificationMatrixPanel({ profileId, canEdit }: { profileId: string; canEdit: boolean }) {
  const [cells, setCells] = useState<AgencyNotificationCell[] | null>(null)
  const [draft, setDraft] = useState<Map<Key, boolean>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function load(data: AgencyNotificationCell[]) {
    setCells(data)
    setDraft(new Map(data.map((c) => [key(c.event, c.channel), c.enabled])))
  }

  useEffect(() => {
    let cancelled = false
    getNotificationDefaults(profileId)
      .then(({ data }) => {
        if (!cancelled) load(data)
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, "Couldn't load the notification defaults."))
      })
    return () => {
      cancelled = true
    }
  }, [profileId])

  if (error) return <FormAlert variant="error">{error}</FormAlert>
  if (!cells) return <p className="text-sm text-muted-foreground">Loading...</p>

  const saved = new Map(cells.map((c) => [key(c.event, c.channel), c]))
  const rows = matrixRows(cells)
  // Locked and unavailable cells are never sent — the backend refuses them (400).
  const switchable = switchableCells(cells)
  const changed = switchable.filter((c) => draft.get(key(c.event, c.channel)) !== c.enabled)
  const editable = canEdit && !saving

  function setCell(e: AgencyNotificationEvent, c: AgencyNotificationChannel, on: boolean) {
    setDraft((d) => new Map(d).set(key(e, c), on))
  }

  // Quick toggle: every switchable cell of a channel on or off.
  function setColumn(c: AgencyNotificationChannel, on: boolean) {
    setDraft((d) => {
      const next = new Map(d)
      for (const cell of switchable) if (cell.channel === c) next.set(key(cell.event, c), on)
      return next
    })
  }

  async function save() {
    const changes: Partial<Record<AgencyNotificationEvent, Partial<Record<AgencyNotificationChannel, boolean>>>> = {}
    for (const c of changed) (changes[c.event] ??= {})[c.channel] = draft.get(key(c.event, c.channel))!
    setSaving(true)
    try {
      const { data } = await saveNotificationDefaults(profileId, changes)
      load(data)
      toast.add({ type: "success", title: "Notification defaults saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the notification defaults",
        description: apiErrorMessage(err, "Nothing was changed. Try again."),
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
          Covers the work events below — comments, invitations and billing notices aren&apos;t in it. Someone who turned
          their own email off still gets none. Switching a cell off stops that notice for everyone in the agency. Rows
          marked Always on are part of the workflow and can&apos;t be switched off.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Event</th>
              {CHANNELS.map(({ channel, label }) => {
                const column = switchable.filter((c) => c.channel === channel)
                const all = column.length > 0 && column.every((c) => draft.get(key(c.event, channel)))
                const anyAvailable = cells.some((c) => c.channel === channel && c.available)
                return (
                  <th key={channel} className="w-24 py-2 text-center font-medium">
                    <span className="flex flex-col items-center gap-1">
                      {label}
                      {column.length > 0 ? (
                        <Checkbox
                          aria-label={`All ${label}`}
                          checked={all}
                          disabled={!editable}
                          onCheckedChange={(on) => setColumn(channel, on === true)}
                        />
                      ) : (
                        <span className="text-[10px] font-normal">{anyAvailable ? "always on" : "not connected"}</span>
                      )}
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.event} className="border-b border-border">
                <td className="py-2.5 pr-3">
                  {(i === 0 || rows[i - 1].group !== row.group) && (
                    <span className="block text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                      {row.group}
                    </span>
                  )}
                  <span className="flex flex-wrap items-center gap-1.5">
                    {row.label}
                    {row.locked && (
                      <Badge variant="secondary" size="sm">
                        Always on
                      </Badge>
                    )}
                  </span>
                  {row.hint && <span className="block text-xs text-muted-foreground">{row.hint}</span>}
                </td>
                {CHANNELS.map(({ channel, label: channelLabel }) => (
                  <td key={channel} className="py-2.5 text-center">
                    <MatrixCell
                      row={row}
                      channel={channel}
                      channelLabel={channelLabel}
                      cell={saved.get(key(row.event, channel))}
                      checked={!!draft.get(key(row.event, channel))}
                      editable={editable}
                      onChange={(on) => setCell(row.event, channel, on)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Greyed cells have nothing behind them yet: the event doesn&apos;t send on that channel, and Slack and WhatsApp need a
        connected channel — none can be connected yet. Cells with a lock always send.
      </p>

      {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {changed.length > 0 && (
            <span className="mr-auto text-xs text-muted-foreground" role="status">
              Unsaved changes
            </span>
          )}
          <Button
            variant="outline"
            disabled={changed.length === 0 || saving}
            onClick={() => setDraft(new Map(cells.map((c) => [key(c.event, c.channel), c.enabled])))}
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

function MatrixCell({
  row,
  channel,
  channelLabel,
  cell,
  checked,
  editable,
  onChange,
}: {
  row: MatrixRow
  channel: AgencyNotificationChannel
  channelLabel: string
  cell: AgencyNotificationCell | undefined
  checked: boolean
  editable: boolean
  onChange: (on: boolean) => void
}) {
  const available = !!cell?.available

  if (available && cell?.locked) {
    // Fixed on: shown checked, never switchable, and never part of a save.
    return (
      <Tooltip>
        <TooltipTrigger render={<span className="inline-flex items-center gap-1" />}>
          <Checkbox aria-label={`${row.label} by ${channelLabel}: ${ALWAYS_ON.toLowerCase()}`} checked disabled />
          <Lock className="size-3 text-muted-foreground" aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>{ALWAYS_ON}</TooltipContent>
      </Tooltip>
    )
  }

  return (
    <span
      className={cn("inline-flex", !available && "opacity-40")}
      title={available ? undefined : unavailableReason(channel)}
    >
      <Checkbox
        aria-label={`${row.label} by ${channelLabel}`}
        checked={available && checked}
        disabled={!available || !editable}
        onCheckedChange={(on) => onChange(on === true)}
      />
    </span>
  )
}
