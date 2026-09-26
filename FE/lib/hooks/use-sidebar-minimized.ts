"use client"

import { useCallback } from "react"

import { useStoredPreference } from "@/lib/hooks/use-stored-preference"

const SIDEBAR_MINIMIZED_KEY = "velox-sidebar-minimized"

/** Keyboard shortcut that collapses/expands the panel beside the rail — shown in titles, announced via aria-keyshortcuts. */
export const SIDEBAR_TOGGLE_SHORTCUT = { label: "Ctrl+\\", aria: "Control+Backslash Meta+Backslash" }

/**
 * Whether the dashboard's tree/nav panel is collapsed to the icon rail. Per browser; the server render (and a browser
 * with nothing stored) shows it open. The project page reads it too — a collapsed panel leaves room for more columns.
 */
export function useSidebarMinimized(): [boolean, (value: boolean) => void] {
  const [stored, setStored] = useStoredPreference(SIDEBAR_MINIMIZED_KEY, "0", ["0", "1"])
  const setMinimized = useCallback((value: boolean) => setStored(value ? "1" : "0"), [setStored])
  return [stored === "1", setMinimized]
}
