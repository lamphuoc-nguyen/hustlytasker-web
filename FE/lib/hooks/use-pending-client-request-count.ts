"use client"

import { useCallback, useEffect, useState } from "react"

import { getClientRequestUnreadCount } from "@/lib/api"
import { CLIENT_REQUESTS_CHANGED_EVENT, TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { usePolling } from "@/lib/hooks/use-polling"

/** The backend has no realtime channel for client requests, so the count is polled. */
const POLL_MS = 60_000

/**
 * Client requests still waiting for a decision (NEW or REVIEWING). The backend
 * keeps no per-user read state, so this is the inbox size, not an unread
 * count — it only drops when a request is accepted or declined. Workspace
 * ADMIN+ only; pass `enabled: false` for anyone else.
 */
export function usePendingClientRequestCount(workspaceId: string | null, enabled: boolean): number {
  const [state, setState] = useState<{ workspaceId: string | null; count: number }>({
    workspaceId: null,
    count: 0,
  })

  const fetchCount = useCallback(() => {
    if (!workspaceId || !enabled) return
    getClientRequestUnreadCount(workspaceId)
      .then((res) => {
        setState({ workspaceId, count: res.data })
      })
      .catch(() => {
        // Best effort — the badge keeps its last value until the next poll.
      })
  }, [workspaceId, enabled])

  useEffect(() => {
    fetchCount()
    // Accepting a request also creates a task, so either signal means the inbox changed.
    window.addEventListener(CLIENT_REQUESTS_CHANGED_EVENT, fetchCount)
    window.addEventListener(TASKS_CHANGED_EVENT, fetchCount)
    return () => {
      window.removeEventListener(CLIENT_REQUESTS_CHANGED_EVENT, fetchCount)
      window.removeEventListener(TASKS_CHANGED_EVENT, fetchCount)
    }
  }, [fetchCount])

  usePolling(fetchCount, POLL_MS, Boolean(workspaceId && enabled))

  // Never show the previous workspace's count while the new one loads.
  return enabled && state.workspaceId === workspaceId ? state.count : 0
}
