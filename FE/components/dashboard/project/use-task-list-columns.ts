"use client"

import { useMemo, useState } from "react"

import { useStoredString } from "@/lib/hooks/use-stored-preference"
import type { ListColumn } from "./project-task-list"
import { DEFAULT_VISIBLE_COLUMNS, inDefaultOrder, isDefaultVisibleColumn } from "./task-list-defaults"

/** One entry per signed-in person and page, so two accounts on one browser keep their own choice (BUG-S3-004). */
const STORAGE_PREFIX = "hustly-list-fields:"
const NO_STORAGE_KEY = `${STORAGE_PREFIX}none`

type Switched = Partial<Record<ListColumn, boolean>>

function parseSwitched(raw: string | null): Switched {
  if (!raw) return {}
  try {
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    return Object.fromEntries(Object.entries(value).filter(([, on]) => typeof on === "boolean")) as Switched
  } catch {
    // Something an older build or another tool wrote: start again from the defaults.
    return {}
  }
}

/**
 * The toolbar's "Fields" choice for one page. Every page starts with the owner's D10 set (task-list-defaults.ts) —
 * the same for every role — and the rest of what it offers hidden. Only what the viewer switches by hand differs.
 * Visible columns come back in D10 order, then the rest in the page's catalogue order. `defaults` is the page's
 * starting set: D10 everywhere except Global View, which adds its source Folder column (CO-41,
 * `GLOBAL_VIEW_DEFAULT_COLUMNS`).
 *
 * <p>BUG-S3-004: with an `ownerId` (the signed-in person) what the viewer switched is remembered in this browser, per
 * person and per page — only the switches are stored, so the defaults still decide everything else and a field added
 * later follows them. Without one (still loading) the choice lasts for the page view only.
 */
export function useTaskListColumns(
  scope: string,
  available: readonly ListColumn[],
  defaults: readonly ListColumn[] = DEFAULT_VISIBLE_COLUMNS,
  ownerId?: string | null
) {
  const storageKey = ownerId ? `${STORAGE_PREFIX}${ownerId}:${scope}` : null
  const [stored, setStored] = useStoredString(storageKey ?? NO_STORAGE_KEY)
  const [choice, setChoice] = useState<{ scope: string; switched: Switched }>({ scope, switched: {} })
  // Project/folder navigation can reuse this component. A different page starts again from the defaults.
  if (choice.scope !== scope) setChoice({ scope, switched: {} })

  const storedSwitched = useMemo(() => parseSwitched(stored), [stored])
  const switched: Switched = storageKey ? storedSwitched : choice.scope === scope ? choice.switched : {}

  function setColumnVisible(column: ListColumn, visible: boolean) {
    if (storageKey) {
      // The updater reads what is stored right now, so two switches in one tick both land.
      setStored((previous) => JSON.stringify({ ...parseSwitched(previous), [column]: visible }))
      return
    }
    setChoice((previous) => ({
      scope,
      switched: { ...(previous.scope === scope ? previous.switched : {}), [column]: visible },
    }))
  }

  // Derive from the current catalogue, not a snapshot: a field added to an open page follows the defaults (a D10
  // column shows, anything else waits in Details) unless the viewer already switched it.
  const columns = inDefaultOrder(
    available.filter((column) => switched[column] ?? isDefaultVisibleColumn(column, defaults)),
    defaults
  )
  return { columns, setColumnVisible }
}
