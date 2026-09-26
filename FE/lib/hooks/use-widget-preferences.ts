"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { arrayMove } from "@dnd-kit/sortable"
import type { UniqueIdentifier } from "@dnd-kit/core"

import { ApiError, getDashboardLayout, saveDashboardLayout } from "@/lib/api"

export type BoardWidgetId =
  | "salary"
  | "leaderboard"
  | "invitations"
  | "members"
  | "guestRequests"
  | "marketplaceTasks"
  | "clients"

export type BoardWidgetSizePreset = "compact" | "comfortable" | "expanded"

type SizePresets = Partial<Record<BoardWidgetId, BoardWidgetSizePreset>>

interface BoardWidgetLayout {
  /** Enabled widgets — array order doubles as display order. */
  enabled: BoardWidgetId[]
  /** A widget with no entry is "comfortable". */
  presets: SizePresets
}

// Where the layout lived before it was saved to the account. Read once, only when the account has no layout yet, so the
// arrangement someone already had in this browser carries over — then cleared, so the next account to sign in on this
// browser doesn't inherit it.
const LEGACY_WIDGETS_KEY = "board-widgets"
const LEGACY_SIZE_PRESETS_KEY = "board-widget-size-presets"

const SIZE_PRESETS: readonly BoardWidgetSizePreset[] = ["compact", "comfortable", "expanded"]

/** A drag, toggle or resize waits this long for the next one before saving, so a burst of moves is one request. */
const SAVE_DEBOUNCE_MS = 400

function isSizePreset(value: unknown): value is BoardWidgetSizePreset {
  return typeof value === "string" && (SIZE_PRESETS as readonly string[]).includes(value)
}

/** Known ids only, first occurrence wins — a widget removed from the app (or added by a newer build) is dropped. */
function normalizeWidgets(value: unknown, known: readonly BoardWidgetId[]): BoardWidgetId[] | null {
  if (!Array.isArray(value)) return null
  const ids = value.filter((id): id is BoardWidgetId => known.includes(id as BoardWidgetId))
  return [...new Set(ids)]
}

function normalizePresets(value: unknown, known: readonly BoardWidgetId[]): SizePresets {
  if (typeof value !== "object" || value === null) return {}
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [BoardWidgetId, BoardWidgetSizePreset] =>
        known.includes(entry[0] as BoardWidgetId) && isSizePreset(entry[1]) && entry[1] !== "comfortable"
    )
  )
}

function readLegacyLayout(known: readonly BoardWidgetId[]): BoardWidgetLayout | null {
  try {
    const widgets = window.localStorage.getItem(LEGACY_WIDGETS_KEY)
    const presets = window.localStorage.getItem(LEGACY_SIZE_PRESETS_KEY)
    if (!widgets && !presets) return null
    return {
      enabled: normalizeWidgets(widgets ? JSON.parse(widgets) : null, known) ?? [...known],
      presets: normalizePresets(presets ? JSON.parse(presets) : null, known),
    }
  } catch {
    return null
  }
}

function clearLegacyLayout() {
  try {
    window.localStorage.removeItem(LEGACY_WIDGETS_KEY)
    window.localStorage.removeItem(LEGACY_SIZE_PRESETS_KEY)
  } catch {
    // Storage blocked — nothing was read from it either.
  }
}

/**
 * The board widget panel's layout — which widgets are enabled, their order, and each one's size preset — saved to the
 * signed-in account, so it follows the user to any browser or device.
 *
 * Changes apply locally at once and are saved shortly after (debounced); a pending save is flushed immediately when the
 * page is hidden, closed or reloaded, so dropping a widget and hitting reload keeps it where it was dropped. Saves are
 * chained, so an older request can never land after a newer one and put a widget back.
 *
 * `ready` stays false until the account's layout has loaded — render widgets only after that, or the default order
 * flashes first. A newly re-enabled widget is appended at the end.
 */
export function useBoardWidgetLayout(defaults: BoardWidgetId[]) {
  const [layout, setLayout] = useState<BoardWidgetLayout>({ enabled: defaults, presets: {} })
  const [ready, setReady] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // What the next save sends — updated synchronously on every change, so a flush never reads a stale render.
  const latestRef = useRef(layout)
  const dirtyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveChainRef = useRef<Promise<void>>(Promise.resolve())
  const legacyPendingRef = useRef(false)

  const flush = useCallback(() => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (!dirtyRef.current) return
    dirtyRef.current = false

    const { enabled, presets } = latestRef.current
    saveChainRef.current = saveChainRef.current.then(() =>
      saveDashboardLayout({ widgets: enabled, sizePresets: presets })
        .then(() => {
          setSaveError(null)
          if (legacyPendingRef.current) {
            legacyPendingRef.current = false
            clearLegacyLayout()
          }
        })
        .catch((err) => {
          // Left dirty-free on purpose: the next change re-sends the whole layout anyway.
          setSaveError(err instanceof ApiError ? err.message : "Please check your connection and try again.")
        })
    )
  }, [])

  const update = useCallback(
    (recipe: (prev: BoardWidgetLayout) => BoardWidgetLayout | null) => {
      const next = recipe(latestRef.current)
      if (!next) return
      latestRef.current = next
      setLayout(next)
      dirtyRef.current = true
      if (timerRef.current != null) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(flush, SAVE_DEBOUNCE_MS)
    },
    [flush]
  )

  useEffect(() => {
    let cancelled = false
    getDashboardLayout()
      .then(({ data }) => {
        if (cancelled) return
        // Something was already moved while this loaded — that change is newer and already queued to save.
        if (dirtyRef.current) return

        const saved = normalizeWidgets(data.widgets, defaults)
        if (saved) {
          const next = { enabled: saved, presets: normalizePresets(data.sizePresets, defaults) }
          latestRef.current = next
          setLayout(next)
          return
        }

        const legacy = readLegacyLayout(defaults)
        if (legacy) {
          legacyPendingRef.current = true
          update(() => legacy)
        }
      })
      .catch(() => {
        // Couldn't load (offline / API down): show the default layout for this visit. Moves still try to save.
      })
      .finally(() => {
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
    // Load once — `defaults` is expected to be a stable literal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush()
    }
    window.addEventListener("pagehide", flush)
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      window.removeEventListener("pagehide", flush)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      // Navigating away inside the app unmounts the panel — send whatever is still waiting.
      flush()
    }
  }, [flush])

  const toggle = useCallback(
    (id: BoardWidgetId, on: boolean) => {
      update((prev) => {
        if (prev.enabled.includes(id) === on) return null
        return { ...prev, enabled: on ? [...prev.enabled, id] : prev.enabled.filter((widgetId) => widgetId !== id) }
      })
    },
    [update]
  )

  const reorder = useCallback(
    (activeId: UniqueIdentifier, overId: UniqueIdentifier) => {
      update((prev) => {
        const oldIndex = prev.enabled.indexOf(activeId as BoardWidgetId)
        const newIndex = prev.enabled.indexOf(overId as BoardWidgetId)
        if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return null
        return { ...prev, enabled: arrayMove(prev.enabled, oldIndex, newIndex) }
      })
    },
    [update]
  )

  const setPreset = useCallback(
    (id: BoardWidgetId, preset: BoardWidgetSizePreset) => {
      update((prev) => {
        if ((prev.presets[id] ?? "comfortable") === preset) return null
        const presets = { ...prev.presets }
        // "comfortable" is the default, so storing it explicitly is redundant.
        if (preset === "comfortable") delete presets[id]
        else presets[id] = preset
        return { ...prev, presets }
      })
    },
    [update]
  )

  return { enabled: layout.enabled, presets: layout.presets, ready, saveError, toggle, reorder, setPreset }
}
