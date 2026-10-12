"use client"

import { useCallback, useSyncExternalStore } from "react"

// One listener set and in-memory fallback per key, shared by every component reading that key.
const listeners = new Map<string, Set<() => void>>()
const inMemory = new Map<string, string>()

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    // Storage unavailable (private mode) — the value set this page view still applies.
    return inMemory.get(key) ?? null
  }
}

/**
 * A small per-browser UI preference (a toggle, a density) kept in localStorage, read through
 * `useSyncExternalStore` so the server render and hydration use `fallback` and every reader updates together.
 * A stored value outside `allowed` (an old version's) reads as `fallback`.
 */
export function useStoredPreference<T extends string>(
  key: string,
  fallback: T,
  allowed: readonly T[]
): [T, (value: T) => void] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      let set = listeners.get(key)
      if (!set) listeners.set(key, (set = new Set()))
      set.add(onChange)
      return () => {
        set.delete(onChange)
      }
    },
    [key]
  )
  const stored = useSyncExternalStore(subscribe, () => read(key), () => null)
  const value = stored !== null && (allowed as readonly string[]).includes(stored) ? (stored as T) : fallback

  const setValue = useCallback(
    (next: T) => {
      inMemory.set(key, next)
      try {
        localStorage.setItem(key, next)
      } catch {
        // In-memory value above still applies.
      }
      listeners.get(key)?.forEach((listener) => listener())
    },
    [key]
  )
  return [value, setValue]
}

/**
 * A free-form per-browser value (a path, a JSON list) under the same store as {@link useStoredPreference}: the server
 * render and hydration read null, then the stored value. `null` removes it.
 */
export function useStoredString(
  key: string
): [string | null, (value: string | null | ((previous: string | null) => string | null)) => void] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      let set = listeners.get(key)
      if (!set) listeners.set(key, (set = new Set()))
      set.add(onChange)
      return () => {
        set.delete(onChange)
      }
    },
    [key]
  )
  const value = useSyncExternalStore(subscribe, () => read(key), () => null)

  const setValue = useCallback(
    (update: string | null | ((previous: string | null) => string | null)) => {
      // An updater reads what is stored RIGHT NOW, not what the calling render happened to see, so two
      // writes in one tick compose instead of the second overwriting the first.
      const next = typeof update === "function" ? update(read(key)) : update
      if (next === null) inMemory.delete(key)
      else inMemory.set(key, next)
      try {
        if (next === null) localStorage.removeItem(key)
        else localStorage.setItem(key, next)
      } catch {
        // In-memory value above still applies.
      }
      listeners.get(key)?.forEach((listener) => listener())
    },
    [key]
  )
  return [value, setValue]
}
