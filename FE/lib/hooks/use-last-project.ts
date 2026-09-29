"use client"

import { useCallback } from "react"

import { useStoredString } from "@/lib/hooks/use-stored-preference"

const LAST_PROJECT_KEY = "velox-last-project"
/**
 * Only a project page (optionally one of its subfolders) is ever remembered — never an arbitrary path. Pages lived
 * under /dashboard until that prefix was dropped; a path saved then is still read (without the prefix), so the
 * Projects rail keeps bringing people back to where they were.
 */
const PROJECT_PATH = /^(?:\/dashboard)?(\/projects\/(\d+)(?:\?folder=[A-Za-z0-9-]{1,64})?)$/

/**
 * VX-D31 — the project (and subfolder) last open in this browser, so the Projects rail brings you back to it instead
 * of the task list. Per browser; nothing is sent to the server.
 */
export function useLastProject(): {
  path: string | null
  projectId: number | null
  remember: (projectId: number, folderId?: string | null) => void
  forget: () => void
} {
  const [stored, setStored] = useStoredString(LAST_PROJECT_KEY)
  const match = stored ? PROJECT_PATH.exec(stored) : null

  const remember = useCallback(
    (projectId: number, folderId?: string | null) => {
      const path = `/projects/${projectId}${folderId ? `?folder=${encodeURIComponent(folderId)}` : ""}`
      if (PROJECT_PATH.test(path)) setStored(path)
    },
    [setStored]
  )
  const forget = useCallback(() => setStored(null), [setStored])

  return { path: match ? match[1] : null, projectId: match ? Number(match[2]) : null, remember, forget }
}
