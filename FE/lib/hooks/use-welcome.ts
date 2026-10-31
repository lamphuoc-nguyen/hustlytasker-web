"use client"

import { useState } from "react"

import type { UserResponse } from "@/lib/api"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"

const STATES = ["unseen", "seen"] as const

/**
 * The welcome to the new HustlyTasker: once per account, the first time it opens the dashboard after the move from
 * hustlytasker.xyz. Remembered in this browser, so a second browser shows it once more: a small price for needing no server
 * change on the night of the move. Someone impersonating an account neither sees it nor uses it up.
 */
export function useWelcome(user: UserResponse | null) {
  const [state, setState] = useStoredPreference(`hustlytasker-welcome:${user?.id ?? "none"}`, "unseen", STATES)
  // The welcome can't be dismissed, so finishing must close it even if the browser refuses to store that (a full disk).
  const [finished, setFinished] = useState(false)
  return {
    pending: Boolean(user) && !user?.impersonator && state === "unseen" && !finished,
    finish: () => {
      setFinished(true)
      setState("seen")
    },
  }
}
