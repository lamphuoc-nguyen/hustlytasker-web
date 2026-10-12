"use client"

import { useEffect, useState } from "react"

/** setTimeout's ceiling (~24.8 days). The waits this serves are minutes long. */
const MAX_WAIT_MS = 2_000_000_000

/**
 * The current time, read again once `at` has passed — for a notice that must go away at a known moment (T2's "notes go
 * to the team at 14:35") without polling. Until then it is the time of an earlier render, which is enough to tell
 * "still ahead" from "passed". A moment already past when it arrives gets one fresh reading straight away.
 */
export function useNowAt(at: string | Date | null | undefined): Date {
  const [now, setNow] = useState(() => new Date())
  const target = at == null ? Number.NaN : new Date(at).getTime()
  useEffect(() => {
    if (Number.isNaN(target)) return
    const wait = target - Date.now()
    const timer = setTimeout(() => setNow(new Date()), wait > 0 ? Math.min(wait + 1000, MAX_WAIT_MS) : 0)
    return () => clearTimeout(timer)
  }, [target])
  return now
}
