"use client"

import { useId, useMemo, useState } from "react"

import { ApiError, updateMyTimeZone } from "@/lib/api"
import { describeTimeZone, sameTimeZone, viewerTimeZone } from "@/lib/deadline"
import { publishCurrentUser, useCurrentUser } from "@/lib/hooks/use-current-user"
import { isTimeZoneManual, setTimeZoneManual, timeZoneOptions } from "@/lib/time-zone-sync"
import { Card } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"

/** The select's "follow this browser" choice. */
const AUTO = "__auto__"

const selectClass =
  "h-9 w-full max-w-80 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"

/**
 * V103 — "Time zone" on the profile page: the zone the server writes this person's deadline notices, e-mails and
 * exports in. It follows this browser's zone on its own (lib/time-zone-sync.ts); picking one here keeps it, and stops
 * that sync in this browser. Deadlines on screen always use the browser's zone.
 */
export default function TimeZoneCard() {
  const { user, loading } = useCurrentUser()
  const selectId = useId()
  const helpId = `${selectId}-help`
  const browserZone = viewerTimeZone()
  const [saving, setSaving] = useState(false)
  // What this card last chose; until then the flag stored in this browser.
  const [manualChoice, setManualChoice] = useState<boolean | null>(null)
  const manual = manualChoice ?? (user ? isTimeZoneManual(user.id) : false)

  const saved = user?.timeZone ?? null
  const zones = useMemo(() => timeZoneOptions([saved, browserZone]), [saved, browserZone])
  // Show the option the browser lists for the saved zone (its name for an alias may differ).
  const savedOption = useMemo(
    () => (!saved || zones.includes(saved) ? saved : (zones.find((zone) => sameTimeZone(zone, saved)) ?? saved)),
    [saved, zones]
  )
  const value = manual && savedOption ? savedOption : AUTO

  // An API before V103 has no zone on the account: nothing to show or change.
  if (!loading && user && !("timeZone" in user)) return null

  async function change(next: string) {
    if (!user) return
    const zone = next === AUTO ? browserZone : next
    setSaving(true)
    try {
      const { data } = await updateMyTimeZone({ timeZone: zone })
      setTimeZoneManual(user.id, next !== AUTO)
      setManualChoice(next !== AUTO)
      publishCurrentUser(data)
      toast.add({ type: "success", title: "Time zone saved", description: describeTimeZone(zone) })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save your time zone",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-center gap-1.5">
        <h2 className="font-heading text-base font-semibold">Time zone</h2>
        <HelpTip
          topic="Time zone"
          content="Deadline reminders, e-mails and exports use this zone. Deadlines on screen always show in this browser's time zone."
          descriptionId={helpId}
        />
      </div>
      {loading || !user ? (
        <Skeleton className="h-9 w-64" />
      ) : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={selectId} className="text-sm font-medium">
            Your time zone
          </label>
          <select
            id={selectId}
            className={selectClass}
            value={value}
            disabled={saving}
            aria-describedby={helpId}
            onChange={(e) => void change(e.target.value)}
          >
            <option value={AUTO}>Automatic — this browser ({describeTimeZone(browserZone)})</option>
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {describeTimeZone(zone)}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            {manual && savedOption
              ? "Picked by hand — this browser won't change it."
              : saved
                ? `Saved as ${describeTimeZone(saved)}.`
                : "Not saved yet — it follows this browser."}
          </p>
        </div>
      )}
    </Card>
  )
}
