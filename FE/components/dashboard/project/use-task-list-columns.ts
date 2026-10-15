"use client"

import { useState } from "react"

import type { ListColumn } from "./project-task-list"

/** Every available column starts visible; only explicit opt-outs belong to the current page. */
export function useTaskListColumns(scope: string, available: readonly ListColumn[]) {
  const [choice, setChoice] = useState<{ scope: string; hidden: ListColumn[] }>({ scope, hidden: [] })
  // Project/folder navigation can reuse this component. A different page starts with all its fields.
  if (choice.scope !== scope) setChoice({ scope, hidden: [] })
  const hidden = choice.scope === scope ? choice.hidden : []

  function setColumnVisible(column: ListColumn, visible: boolean) {
    setChoice((previous) => {
      const next = new Set(previous.scope === scope ? previous.hidden : [])
      if (visible) next.delete(column)
      else next.add(column)
      return { scope, hidden: [...next] }
    })
  }

  // Derive from the current catalogue, not a snapshot: newly added fields also appear in an open tab.
  return { columns: available.filter((column) => !hidden.includes(column)), setColumnVisible }
}
