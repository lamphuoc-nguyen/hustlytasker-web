"use client"

import { useCallback, useSyncExternalStore } from "react"

import { THEME_STORAGE_KEY, applyTheme, readStoredTheme, type Theme } from "@/lib/theme"

export type { Theme }

// Every mounted toggle (dashboard user menu, portal navbar) re-reads on change.
const listeners = new Set<() => void>()

function subscribe(onChange: () => void) {
  // Another tab changed the preference — follow it here too.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY) return
    applyTheme(readStoredTheme())
    onChange()
  }
  listeners.add(onChange)
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener("storage", onStorage)
  }
}

/**
 * The selected theme for a toggle UI. Applying the stored theme on page load
 * is NOT this hook's job — the inline script in `app/layout.tsx` does that
 * before first paint, so it works even when no toggle is mounted.
 *
 * The server snapshot is "system", so an SSR'd toggle hydrates without a
 * mismatch and then switches to the stored value.
 */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, readStoredTheme, () => "system" as Theme)

  const setTheme = useCallback((next: Theme) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Storage unavailable — still switch for this page view.
    }
    applyTheme(next)
    listeners.forEach((listener) => listener())
  }, [])

  return { theme, setTheme }
}
