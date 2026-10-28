"use client"

import { useEffect } from "react"

import type { UserResponse } from "@/lib/api"
import { publishCurrentUser } from "@/lib/hooks/use-current-user"
import { syncTimeZoneOnce } from "@/lib/time-zone-sync"

/**
 * After sign-in / app start: keeps the account's time zone equal to this browser's (once per session, never over a zone
 * picked by hand) — see lib/time-zone-sync.ts. The updated account is handed to every `useCurrentUser`.
 */
export function useTimeZoneSync(user: UserResponse | null) {
  useEffect(() => {
    if (!user) return
    // Runs at most once per account and session (syncTimeZoneOnce); the answer is published even if this render is gone.
    void syncTimeZoneOnce(user).then((updated) => {
      if (updated) publishCurrentUser(updated)
    })
  }, [user])
}
