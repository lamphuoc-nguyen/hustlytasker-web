"use client"

import { useCallback, useEffect, useState } from "react"

import { ApiError, getLanding, getMyProfiles } from "@/lib/api"
import type { ProfileResponse } from "@/lib/api"

interface ActiveWorkspaceState {
  profile: ProfileResponse | null
  workspaceId: string | null
  loading: boolean
  error: string | null
}

/**
 * Resolves the "current" Profile + Workspace for the dashboard, since there is
 * no profile/workspace switcher wired up yet — picks the first Profile the
 * user has access to (preferring one where they are OWNER/ADMIN) and its
 * landing Workspace.
 */
export function useActiveWorkspace() {
  const [state, setState] = useState<ActiveWorkspaceState>({
    profile: null,
    workspaceId: null,
    loading: true,
    error: null,
  })
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setState((prev) => ({ ...prev, loading: true, error: null }))
      try {
        const { data: profiles } = await getMyProfiles()
        if (cancelled) return

        if (profiles.length === 0) {
          setState({ profile: null, workspaceId: null, loading: false, error: null })
          return
        }

        const profile =
          profiles.find((p) => p.role === "OWNER" || p.role === "ADMIN") ?? profiles[0]

        const { data: landing } = await getLanding(profile.id)
        if (cancelled) return

        setState({
          profile,
          workspaceId: landing.workspaceId,
          loading: false,
          error: null,
        })
      } catch (err) {
        if (cancelled) return
        const message = err instanceof ApiError ? err.message : "Failed to load workspace."
        setState({ profile: null, workspaceId: null, loading: false, error: message })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const reload = useCallback(() => setReloadToken((t) => t + 1), [])

  return { ...state, reload }
}
