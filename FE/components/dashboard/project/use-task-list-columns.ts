"use client"

import { useState } from "react"

import type { ListColumn } from "./project-task-list"
import { DEFAULT_VISIBLE_COLUMNS, inDefaultOrder, isDefaultVisibleColumn } from "./task-list-defaults"

/**
 * The toolbar's "Fields" choice for one page. Every page starts with the owner's D10 set (task-list-defaults.ts) —
 * the same for every role — and the rest of what it offers hidden. Only what the viewer switches by hand differs, and
 * only for this page view (session state: nothing is stored). Visible columns come back in D10 order, then the rest
 * in the page's catalogue order. `defaults` is the page's starting set: D10 everywhere except Global View, which adds
 * its source Folder column (CO-41, `GLOBAL_VIEW_DEFAULT_COLUMNS`).
 */
export function useTaskListColumns(
  scope: string,
  available: readonly ListColumn[],
  defaults: readonly ListColumn[] = DEFAULT_VISIBLE_COLUMNS
) {
  const [choice, setChoice] = useState<{ scope: string; switched: Partial<Record<ListColumn, boolean>> }>({
    scope,
    switched: {},
  })
  // Project/folder navigation can reuse this component. A different page starts again from the defaults.
  if (choice.scope !== scope) setChoice({ scope, switched: {} })
  const switched = choice.scope === scope ? choice.switched : {}

  function setColumnVisible(column: ListColumn, visible: boolean) {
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
