"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { cn } from "@/lib/utils"
import { ApiError, getNotificationPreferences, updateNotificationPreferences } from "@/lib/api"
import type { EmailDigestMode } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const DIGEST_OPTIONS: { value: EmailDigestMode; label: string }[] = [
  { value: "REALTIME", label: "Realtime" },
  { value: "HOURLY", label: "Hourly" },
  { value: "DAILY", label: "Daily" },
  { value: "OFF", label: "Off" },
]

/** The email switch keeps its explanation as its accessible description (the text sits in the label's tip). */
const EMAIL_SWITCH_ID = "notification-email-enabled"

const HOUR_ITEMS = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: `${String(h).padStart(2, "0")}:00`,
}))

export default function NotificationPreferencesView() {
  const [emailEnabled, setEmailEnabled] = useState(true)
  const [digestMode, setDigestMode] = useState<EmailDigestMode>("REALTIME")
  const [quietStart, setQuietStart] = useState<number | null>(null)
  const [quietEnd, setQuietEnd] = useState<number | null>(null)

  const [draftStart, setDraftStart] = useState<string>("")
  const [draftEnd, setDraftEnd] = useState<string>("")

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingQuietHours, setSavingQuietHours] = useState(false)

  useEffect(() => {
    let cancelled = false
    getNotificationPreferences()
      .then((res) => {
        if (cancelled) return
        setEmailEnabled(res.data.emailEnabled)
        setDigestMode(res.data.emailDigestMode)
        setQuietStart(res.data.quietHoursStart)
        setQuietEnd(res.data.quietHoursEnd)
        setDraftStart(res.data.quietHoursStart != null ? String(res.data.quietHoursStart) : "")
        setDraftEnd(res.data.quietHoursEnd != null ? String(res.data.quietHoursEnd) : "")
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load preferences.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function saveEmailEnabled(next: boolean) {
    setEmailEnabled(next)
    try {
      await updateNotificationPreferences({ emailEnabled: next })
    } catch (err) {
      setEmailEnabled(!next)
      toast.add({
        type: "error",
        title: "Couldn't save that",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    }
  }

  async function saveDigestMode(next: EmailDigestMode) {
    const prev = digestMode
    setDigestMode(next)
    try {
      await updateNotificationPreferences({ emailDigestMode: next })
    } catch (err) {
      setDigestMode(prev)
      toast.add({
        type: "error",
        title: "Couldn't save that",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    }
  }

  const quietHoursDirty = draftStart !== (quietStart != null ? String(quietStart) : "") ||
    draftEnd !== (quietEnd != null ? String(quietEnd) : "")

  async function saveQuietHours() {
    if (draftStart === "" || draftEnd === "") return
    setSavingQuietHours(true)
    try {
      const { data } = await updateNotificationPreferences({
        quietHoursStart: Number(draftStart),
        quietHoursEnd: Number(draftEnd),
      })
      setQuietStart(data.quietHoursStart)
      setQuietEnd(data.quietHoursEnd)
      toast.add({ type: "success", title: "Quiet hours saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save quiet hours",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setSavingQuietHours(false)
    }
  }

  async function clearQuietHours() {
    setSavingQuietHours(true)
    try {
      await updateNotificationPreferences({ clearQuietHours: true })
      setQuietStart(null)
      setQuietEnd(null)
      setDraftStart("")
      setDraftEnd("")
      toast.add({ type: "success", title: "Quiet hours cleared" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't clear quiet hours",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setSavingQuietHours(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        <Link
          href="/dashboard/notifications"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Notifications
        </Link>
        <div className="mt-1 flex items-center gap-1.5">
          <h1 className="font-heading text-2xl font-semibold text-foreground">Notification preferences</h1>
          <HelpTip
            topic="Notification preferences"
            content="These control your email notifications. In-app notifications (the bell) always come through."
          />
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : (
        <div className="flex flex-col gap-4">
          <Card className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-1.5">
              <label htmlFor={EMAIL_SWITCH_ID} className="text-sm font-semibold text-foreground">
                Email notifications
              </label>
              <HelpTip
                topic="Email notifications"
                content="Turn off to stop every email — the bell still updates."
                descriptionId={`${EMAIL_SWITCH_ID}-description`}
              />
            </div>
            <Switch
              id={EMAIL_SWITCH_ID}
              checked={emailEnabled}
              onCheckedChange={saveEmailEnabled}
              aria-describedby={`${EMAIL_SWITCH_ID}-description`}
            />
          </Card>

          <Card className={cn("flex flex-col gap-3 p-5", !emailEnabled && "opacity-50")}>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-foreground">Digest frequency</p>
              <HelpTip topic="Digest frequency" content="How often we bundle notifications into an email." />
            </div>
            <div className="flex gap-1 rounded-lg bg-muted/60 p-1">
              {DIGEST_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!emailEnabled}
                  onClick={() => saveDigestMode(opt.value)}
                  className={cn(
                    "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed",
                    digestMode === opt.value
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </Card>

          <Card className={cn("flex flex-col gap-3 p-5", !emailEnabled && "opacity-50")}>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-foreground">Quiet hours</p>
              <HelpTip
                topic="Quiet hours"
                content="No emails during this window. A start after the end is fine — it wraps past midnight."
              />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Start</label>
                <Select
                  items={HOUR_ITEMS}
                  value={draftStart}
                  onValueChange={(v) => v && setDraftStart(v)}
                  disabled={!emailEnabled}
                >
                  <SelectTrigger className="w-28 justify-between">
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {HOUR_ITEMS.map((h) => (
                      <SelectItem key={h.value} value={h.value}>
                        {h.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">End</label>
                <Select
                  items={HOUR_ITEMS}
                  value={draftEnd}
                  onValueChange={(v) => v && setDraftEnd(v)}
                  disabled={!emailEnabled}
                >
                  <SelectTrigger className="w-28 justify-between">
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {HOUR_ITEMS.map((h) => (
                      <SelectItem key={h.value} value={h.value}>
                        {h.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                size="sm"
                disabled={!emailEnabled || !quietHoursDirty || draftStart === "" || draftEnd === "" || savingQuietHours}
                onClick={saveQuietHours}
              >
                Save
              </Button>
              {(quietStart != null || quietEnd != null) && (
                <Button variant="ghost" size="sm" disabled={!emailEnabled || savingQuietHours} onClick={clearQuietHours}>
                  Clear
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
