"use client"

import { useEffect, useState } from "react"

import { ApiError, getCurrentUser } from "@/lib/api"
import type { UserResponse } from "@/lib/api"

interface CurrentUserState {
  user: UserResponse | null
  loading: boolean
  error: string | null
  /** True when the fetch failed with 401 — no valid session, caller should redirect to /login. */
  unauthorized: boolean
}

const CURRENT_USER_UPDATED_EVENT = "ht:current-user-updated"

/** Hands a fresh `UserResponse` (after the user edits their own profile) to every mounted `useCurrentUser`. */
export function publishCurrentUser(user: UserResponse) {
  window.dispatchEvent(new CustomEvent<UserResponse>(CURRENT_USER_UPDATED_EVENT, { detail: user }))
}

/** Fetches the logged-in user once — the source of truth for role-gated UI. */
export function useCurrentUser() {
  const [state, setState] = useState<CurrentUserState>({
    user: null,
    loading: true,
    error: null,
    unauthorized: false,
  })

  useEffect(() => {
    let cancelled = false
    getCurrentUser()
      .then((res) => {
        if (!cancelled) setState({ user: res.data, loading: false, error: null, unauthorized: false })
      })
      .catch((err) => {
        if (cancelled) return
        setState({
          user: null,
          loading: false,
          error: err instanceof ApiError ? err.message : "Failed to load your account.",
          unauthorized: err instanceof ApiError && err.status === 401,
        })
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    function handleUpdate(event: Event) {
      const user = (event as CustomEvent<UserResponse>).detail
      setState((prev) => ({ ...prev, user }))
    }
    window.addEventListener(CURRENT_USER_UPDATED_EVENT, handleUpdate)
    return () => window.removeEventListener(CURRENT_USER_UPDATED_EVENT, handleUpdate)
  }, [])

  return state
}
