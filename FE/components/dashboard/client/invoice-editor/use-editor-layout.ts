"use client"

import { useSyncExternalStore } from "react"

import type { EditorLayout } from "./chrome/editor-toolbar"

/**
 * The editor's three layouts (UX-SPEC §13): docked panel from 1280 px, drawer from 768 px, tabs below. Without
 * matchMedia (tests, old browsers) it is the docked one.
 */

const WIDE = "(min-width: 1280px)"
const MEDIUM = "(min-width: 768px)"

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {}
  const queries = [window.matchMedia(WIDE), window.matchMedia(MEDIUM)]
  queries.forEach((q) => q.addEventListener("change", onChange))
  return () => queries.forEach((q) => q.removeEventListener("change", onChange))
}

function snapshot(): EditorLayout {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "wide"
  if (window.matchMedia(WIDE).matches) return "wide"
  if (window.matchMedia(MEDIUM).matches) return "medium"
  return "narrow"
}

export function useEditorLayout(): EditorLayout {
  return useSyncExternalStore(subscribe, snapshot, () => "wide")
}
