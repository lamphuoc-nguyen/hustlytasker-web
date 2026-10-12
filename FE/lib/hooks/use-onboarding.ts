"use client"

import { useCallback, useEffect, useSyncExternalStore } from "react"

import { getOnboarding } from "@/lib/api"
import type { OnboardingProgress } from "@/lib/api"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"

/** A fresher answer is asked for at most this often (the page coming back into focus is the usual trigger). */
const STALE_MS = 30_000

// One cached answer per agency, shared by every reader (the top bar's chip and Global View's card).
const cache = new Map<string, { progress: OnboardingProgress; at: number }>()
const inFlight = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((l) => l())
}

function load(profileId: string, force = false): Promise<void> {
  const cached = cache.get(profileId)
  if (!force && cached && Date.now() - cached.at < STALE_MS) return Promise.resolve()
  const running = inFlight.get(profileId)
  if (running) return running
  const request = getOnboarding(profileId)
    .then(({ data }) => {
      cache.set(profileId, { progress: data, at: Date.now() })
      notify()
    })
    .catch(() => {
      // No checklist rather than a broken one — it's guidance, not a gate.
    })
    .finally(() => inFlight.delete(profileId))
  inFlight.set(profileId, request)
  return request
}

const PANEL_STATES = ["open", "closed"] as const

/**
 * VX-E02 — the getting-started checklist for the active agency: progress from the server (it follows the real work,
 * so there's nothing to save), and whether this browser has the panel open. Closing never loses progress; the top
 * bar's "Getting started" chip opens it again.
 */
export function useOnboarding(profileId: string | null) {
  const subscribe = useCallback((onChange: () => void) => {
    listeners.add(onChange)
    return () => {
      listeners.delete(onChange)
    }
  }, [])
  const progress = useSyncExternalStore(
    subscribe,
    () => (profileId ? (cache.get(profileId)?.progress ?? null) : null),
    () => null
  )
  const [panel, setPanel] = useStoredPreference(`velox-onboarding:${profileId ?? "none"}`, "open", PANEL_STATES)

  useEffect(() => {
    if (!profileId) return
    void load(profileId)
    const onFocus = () => void load(profileId)
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [profileId])

  const done = progress
    ? [progress.brand, progress.deliverable, progress.clientAccess, progress.clientFeedback].filter(Boolean).length
    : 0
  const refresh = useCallback(() => (profileId ? load(profileId, true) : Promise.resolve()), [profileId])

  return {
    progress,
    done,
    total: 4,
    complete: progress != null && done === 4,
    open: panel === "open",
    setOpen: (open: boolean) => setPanel(open ? "open" : "closed"),
    refresh,
  }
}
