"use client"

import { useCallback, useEffect, useState } from "react"

import { sendPresenceHeartbeat } from "@/lib/api"
import type { PresenceStatus } from "@/lib/api"

/** The backend drops a user from "online" after 5 minutes without a heartbeat. */
const HEARTBEAT_INTERVAL_MS = 30_000
const STATUS_KEY = "ht:presence-status"

function readStoredStatus(): PresenceStatus {
  try {
    return localStorage.getItem(STATUS_KEY) === "AWAY" ? "AWAY" : "ONLINE"
  } catch {
    return "ONLINE"
  }
}

/**
 * The signed-in user's presence: the status they picked (remembered per
 * browser) and a heartbeat that reports it while the dashboard is open.
 */
export function usePresence(enabled: boolean) {
  // Only rendered inside the account dropdown, which isn't mounted during SSR.
  const [status, setStatusState] = useState<PresenceStatus>(() =>
    typeof window === "undefined" ? "ONLINE" : readStoredStatus()
  )

  useEffect(() => {
    if (!enabled) return
    const beat = () => {
      // Best effort — a missed beat only matters after 5 minutes of them.
      sendPresenceHeartbeat(status).catch(() => {})
    }
    beat()
    const timer = window.setInterval(beat, HEARTBEAT_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [enabled, status])

  const setStatus = useCallback((next: PresenceStatus) => {
    setStatusState(next)
    try {
      localStorage.setItem(STATUS_KEY, next)
    } catch {
      // Storage unavailable — the choice lasts until reload.
    }
  }, [])

  return { status, setStatus }
}
