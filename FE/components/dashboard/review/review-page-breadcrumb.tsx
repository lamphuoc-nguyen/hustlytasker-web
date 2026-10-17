"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"

import { getReviewFolder, type ReviewFolderResponse } from "@/lib/api"
import { folderDisplayName, useTaskTitles } from "@/lib/hooks/use-task-titles"
import { storageHref, storageOriginOf, type StorageOrigin } from "@/lib/review-origin"
import { withFolderScope } from "@/lib/folder-navigation"

/**
 * The standalone review page's "where this is" (video review R1, V11). Opened from Storage (`?from=files&folder=`) it
 * reads Storage › {folder} › Review and leads back there; otherwise Task Board › {project} › Review, as before.
 */
interface ReviewProjectLocation {
  clientId: number | null
  clientName: string | null
  workspaceId: string | null
}

export function ReviewPageBreadcrumb({ clientId, clientName, workspaceId }: ReviewProjectLocation) {
  const projectCrumbs = <ProjectCrumbs clientId={clientId} clientName={clientName} workspaceId={workspaceId} />
  return (
    // useSearchParams below: its own boundary, so the page around it renders without waiting for the query.
    <Suspense fallback={projectCrumbs}>
      <OriginCrumbs projectCrumbs={projectCrumbs} />
    </Suspense>
  )
}

function OriginCrumbs({ projectCrumbs }: { projectCrumbs: React.ReactNode }) {
  const searchParams = useSearchParams()
  const origin = storageOriginOf(searchParams)
  if (!origin) return projectCrumbs
  return <StorageCrumbs key={origin.folderId ?? ""} origin={origin} />
}

function StorageCrumbs({ origin }: { origin: StorageOrigin }) {
  // The folder's name, read once; until then (or when it can't be read) the link still works, labelled "Folder".
  const [folder, setFolder] = useState<ReviewFolderResponse | null>(null)
  const taskTitles = useTaskTitles(folder?.taskId ? [folder.taskId] : [])
  useEffect(() => {
    if (!origin.folderId) return
    let cancelled = false
    getReviewFolder(origin.folderId)
      .then(({ data }) => {
        if (!cancelled) setFolder(data.folder)
      })
      .catch(() => {
        // No name — the crumb keeps its generic label.
      })
    return () => {
      cancelled = true
    }
  }, [origin.folderId])

  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      <Link href="/dashboard/files" className="hover:text-foreground">
        Storage
      </Link>
      {origin.folderId && (
        <>
          <span aria-hidden="true">/</span>
          <Link href={storageHref(origin)} className="truncate hover:text-foreground">
            {folder ? folderDisplayName(folder, taskTitles) : "Folder"}
          </Link>
        </>
      )}
      <span aria-hidden="true">/</span>
      <span className="text-foreground">Review</span>
    </nav>
  )
}

function ProjectCrumbs({ clientId, clientName, workspaceId }: ReviewProjectLocation) {
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      <Link href="/dashboard/tasks" className="hover:text-foreground">
        Task Board
      </Link>
      {clientId != null && clientName && (
        <>
          <span aria-hidden="true">/</span>
          <Link href={withFolderScope(`/dashboard/projects/${clientId}`, workspaceId)} className="truncate hover:text-foreground">
            {clientName}
          </Link>
        </>
      )}
      <span aria-hidden="true">/</span>
      <span className="text-foreground">Review</span>
    </nav>
  )
}
