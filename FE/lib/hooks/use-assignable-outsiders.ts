"use client"

import { useCallback, useState } from "react"

import { getAssignableOutsiders } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"

/** One folder's answer is shared this long: a task list has a picker on every row, and this list rarely changes. */
const FRESH_FOR_MS = 30_000

const NOBODY: WorkspaceMemberRow[] = []

interface FolderRead {
  readAt: number
  /** The last answer, kept for a picker that opens or mounts while the next one is on its way. */
  rows: WorkspaceMemberRow[] | null
  pending: Promise<WorkspaceMemberRow[]>
}

const reads = new Map<string, FolderRead>()

function readOutsiders(folderId: string): Promise<WorkspaceMemberRow[]> {
  const known = reads.get(folderId)
  if (known && Date.now() - known.readAt < FRESH_FOR_MS) return known.pending
  const read: FolderRead = { readAt: Date.now(), rows: known?.rows ?? null, pending: Promise.resolve(NOBODY) }
  read.pending = getAssignableOutsiders(folderId).then(
    ({ data }) => {
      // They count as an Editor already: that is the role assigning them gives them.
      read.rows = data.map((person) => ({ ...person, role: "MEMBER" }))
      return read.rows
    },
    () => {
      // A 403 (this viewer can't assign here) or a failed read: no group, and the next opening asks again.
      reads.delete(folderId)
      return NOBODY
    }
  )
  reads.set(folderId, read)
  return read.pending
}

/**
 * The agency's people who are not in this folder, for an Editor picker: `load` when it opens. No folder (a selection across
 * folders, a Manager picker) means nobody. `outsiders` keeps the last answer between pickers, so a row that remounts right
 * after a pick can still name the person until the folder's roster holds them.
 */
export function useAssignableOutsiders(folderId: string | null | undefined) {
  const [loaded, setLoaded] = useState<{ folderId: string; rows: WorkspaceMemberRow[] } | null>(null)
  const load = useCallback(() => {
    if (!folderId) return
    void readOutsiders(folderId).then((rows) => setLoaded({ folderId, rows }))
  }, [folderId])
  const outsiders = !folderId ? NOBODY : loaded?.folderId === folderId ? loaded.rows : (reads.get(folderId)?.rows ?? NOBODY)
  return { outsiders, load }
}
