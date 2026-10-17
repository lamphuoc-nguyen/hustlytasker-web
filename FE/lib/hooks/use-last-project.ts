"use client"

import { useCallback } from "react"

import { useStoredString } from "@/lib/hooks/use-stored-preference"

const LAST_PROJECT_KEY = "velox-last-project"
/** Only a project page (optionally one of its subfolders) is ever remembered — never an arbitrary path. */
const PROJECT_PATH = /^\/dashboard\/projects\/(\d+)(?:\?([^#]*))?$/
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/
const PROJECT_VIEWS = new Set(["list", "kanban", "folders", "workload", "calendar", "analytics"])
function parseProjectPath(path: string) {
  const match = PROJECT_PATH.exec(path)
  if (!match) return null
  const params = new URLSearchParams(match[2])
  for (const [key, value] of params) {
    if ((key === "folder" || key === "folderScope") && SAFE_ID.test(value)) continue
    if (key === "view" && PROJECT_VIEWS.has(value)) continue
    return null
  }
  return match
}

/**
 * VX-D31 — the project (and subfolder) last open in this browser, so the Projects rail brings you back to it instead
 * of the task list. Per browser; nothing is sent to the server.
 */
export function useLastProject(): {
  path: string | null
  projectId: number | null
  remember: (projectId: number, folderId?: string | null, workspaceId?: string | null, view?: string) => void
  forget: () => void
} {
  const [stored, setStored] = useStoredString(LAST_PROJECT_KEY)
  const match = stored ? parseProjectPath(stored) : null

  const remember = useCallback(
    (projectId: number, folderId?: string | null, workspaceId?: string | null, view?: string) => {
      const params = new URLSearchParams()
      if (folderId) params.set("folder", folderId)
      if (workspaceId) params.set("folderScope", workspaceId)
      if (view) params.set("view", view)
      const path = `/dashboard/projects/${projectId}${params.size ? `?${params}` : ""}`
      if (parseProjectPath(path)) setStored(path)
    },
    [setStored]
  )
  const forget = useCallback(() => setStored(null), [setStored])

  return { path: match ? stored : null, projectId: match ? Number(match[1]) : null, remember, forget }
}
