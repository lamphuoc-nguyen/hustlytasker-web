"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, Clock, LinkIcon } from "lucide-react"

import { ApiError, CLIENT_INVITE_UNAVAILABLE, openClientInvite } from "@/lib/api"
import type { ClientInviteLandingResponse, ShareContentBrand } from "@/lib/api"
import { GuestCenteredSpinner, GuestFrame, GuestMessageCard } from "@/components/review-share/guest-frame"

type State =
  | { kind: "loading" }
  | { kind: "redirecting" }
  | { kind: "nothing"; landing: ClientInviteLandingResponse }
  | { kind: "invalid" }
  | { kind: "busy" }
  | { kind: "error" }

/**
 * Each open mints a guest session, so one page visit opens the link once — React may run an effect twice in
 * development, and both runs must share the one request. A failed open is forgotten, so "Try again" asks afresh.
 */
const openings = new Map<string, Promise<ClientInviteLandingResponse>>()

function openOnce(token: string): Promise<ClientInviteLandingResponse> {
  let opening = openings.get(token)
  if (!opening) {
    opening = openClientInvite(token)
    openings.set(token, opening)
    opening.catch(() => openings.delete(token))
  }
  return opening
}

/** The agency that sent the link: its name and mark in the header, before there is any review content to brand. */
function landingBrand(landing: ClientInviteLandingResponse | null): ShareContentBrand | null {
  if (!landing?.agencyName) return null
  return {
    agencyName: landing.agencyName,
    logoUrl: landing.agencyLogoUrl,
    accent: null,
    showAgencyBranding: true,
    hideProductMark: false,
  }
}

/**
 * `/r/i/{token}` — a client contact's personal review link (status automation v2, W5-C). Nothing to type: the link
 * names the person, so a ready review opens straight away as them, the same way the typed-name step would have.
 */
export default function ClientInviteLandingView({ token }: { token: string }) {
  const router = useRouter()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<State>({ kind: "loading" })

  useEffect(() => {
    let cancelled = false
    openOnce(token)
      .then((landing) => {
        if (cancelled) return
        if (landing.status === "READY" && landing.slug) {
          setState({ kind: "redirecting" })
          // Replace, so Back doesn't land here and open the link (and a new session) again.
          router.replace(`/r/${encodeURIComponent(landing.slug)}`)
        } else {
          setState({ kind: "nothing", landing })
        }
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof ApiError && (err.code === CLIENT_INVITE_UNAVAILABLE || err.status === 404)) {
          setState({ kind: "invalid" })
        } else if (err instanceof ApiError && err.status === 429) {
          setState({ kind: "busy" })
        } else {
          setState({ kind: "error" })
        }
      })
    return () => {
      cancelled = true
    }
  }, [token, attempt, router])

  function retry() {
    setState({ kind: "loading" })
    setAttempt((n) => n + 1)
  }

  const brand = landingBrand(state.kind === "nothing" ? state.landing : null)

  return (
    <GuestFrame brand={brand}>
      {state.kind === "loading" || state.kind === "redirecting" ? (
        <div role="status" aria-label="Opening your review" className="flex flex-1 flex-col">
          <GuestCenteredSpinner />
        </div>
      ) : state.kind === "nothing" ? (
        <GuestMessageCard
          icon={Clock}
          title={state.landing.name ? `Hi ${state.landing.name}` : "Nothing to review yet"}
          description="Nothing to review yet — we'll message you when it's ready."
        />
      ) : state.kind === "invalid" ? (
        <GuestMessageCard
          icon={LinkIcon}
          title="This link is no longer valid"
          description="Ask your contact to send you a new one."
        />
      ) : state.kind === "busy" ? (
        <GuestMessageCard
          icon={AlertTriangle}
          title="Too many attempts"
          description="Wait a minute and try again."
          actionLabel="Try again"
          onAction={retry}
        />
      ) : (
        <GuestMessageCard
          icon={AlertTriangle}
          title="Couldn't open this link"
          description="Check your connection and try again."
          actionLabel="Try again"
          onAction={retry}
        />
      )}
    </GuestFrame>
  )
}
