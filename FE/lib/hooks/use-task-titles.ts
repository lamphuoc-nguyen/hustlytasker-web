"use client"

import { useEffect, useState } from "react"

import { getTask } from "@/lib/api"

/** Titles already looked up this session (null = not readable — gone, or another workspace's). */
const titles = new Map<string, string | null>()
/** At most this many lookups per change, so a folder full of task folders can't fan out into hundreds of reads. */
const MAX_LOOKUPS = 60

/**
 * The titles of the given tasks, read once each and kept for the session. For names the API only knows by task id — a
 * task's folder in Storage is named after the task's id, so a rename never breaks it; people should see the title.
 */
export function useTaskTitles(taskIds: string[]): Map<string, string> {
  const key = [...new Set(taskIds)].sort().join(",")
  const [, setLoaded] = useState(0)

  useEffect(() => {
    const missing = key ? key.split(",").filter((id) => !titles.has(id)).slice(0, MAX_LOOKUPS) : []
    if (missing.length === 0) return
    let cancelled = false
    Promise.all(
      missing.map((id) =>
        getTask(id)
          .then(({ data }) => titles.set(id, data.title))
          .catch(() => titles.set(id, null))
      )
    ).then(() => {
      if (!cancelled) setLoaded((n) => n + 1)
    })
    return () => {
      cancelled = true
    }
  }, [key])

  const out = new Map<string, string>()
  for (const id of key ? key.split(",") : []) {
    const title = titles.get(id)
    if (title) out.set(id, title)
  }
  return out
}

/** A folder's name as people should read it: a task folder shows its task's title (keeping any " (2)" suffix). */
export function folderDisplayName(
  folder: { name: string; taskId: string | null },
  taskTitles: Map<string, string>
): string {
  if (!folder.taskId || !folder.name.startsWith(folder.taskId)) return folder.name
  const title = taskTitles.get(folder.taskId)
  return title ? title + folder.name.slice(folder.taskId.length) : folder.name
}
