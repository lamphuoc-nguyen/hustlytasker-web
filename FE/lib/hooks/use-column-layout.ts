"use client"

import { useCallback, useMemo } from "react"

import { useStoredString } from "@/lib/hooks/use-stored-preference"

/** How a column is declared by the table that owns it. Order here is the factory default. */
export interface ColumnSpec {
  id: string
  label: string
  /** Starting width in px. The stored layout overrides it once someone drags the edge. */
  width: number
  /** Floor for a drag. Below this a heading stops being readable. */
  minWidth?: number
  align?: "left" | "center" | "right"
  /**
   * Fixed furniture — a checkbox or a row menu. Never moved, resized, hidden, and no heading of
   * its own, so it takes no part in the header's menus.
   */
  fixed?: boolean
  /**
   * Not a column at all: an empty track that soaks up whatever width the real columns leave, so the
   * table fills its frame instead of ending in a ragged edge.
   *
   * <p>It belongs at the far right, AFTER the last data column. A data column that absorbed the slack
   * instead would make resizing read backwards: growing a column downstream of it takes those pixels
   * from it, which shifts everything in between leftwards, so the seam under the cursor never moves
   * and the column appears to grow the wrong way. With the slack parked at the end, growing a column
   * pushes everything to its right rightwards — the seam follows the cursor — and once the spacer is
   * used up the table simply gets wider and scrolls.
   */
  spacer?: boolean
}

/** A spec with the width actually in force — the stored one, or the default when untouched. */
export interface ResolvedColumn extends ColumnSpec {
  width: number
}

export interface ColumnLayout {
  /** In the viewer's own order, hidden ones removed — what the header and every row render. */
  visible: ResolvedColumn[]
  /** Hideable columns currently hidden, in the factory order, for the "Show" submenu. */
  hidden: ResolvedColumn[]
  /** Ready for `style={{ gridTemplateColumns }}`. */
  gridTemplateColumns: string
  /** Narrowest the table can be before it should scroll sideways instead of squashing. */
  minTableWidth: number
  setWidth: (id: string, width: number) => void
  /** Forget a dragged width and go back to the one the column ships with. */
  resetWidth: (id: string) => void
  /** Puts `id` where `beforeId` is; `null` means the end. */
  moveBefore: (id: string, beforeId: string | null) => void
  setHidden: (id: string, hidden: boolean) => void
  reset: () => void
  /** False when the layout is still the factory one — "Reset" has nothing to do. */
  isCustomised: boolean
}

interface StoredLayout {
  /** Column ids in the viewer's order. Unknown ids are dropped, new ones appended. */
  order?: string[]
  widths?: Record<string, number>
  hidden?: string[]
  visibilityVersion?: number
}

const MIN_WIDTH_FALLBACK = 72

function parse(raw: string | null): StoredLayout {
  if (!raw) return {}
  try {
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== "object") return {}
    const { order, widths, hidden, visibilityVersion } = value as StoredLayout
    return {
      order: Array.isArray(order) ? order.filter((id): id is string => typeof id === "string") : undefined,
      widths:
        widths && typeof widths === "object"
          ? Object.fromEntries(
              Object.entries(widths).filter(([, w]) => typeof w === "number" && Number.isFinite(w) && w > 0)
            )
          : undefined,
      hidden: Array.isArray(hidden) ? hidden.filter((id): id is string => typeof id === "string") : undefined,
      visibilityVersion: typeof visibilityVersion === "number" ? visibilityVersion : undefined,
    }
  } catch {
    // A layout written by an older version, or something else entirely — fall back to the default.
    return {}
  }
}

/**
 * A table's column layout — order, widths and which are hidden — remembered per browser.
 *
 * <p>Kept out of the components so the header, the rows and the context menu all read one source: a grid
 * whose header and rows disagree about the template is a table with the values under the wrong headings.
 *
 * <p>Stored by id rather than by position, so adding or renaming a column in the code doesn't scramble a
 * layout someone already arranged: ids it doesn't recognise are dropped and new ones appear at the end.
 */
export function useColumnLayout(storageKey: string, specs: ColumnSpec[], visibilityVersion = 0): ColumnLayout {
  const [raw, setRaw] = useStoredString(storageKey)
  const stored = useMemo(() => parse(raw), [raw])

  /**
   * Writes through the latest stored layout rather than the one this render closed over, so hiding two
   * columns in the same tick doesn't lose the first.
   */
  const write = useCallback(
    (change: (current: StoredLayout) => StoredLayout) => {
      setRaw((previous) => {
        const current = parse(previous)
        // A new default visibility policy must not inherit old hidden fields, even when the first
        // action after upgrading is a resize/reorder. Keep the rest of the user's layout intact.
        const next = change((current.visibilityVersion ?? 0) === visibilityVersion
          ? current
          : { ...current, hidden: [], visibilityVersion })
        const empty = !next.order?.length && !next.hidden?.length && !Object.keys(next.widths ?? {}).length
        return empty ? null : JSON.stringify(next)
      })
    },
    [setRaw, visibilityVersion]
  )

  const layout = useMemo(() => {
    const byId = new Map(specs.map((spec) => [spec.id, spec]))

    // Stored order first (ignoring ids this build no longer has), then anything new, in factory order.
    const ordered: ColumnSpec[] = []
    for (const id of stored.order ?? []) {
      const spec = byId.get(id)
      if (spec && !ordered.includes(spec)) ordered.push(spec)
    }
    for (const spec of specs) if (!ordered.includes(spec)) ordered.push(spec)

    // Fixed furniture never moves. It is anchored to the index it has in `specs` — not to "first" and
    // "last" — so a checkbox stays at the left edge and a row menu at the right however the data
    // columns are dragged about, and adding a column to the list can't push the menu off the end.
    const middle = ordered.filter((s) => !s.fixed && !s.spacer)

    const hiddenIds = new Set((stored.visibilityVersion ?? 0) === visibilityVersion ? stored.hidden ?? [] : [])
    const widthOf = (spec: ColumnSpec) => stored.widths?.[spec.id] ?? spec.width

    const resolve = (spec: ColumnSpec): ResolvedColumn => ({ ...spec, width: widthOf(spec) })

    const flowing = middle.filter((s) => !hiddenIds.has(s.id))
    const placed: ColumnSpec[] = []
    let next = 0
    for (let i = 0; i < specs.length; i++) {
      const anchored = specs[i]
      if (anchored.fixed || anchored.spacer) {
        placed.push(anchored)
      } else if (next < flowing.length) {
        placed.push(flowing[next++])
      }
    }
    // Any remainder (more visible columns than spec slots, after hiding shifts things) goes last.
    placed.push(...flowing.slice(next))
    const visible = placed.map(resolve)
    const hidden = specs.filter((s) => !s.fixed && hiddenIds.has(s.id)).map(resolve)

    const gridTemplateColumns = visible
      .map((spec) => (spec.spacer ? "minmax(0, 1fr)" : `${spec.width}px`))
      .join(" ")

    return {
      visible,
      hidden,
      gridTemplateColumns,
      // The spacer collapses to nothing, so it never holds the table open.
      minTableWidth: visible.reduce((sum, spec) => sum + (spec.spacer ? 0 : spec.width), 0),
      middle,
    }
  }, [specs, stored, visibilityVersion])

  const setWidth = useCallback(
    (id: string, width: number) => {
      const spec = specs.find((s) => s.id === id)
      if (!spec || spec.fixed || spec.spacer) return
      const floor = spec.minWidth ?? MIN_WIDTH_FALLBACK
      write((current) => ({
        ...current,
        widths: { ...current.widths, [id]: Math.max(floor, Math.round(width)) },
      }))
    },
    [specs, write]
  )

  const resetWidth = useCallback(
    (id: string) => {
      write((current) => {
        if (!current.widths || !(id in current.widths)) return current
        const widths = { ...current.widths }
        delete widths[id]
        return { ...current, widths }
      })
    },
    [write]
  )

  const moveBefore = useCallback(
    (id: string, beforeId: string | null) => {
      if (id === beforeId) return
      const current = layout.middle.map((s) => s.id)
      const from = current.indexOf(id)
      if (from === -1) return
      const without = current.filter((c) => c !== id)
      const at = beforeId === null ? without.length : without.indexOf(beforeId)
      if (beforeId !== null && at === -1) return
      without.splice(at, 0, id)
      write((current) => ({ ...current, order: without }))
    },
    [layout.middle, write]
  )

  const setHidden = useCallback(
    (id: string, hidden: boolean) => {
      const spec = specs.find((s) => s.id === id)
      // Any data column may be hidden, including the first one: the header's own menu button is
    // always there to bring them back, so there is no arrangement you can get stuck in.
    if (!spec || spec.fixed || spec.spacer) return
      write((current) => {
        const next = new Set(current.hidden ?? [])
        if (hidden) next.add(id)
        else next.delete(id)
        return { ...current, hidden: [...next] }
      })
    },
    [specs, write]
  )

  const reset = useCallback(() => setRaw(null), [setRaw])

  return {
    visible: layout.visible,
    hidden: layout.hidden,
    gridTemplateColumns: layout.gridTemplateColumns,
    minTableWidth: layout.minTableWidth,
    setWidth,
    resetWidth,
    moveBefore,
    setHidden,
    reset,
    isCustomised: raw !== null,
  }
}
