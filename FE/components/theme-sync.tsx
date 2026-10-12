"use client"

import { useLayoutEffect } from "react"

import { applyTheme, readStoredTheme } from "@/lib/theme"

/**
 * Re-applies the stored theme right after hydration. In production the inline
 * script in the root layout already did this, so it's a no-op. In development,
 * Strict Mode's remount resets <html>'s class to the JSX value and drops
 * `dark` — see Next's "Preventing Flash" guide, "Re-applying attributes in
 * development".
 */
export default function ThemeSync() {
  useLayoutEffect(() => {
    applyTheme(readStoredTheme())
  }, [])

  return null
}
