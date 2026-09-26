"use client"

import { useCallback, useEffect, useState } from "react"

import { getCommentUnreadCounts } from "@/lib/api"
import { usePolling } from "@/lib/hooks/use-polling"

/** Task ids travel in the query string — ~100 UUIDs keeps each URL well under the server's 8 KB header cap. */
const BATCH_SIZE = 100
/** The backend has no realtime channel for comments, so counts are polled. */
const POLL_MS = 60_000

/**
 * Unread comment count per task, for badges on task lists. Opening a task's
 * detail marks its comments read server-side; call `clearTask` when it closes
 * so the badge drops without waiting for the next poll.
 */
export function useCommentUnreadCounts(workspaceId: string | null, taskIds: string[]) {
  const [counts, setCounts] = useState<Record<string, number>>({})
  // A stable key, so a refetch that returns the same tasks doesn't restart polling.
  const idsKey = [...taskIds].sort().join(",")

  const fetchCounts = useCallback(() => {
    if (!workspaceId || !idsKey) return
    const ids = idsKey.split(",")
    const batches: string[][] = []
    for (let i = 0; i < ids.length; i += BATCH_SIZE) batches.push(ids.slice(i, i + BATCH_SIZE))
    Promise.all(batches.map((batch) => getCommentUnreadCounts(workspaceId, batch)))
      .then((results) => {
        setCounts(Object.assign({}, ...results.map((r) => r.data)))
      })
      .catch(() => {
        // Best effort — badges keep their last value until the next poll.
      })
  }, [workspaceId, idsKey])

  useEffect(() => {
    fetchCounts()
  }, [fetchCounts])

  usePolling(fetchCounts, POLL_MS, Boolean(workspaceId && idsKey))

  const clearTask = useCallback((taskId: string) => {
    setCounts((prev) => (prev[taskId] ? { ...prev, [taskId]: 0 } : prev))
  }, [])

  return { counts, clearTask }
}
