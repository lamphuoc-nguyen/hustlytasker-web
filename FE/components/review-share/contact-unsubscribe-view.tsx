"use client"

import { useEffect, useState } from "react"
import { BellOff, CheckCircle2, LinkIcon } from "lucide-react"

import { ApiError, confirmContactUnsubscribe, previewContactUnsubscribe } from "@/lib/api"
import type { ClientContactUnsubscribeResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { GuestCenteredSpinner, GuestFrame, GuestMessageCard } from "@/components/review-share/guest-frame"

type State =
  | { kind: "loading" }
  | { kind: "invalid" }
  | { kind: "error" }
  | { kind: "preview"; preview: ClientContactUnsubscribeResponse }
  | { kind: "done"; maskedEmail: string | null }

/**
 * `/r/contact-unsubscribe?token=` — the opt-out at the foot of every client email sent to an agency's contact (status
 * automation v2, W5-C). Two steps on purpose, like the review-link unsubscribe: the GET only previews and the button
 * POSTs, because some mail clients open every link in a message and a one-click GET would opt out people who never
 * clicked. Only email stops; WhatsApp and Slack carry no link and stay with the agency's settings.
 */
export default function ContactUnsubscribeView({ token }: { token: string | null }) {
  const [state, setState] = useState<State>(token ? { kind: "loading" } : { kind: "invalid" })
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    previewContactUnsubscribe(token)
      .then(({ data }) => {
        if (cancelled) return
        setState(data.unsubscribed ? { kind: "done", maskedEmail: data.maskedEmail } : { kind: "preview", preview: data })
      })
      .catch((err) => {
        if (!cancelled) setState(err instanceof ApiError && err.status === 404 ? { kind: "invalid" } : { kind: "error" })
      })
    return () => {
      cancelled = true
    }
  }, [token])

  async function confirm() {
    if (!token || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const { data } = await confirmContactUnsubscribe(token)
      setState({ kind: "done", maskedEmail: data.maskedEmail })
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setState({ kind: "invalid" })
        return
      }
      setSubmitError(
        err instanceof ApiError && err.status === 429
          ? "Too many attempts. Wait a minute and try again."
          : "Couldn't unsubscribe. Try again."
      )
      setSubmitting(false)
    }
  }

  return (
    <GuestFrame>
      {state.kind === "loading" ? (
        <GuestCenteredSpinner />
      ) : state.kind === "invalid" ? (
        <GuestMessageCard
          icon={LinkIcon}
          title="This unsubscribe link isn't valid"
          description="It may be incomplete. Use the link from your most recent email."
        />
      ) : state.kind === "error" ? (
        <GuestMessageCard title="Something went wrong" description="Check your connection and reload the page." />
      ) : state.kind === "done" ? (
        <GuestMessageCard
          icon={CheckCircle2}
          title="You're unsubscribed"
          description={`${state.maskedEmail ?? "This address"} won't get more update emails from this team.`}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-border bg-card p-8 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <BellOff className="size-5" />
            </span>
            <h1 className="text-lg font-semibold text-foreground">Stop update emails?</h1>
            <p className="text-sm text-muted-foreground">
              {state.preview.maskedEmail ?? "This address"} will stop getting emails about work this team sends you for
              review.
            </p>
            {submitError && (
              <p role="alert" className="text-sm text-destructive">
                {submitError}
              </p>
            )}
            <Button onClick={() => void confirm()} disabled={submitting} className="gap-2">
              {submitting && <Spinner className="size-4" />}
              Unsubscribe
            </Button>
          </div>
        </div>
      )}
    </GuestFrame>
  )
}
