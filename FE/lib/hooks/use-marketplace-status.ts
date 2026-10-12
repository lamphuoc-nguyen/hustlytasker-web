"use client"

import { useEffect, useState } from "react"

import { ApiError, getMarketplaceStatus, toggleMarketplace } from "@/lib/api"

/**
 * Whether a workspace's task marketplace is open, plus a toggle — shared by
 * every place that shows or changes this (tasks-view.tsx, board-widgets-panel.tsx)
 * so the fetch-on-mount + optimistic-toggle-with-rollback logic lives in one
 * place. Readable by any member (F05 B1) — admins see it as an actual
 * switch, everyone else just needs to know whether there's a pool to browse.
 */
export function useMarketplaceStatus(workspaceId: string | null) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getMarketplaceStatus(workspaceId)
      .then((res) => {
        if (!cancelled) setOpen(res.data.marketplaceOpen)
      })
      .catch(() => {
        // Non-fatal — leave the switcher/pool at its default state.
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  async function toggle(next: boolean): Promise<string | null> {
    if (!workspaceId) return "No active workspace."
    setOpen(next)
    try {
      await toggleMarketplace(workspaceId, { open: next })
      return null
    } catch (err) {
      setOpen(!next)
      return err instanceof ApiError ? err.message : "Failed to update the marketplace."
    }
  }

  return { open, toggle }
}
