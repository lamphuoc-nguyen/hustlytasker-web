"use client"

import { useEffect, useState } from "react"

import { getEntitlements } from "@/lib/api"
import type { EntitlementsResponse } from "@/lib/api"

/**
 * What the active profile's plan allows, for locking UI the way the backend's `requireFeature` gates it. Before the
 * enforcement start date the backend lets every feature through, so nothing reads as locked then either.
 */
export function useEntitlements(profileId: string | null) {
  const [result, setResult] = useState<{ profileId: string; data: EntitlementsResponse | null } | null>(null)
  const current = result && result.profileId === profileId ? result : null

  useEffect(() => {
    if (!profileId) return
    let cancelled = false
    getEntitlements(profileId)
      .then((res) => {
        if (!cancelled) setResult({ profileId, data: res.data })
      })
      .catch(() => {
        // Unknown plan: nothing is shown as locked — the backend still gates the action itself.
        if (!cancelled) setResult({ profileId, data: null })
      })
    return () => {
      cancelled = true
    }
  }, [profileId])

  const entitlements = current?.data ?? null
  return {
    entitlements,
    loading: profileId !== null && current === null,
    /** False only when the plan is enforced and doesn't include `feature`. */
    hasFeature: (feature: string) => !entitlements?.enforced || entitlements.features.includes(feature),
  }
}
