"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { getTaskMediaSummary } from "@/lib/api"
import type { TaskMediaOutput } from "@/lib/api"
import { formatClock } from "@/lib/format-timecode"
import { buttonVariants } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import FeedbackBadge from "@/components/dashboard/feedback-badge"
import TaskPoster from "@/components/dashboard/project/task-poster"

function aspectOf(output: TaskMediaOutput): string | null {
  const { width, height } = output
  if (!width || !height) return null
  // The two shapes this agency actually delivers; anything else is stated as it measured.
  const ratio = width / height
  if (Math.abs(ratio - 16 / 9) < 0.02) return "16:9"
  if (Math.abs(ratio - 9 / 16) < 0.02) return "9:16"
  if (Math.abs(ratio - 1) < 0.02) return "1:1"
  return `${width}×${height}`
}

function durationOf(output: TaskMediaOutput): string | null {
  if (!output.durationMs || output.durationMs <= 0) return null
  const seconds = Math.round(output.durationMs / 1000)
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`
  return formatClock(seconds)
}

/**
 * VX-OUTPUTS-001 — a task can deliver several finished pieces (a main video and its opening clips). They are the
 * task's outputs: separate deliverables, not older cuts of one. Each keeps its own versions and its own review.
 *
 * <p>Footage is not among them: the links in "Resources for this video" belong to the task and every output is made
 * from the same material, which is the point of keeping them on one task.
 */
export default function TaskOutputsSection({
  taskId,
  workspaceId,
  taskType,
}: {
  taskId: string
  workspaceId: string
  /** The task's own type, which is what a video poster is labelled with. */
  taskType: string
}) {
  const [result, setResult] = useState<{ taskId: string; outputs: TaskMediaOutput[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    getTaskMediaSummary(workspaceId, [taskId])
      .then((summaries) => {
        if (!cancelled) setResult({ taskId, outputs: summaries[0]?.outputs ?? [] })
      })
      .catch(() => {
        if (!cancelled) setResult({ taskId, outputs: [] })
      })
    return () => {
      cancelled = true
    }
  }, [taskId, workspaceId])

  const outputs = result?.taskId === taskId ? result.outputs : null

  if (outputs === null) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-border px-3.5 py-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-12 w-full" />
      </div>
    )
  }

  // One output is just "the deliverable" — the Delivery card above already shows it. This section is for the case
  // the wireframe is about: a task that carries more than one.
  if (outputs.length < 2) return null

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border px-3.5 py-3">
      <div className="flex items-center gap-1.5">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {outputs.length} outputs
        </h3>
        <HelpTip
          topic="outputs"
          content="Each output has its own versions and review. They share this task's footage links."
        />
      </div>

      <ul className="flex flex-col divide-y divide-border">
        {outputs.map((output) => {
          const facts = [durationOf(output), aspectOf(output), output.versionNumber != null ? `Version ${output.versionNumber}` : null]
            .filter(Boolean)
            .join(" · ")
          return (
            <li key={output.assetId} className="flex items-center gap-3 py-2">
              <TaskPoster
                type={output.mediaKind === "VIDEO" ? taskType : "Document"}
                summary={output}
                className="h-11 w-20 shrink-0 rounded-md"
                iconClassName="size-4"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{output.name}</span>
                  <FeedbackBadge count={output.openFeedbackCount} />
                </span>
                <span className="truncate text-xs text-muted-foreground">{facts || "No version yet"}</span>
              </div>
              {/* Opens this output, not whatever was uploaded to the task last — that is what `?asset=` is for. */}
              <Link
                href={`/dashboard/tasks/${taskId}/review?asset=${encodeURIComponent(output.assetId)}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Open output
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
