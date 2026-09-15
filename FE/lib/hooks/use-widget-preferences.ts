"use client"

import { useCallback, useEffect, useState } from "react"
import { arrayMove } from "@dnd-kit/sortable"
import type { UniqueIdentifier } from "@dnd-kit/core"

export type BoardWidgetId =
  | "salary"
  | "leaderboard"
  | "invitations"
  | "members"
  | "guestRequests"
  | "marketplaceTasks"
  | "clients"

export type BoardWidgetSizePreset = "compact" | "comfortable" | "expanded"

const STORAGE_KEY = "board-widgets"
const SIZE_PRESET_STORAGE_KEY = "board-widget-size-presets"
const SIZE_PRESETS: readonly BoardWidgetSizePreset[] = ["compact", "comfortable", "expanded"]

function readStoredWidgets(defaults: BoardWidgetId[]): BoardWidgetId[] {
  if (typeof window === "undefined") return defaults
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return defaults
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? (parsed as BoardWidgetId[]) : defaults
  } catch {
    return defaults
  }
}

function isSizePreset(value: unknown): value is BoardWidgetSizePreset {
  return typeof value === "string" && (SIZE_PRESETS as readonly string[]).includes(value)
}

function readStoredSizePresets(): Partial<Record<BoardWidgetId, BoardWidgetSizePreset>> {
  if (typeof window === "undefined") return {}
  try {
    const stored = window.localStorage.getItem(SIZE_PRESET_STORAGE_KEY)
    if (!stored) return {}
    const parsed = JSON.parse(stored)
    if (typeof parsed !== "object" || parsed === null) return {}
    const entries = Object.entries(parsed).filter(
      (entry): entry is [string, BoardWidgetSizePreset] => isSizePreset(entry[1])
    )
    return Object.fromEntries(entries)
  } catch {
    return {}
  }
}

/**
 * Which board widgets are enabled *and* the order they show up in the panel —
 * array order doubles as display order, persisted to localStorage per
 * browser. A newly re-enabled widget is appended at the end.
 */
export function useBoardWidgetPreferences(defaults: BoardWidgetId[]) {
  const [enabled, setEnabledState] = useState<BoardWidgetId[]>(defaults)

  useEffect(() => {
    // Deferred to an effect (rather than a lazy useState initializer) so the
    // client's localStorage-derived value doesn't fight the server-rendered
    // default during hydration — same tradeoff as useTheme.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnabledState(readStoredWidgets(defaults))
    // Only re-read on mount — `defaults` is expected to be a stable literal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const persist = useCallback((next: BoardWidgetId[]) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Private browsing / storage disabled — the pick just won't survive a reload.
    }
  }, [])

  const setEnabled = useCallback(
    (next: BoardWidgetId[]) => {
      setEnabledState(next)
      persist(next)
    },
    [persist]
  )

  const toggle = useCallback(
    (id: BoardWidgetId, on: boolean) => {
      setEnabledState((prev) => {
        const next = on ? [...prev, id] : prev.filter((widgetId) => widgetId !== id)
        persist(next)
        return next
      })
    },
    [persist]
  )

  const reorder = useCallback(
    (activeId: UniqueIdentifier, overId: UniqueIdentifier) => {
      setEnabledState((prev) => {
        const oldIndex = prev.indexOf(activeId as BoardWidgetId)
        const newIndex = prev.indexOf(overId as BoardWidgetId)
        if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return prev
        const next = arrayMove(prev, oldIndex, newIndex)
        persist(next)
        return next
      })
    },
    [persist]
  )

  return { enabled, setEnabled, toggle, reorder }
}

/**
 * Per-widget size preset ("compact" | "comfortable" | "expanded"), chosen via
 * the right-click menu on each widget in the board panel, persisted to
 * localStorage per browser. A widget with no entry here is "comfortable" —
 * the default: natural content height, eligible to share a row with others.
 */
export function useBoardWidgetSizePresets() {
  const [presets, setPresetsState] = useState<
    Partial<Record<BoardWidgetId, BoardWidgetSizePreset>>
  >({})

  useEffect(() => {
    // Deferred to an effect for the same hydration reason as `enabled` above.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPresetsState(readStoredSizePresets())
  }, [])

  const persist = useCallback((next: Partial<Record<BoardWidgetId, BoardWidgetSizePreset>>) => {
    try {
      window.localStorage.setItem(SIZE_PRESET_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Private browsing / storage disabled — the choice just won't survive a reload.
    }
  }, [])

  const setPreset = useCallback(
    (id: BoardWidgetId, preset: BoardWidgetSizePreset) => {
      setPresetsState((prev) => {
        const next = { ...prev }
        // "comfortable" is the default, so storing it explicitly is redundant.
        if (preset === "comfortable") delete next[id]
        else next[id] = preset
        persist(next)
        return next
      })
    },
    [persist]
  )

  return { presets, setPreset }
}
