"use client"

import { useEffect, useRef } from "react"

/**
 * Runs `tick` on an interval, but only while the tab is actually being looked at.
 *
 * <p>Every background refresh in this app was a bare `setInterval`, which keeps firing in a tab
 * someone left open behind their editor — a dashboard parked all afternoon was still asking the
 * server for notifications, unread counts and channel lists every half minute, for a screen
 * nobody could see.
 *
 * <p>Coming back re-runs `tick` immediately rather than waiting out the rest of the interval, so
 * returning to the tab shows fresh data sooner than it used to, not later. The first run is still
 * the caller's own job — this only owns the repeat.
 *
 * @param tick      what to run; re-read on every fire, so it does not need to be memoised
 * @param intervalMs how often, while visible
 * @param enabled   false parks the timer entirely (no workspace yet, nothing to poll for)
 */
export function usePolling(tick: () => void, intervalMs: number, enabled = true): void {
  // Kept in a ref so a caller's inline arrow doesn't restart the timer on every render.
  // Assigned after commit, not during render — the interval only ever reads it later.
  const latest = useRef(tick)
  useEffect(() => {
    latest.current = tick
  })

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return

    let timer: ReturnType<typeof setInterval> | null = null

    const stop = () => {
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
    }

    const start = () => {
      if (timer === null) timer = setInterval(() => latest.current(), intervalMs)
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        // Catch up on whatever was missed while hidden, then resume the cadence.
        latest.current()
        start()
      } else {
        stop()
      }
    }

    if (document.visibilityState === "visible") start()
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [intervalMs, enabled])
}
