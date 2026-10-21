"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { getMyAccess } from "@/lib/api"
import { ACCESS_DENIED_EVENT } from "@/lib/api/client"
import type { MyAccessResponse } from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import { usePolling } from "@/lib/hooks/use-polling"

/** How often the caller's access is re-read while the tab is visible (SPEC.md §4: every 60 s). */
export const ACCESS_REFRESH_MS = 60_000

/** VIEW_NOT_PERMITTED — a view or a location is outside the caller's access (R2 routes return it). */
export const VIEW_NOT_PERMITTED_CODE = 1615

export interface EffectiveAccessState {
  /** The caller's resolved access in `workspaceId`; null while loading, on error, or without a workspace. */
  access: MyAccessResponse | null
  /** True until the first answer for `workspaceId`, and again while the re-read after a refusal is in flight. */
  loading: boolean
  /** Re-read now (after a change the caller made, or when a view was refused). */
  refresh: () => void
  /**
   * Call with any error from a scoped request: a 1615 means the access changed under the caller, so it is re-read and
   * `true` comes back (the caller closes the view). Anything else returns `false`.
   */
  handleAccessError: (err: unknown) => boolean
}

/**
 * The caller's effective access (`GET /workspaces/{ws}/me/access`), kept fresh: loaded on workspace switch, re-read when the
 * window regains focus, every {@link ACCESS_REFRESH_MS} while visible, and on any 1615. The server stays the gate — this only
 * decides what to show. A failed read keeps the last good value for the same workspace (never another workspace's).
 *
 * After a refusal (a 1615, or an {@link ACCESS_DENIED_EVENT}) the cached rights are dropped at once (fail closed) and
 * `loading` stays true until the re-read answers (CO-11), so a page shows its skeleton instead of a "couldn't check"
 * error in between. If that re-read fails, `loading` turns false with no access: the page's error and Retry show.
 */
export function useEffectiveAccess(workspaceId: string | null): EffectiveAccessState {
  // `rereading`: the rights were dropped after a refusal and the re-read hasn't answered yet.
  const [result, setResult] = useState<{ workspaceId: string; data: MyAccessResponse | null; rereading?: true } | null>(
    null
  )
  // Only the newest request may write: a slow answer for an older workspace or an older read never wins.
  const requestSeq = useRef(0)

  const load = useCallback(() => {
    if (!workspaceId) return
    const seq = ++requestSeq.current
    getMyAccess(workspaceId)
      .then((res) => {
        if (seq !== requestSeq.current) return
        // An unchanged answer keeps the previous object, so the 60 s / focus re-reads do not re-render every consumer
        // of the workspace context.
        setResult((prev) =>
          prev && prev.workspaceId === workspaceId && !prev.rereading && sameAccess(prev.data, res.data)
            ? prev
            : { workspaceId, data: res.data }
        )
      })
      .catch(() => {
        if (seq !== requestSeq.current) return
        // Keep the last good value, except after a refusal: then nothing (still fail closed), and no longer loading.
        setResult((prev) =>
          prev && prev.workspaceId === workspaceId && !prev.rereading ? prev : { workspaceId, data: null }
        )
      })
  }, [workspaceId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!workspaceId) return
    const onFocus = () => load()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [workspaceId, load])

  usePolling(load, ACCESS_REFRESH_MS, workspaceId !== null)

  const invalidate = useCallback(() => {
    if (!workspaceId) return
    // A refusal is positive evidence that cached rights are stale. Fail closed even if the re-read fails.
    setResult({ workspaceId, data: null, rereading: true })
    load()
  }, [workspaceId, load])

  useEffect(() => {
    const denied = (event: Event) => {
      const rejectedWorkspace = (event as CustomEvent<{ workspaceId: string | null }>).detail?.workspaceId
      if (!rejectedWorkspace || rejectedWorkspace === workspaceId) invalidate()
    }
    window.addEventListener(ACCESS_DENIED_EVENT, denied)
    return () => window.removeEventListener(ACCESS_DENIED_EVENT, denied)
  }, [workspaceId, invalidate])

  const handleAccessError = useCallback(
    (err: unknown) => {
      if (apiErrorCode(err) !== VIEW_NOT_PERMITTED_CODE) return false
      invalidate()
      return true
    },
    [invalidate]
  )

  const current = result && workspaceId && result.workspaceId === workspaceId ? result : null
  return {
    access: current?.data ?? null,
    loading: workspaceId !== null && (current === null || current.rereading === true),
    refresh: load,
    handleAccessError,
  }
}

function sameAccess(a: MyAccessResponse | null, b: MyAccessResponse | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return JSON.stringify(a) === JSON.stringify(b)
}
