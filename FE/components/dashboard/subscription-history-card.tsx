"use client"

import { useEffect, useState } from "react"
import { History } from "lucide-react"

import { formatDateLabel } from "@/lib/format-invitation"
import { ApiError, getSubscriptionEvents } from "@/lib/api"
import type { SubscriptionEventResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"

const EVENT_LABELS: Record<string, string> = {
  trial_started: "Free trial started",
  checkout_started: "Checkout started",
  plan_upgraded: "Plan upgraded",
  plan_downgrade_scheduled: "Downgrade scheduled",
  cancel_requested: "Cancellation requested",
  canceled: "Plan canceled",
  cancel_revoked: "Cancellation taken back",
  gateway_detached: "Previous payment subscription closed",
  code_redeemed: "Code redeemed",
}

const SOURCE_LABELS: Record<string, string> = {
  USER: "by your team",
  WEBHOOK: "by the payment provider",
  PADDLE: "by the payment provider",
  ADMIN: "by support",
  SYSTEM: "automatically",
}

function humanize(value: string): string {
  const spaced = value.replace(/_/g, " ").toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

const PREVIEW_COUNT = 5

/** The subscription's state changes, newest first. Team OWNER only (the endpoint is OWNER-guarded). */
export default function SubscriptionHistoryCard({ profileId }: { profileId: string }) {
  const [events, setEvents] = useState<SubscriptionEventResponse[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    getSubscriptionEvents(profileId)
      .then(({ data }) => {
        if (!cancelled) setEvents(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Couldn't load the plan history.")
      })
    return () => {
      cancelled = true
    }
  }, [profileId])

  const visible = events ? (expanded ? events : events.slice(0, PREVIEW_COUNT)) : []

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <History className="size-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground">Plan history</h2>
      </div>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !events ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          Loading…
        </div>
      ) : events.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing has happened to this plan yet.</p>
      ) : (
        <>
          <ol className="flex flex-col divide-y divide-border">
            {visible.map((event) => {
              const transition =
                event.fromStatus && event.toStatus && event.fromStatus !== event.toStatus
                  ? `${humanize(event.fromStatus)} → ${humanize(event.toStatus)}`
                  : event.toStatus
                    ? humanize(event.toStatus)
                    : null
              const source = event.source ? (SOURCE_LABELS[event.source] ?? humanize(event.source)) : null
              return (
                <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                  <div className="min-w-0">
                    <p className="text-sm text-foreground">
                      {EVENT_LABELS[event.type] ?? humanize(event.type)}
                      {source && <span className="text-muted-foreground"> {source}</span>}
                    </p>
                    {(transition || event.note) && (
                      <p className="text-xs text-muted-foreground">{[transition, event.note].filter(Boolean).join(" · ")}</p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatDateLabel(event.occurredAt)}</span>
                </li>
              )
            })}
          </ol>
          {events.length > PREVIEW_COUNT && (
            <Button variant="ghost" size="sm" className="self-start" onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Show less" : `Show all ${events.length}`}
            </Button>
          )}
        </>
      )}
    </Card>
  )
}
