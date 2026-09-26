"use client"

import { useEffect, useState } from "react"

import { getHqHistory } from "@/lib/api"
import type { HqActivity } from "@/lib/api"
import { formatRelativeTime } from "@/lib/notification-meta"
import { FormAlert } from "@/components/ui/form-alert"
import { Skeleton } from "@/components/ui/skeleton"
import { hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"
import HqPersonAvatar from "@/components/dashboard/hq/hq-person-avatar"

const ACTIVITY_TEXT: Record<string, (detail: string | null) => string> = {
  CREATED: (d) => (d ? `created this item in ${d}` : "created this item"),
  RENAMED: (d) => `renamed it to “${d ?? ""}”`,
  MOVED: (d) => `moved it to ${d ?? "another stage"}`,
  ASSIGNED: (d) => (d ? `assigned it to ${d}` : "removed the assignee"),
  DUE_DATE: (d) => (d ? `set the due date to ${new Date(`${d}T00:00:00`).toLocaleDateString()}` : "cleared the due date"),
  FIELDS: () => "updated the details",
  DOCUMENT_EDITED: () => "edited the document",
  ANNOUNCED: () => "notified the team",
  FILE_ADDED: (d) => `added ${d ?? "a file"}`,
  FILE_REMOVED: (d) => `removed ${d ?? "a file"}`,
}

const describe = (line: HqActivity) => (ACTIVITY_TEXT[line.kind] ?? (() => "changed this item"))(line.detail)

/** The item's History tab (VX-D23): the last 100 changes, newest first. */
export default function HqItemHistory({ profileId, itemId }: { profileId: string; itemId: string }) {
  const [lines, setLines] = useState<HqActivity[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getHqHistory(profileId, itemId)
      .then(({ data }) => !cancelled && setLines(data))
      .catch((err) => !cancelled && setError(hqErrorMessage(err, "Couldn't load the history.")))
    return () => {
      cancelled = true
    }
  }, [profileId, itemId])

  if (error) return <FormAlert variant="error">{error}</FormAlert>
  if (!lines) return <Skeleton className="h-24" />
  if (lines.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">Nothing yet.</p>
  return (
    <ol className="flex flex-col gap-3">
      {lines.map((line) => (
        <li key={line.id} className="flex items-start gap-2.5 text-sm">
          <HqPersonAvatar person={line.actor} />
          <p className="min-w-0 flex-1">
            <span className="font-medium">{line.actor?.name ?? "Former member"}</span> {describe(line)}
            <span className="ml-1.5 text-xs text-muted-foreground">{formatRelativeTime(line.createdAt)}</span>
          </p>
        </li>
      ))}
    </ol>
  )
}
