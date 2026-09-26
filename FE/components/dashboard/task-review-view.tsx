"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"

import { getTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import VideoReviewView from "@/components/dashboard/video-review-view"
import DocumentReviewView from "@/components/dashboard/review/document-review-view"

/**
 * The review page for any task: a Document task (VX-E04) is reviewed as text, everything else as a cut. The video view
 * loads and reports its own errors, so anything but a readable document task goes there.
 */
export default function TaskReviewView({
  taskId,
  assetId = null,
}: {
  taskId: string
  /** VX-OUTPUTS-001 — the output picked from the task's list; null opens the task's most recent upload. */
  assetId?: string | null
}) {
  const [result, setResult] = useState<{ taskId: string; task: TaskResponse | null } | null>(null)

  useEffect(() => {
    let cancelled = false
    getTask(taskId)
      .then(({ data }) => {
        if (!cancelled) setResult({ taskId, task: data })
      })
      .catch(() => {
        if (!cancelled) setResult({ taskId, task: null })
      })
    return () => {
      cancelled = true
    }
  }, [taskId])

  if (result?.taskId !== taskId) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Loading review…
      </p>
    )
  }
  if (result.task?.kind === "DOCUMENT") {
    return <DocumentReviewView key={taskId} taskId={taskId} initialTask={result.task} />
  }
  return <VideoReviewView taskId={taskId} assetId={assetId} />
}
