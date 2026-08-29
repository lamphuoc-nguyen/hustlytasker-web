"use client"

import { useEffect, useState } from "react"
import { ExternalLink, Film, Play } from "lucide-react"

import { cn } from "@/lib/utils"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { formatUsd, formatVnd } from "@/lib/format-money"
import { getVideoPreviewInfo } from "@/lib/video-preview"
import { TASK_STATUS_LABELS, TASK_STATUS_STYLES, isKnownTaskStatus } from "@/lib/constants/task"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { ApiError, getTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import TaskComments from "@/components/dashboard/task-comments"

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null
  return dateTimeFormatter.format(new Date(iso))
}

function VideoPreview({ url }: { url: string | null }) {
  const info = getVideoPreviewInfo(url)

  if (!info) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/40 text-muted-foreground">
        <Film className="size-6" strokeWidth={1.5} />
        <span className="text-xs">No video submitted</span>
      </div>
    )
  }

  return (
    <a
      href={info.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group relative block aspect-video w-full overflow-hidden rounded-xl bg-black"
      title={`Open ${info.hostname}`}
    >
      {info.thumbnailUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={info.thumbnailUrl}
          alt="Video preview"
          className="size-full object-cover opacity-90 transition-opacity group-hover:opacity-70"
        />
      ) : (
        <div className="flex size-full items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
          <Film className="size-8 text-white/40" strokeWidth={1.5} />
        </div>
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-white/90 shadow-lg transition-transform group-hover:scale-110">
          <Play className="size-5 translate-x-0.5 fill-black text-black" />
        </span>
      </span>
      <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
        <ExternalLink className="size-2.5" />
        {info.hostname}
      </span>
    </a>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right font-medium text-foreground">{value}</span>
    </div>
  )
}

function LinkRow({ label, href }: { label: string; href: string | null }) {
  if (!href) return null
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-w-0 items-center gap-1 truncate font-medium text-primary hover:underline"
      >
        <span className="truncate">{href}</span>
        <ExternalLink className="size-3 shrink-0" />
      </a>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col rounded-lg border border-border px-3.5 py-3">
      <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="flex flex-col divide-y divide-border">{children}</div>
    </div>
  )
}

interface TaskDetailModalProps {
  taskId: string | null
  onOpenChange: (open: boolean) => void
  members: WorkspaceMemberRow[]
  isWorkspaceAdmin: boolean
}

export default function TaskDetailModal({
  taskId,
  onOpenChange,
  members,
  isWorkspaceAdmin,
}: TaskDetailModalProps) {
  const [loadedTask, setTask] = useState<TaskResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!taskId) return
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const res = await getTask(taskId!)
        if (!cancelled) setTask(res.data)
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load task.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [taskId])

  // Only trust `loadedTask` once it matches the currently requested id — this
  // avoids flashing the previous task's data while a new one is loading.
  const task = loadedTask && loadedTask.id === taskId ? loadedTask : null
  const assignee = members.find((m) => m.userId === task?.assigneeId)
  const status = task && isKnownTaskStatus(task.status) ? task.status : null
  const description = task?.notesEn || task?.notesVi || ""
  const hasFrameAccess = Boolean(task?.frameUsername || task?.framePassword || task?.frameNote)
  const hasClientFeedback = Boolean(
    task?.clientFeedback || task?.clientReview || task?.clientReviewedAt
  )

  return (
    <Dialog open={taskId !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading task...</p>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive">{error}</p>
        ) : task ? (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,280px)_1fr]">
              <VideoPreview url={task.fileLink || task.productLink} />

              <div className="flex min-w-0 flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    className={cn("border-none", status ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground")}
                  >
                    {status ? TASK_STATUS_LABELS[status] : task.status}
                  </Badge>
                  <Badge variant="outline">{task.type}</Badge>
                  {task.isPenalized && <Badge variant="destructive">Penalized</Badge>}
                  {task.isArchived && <Badge variant="secondary">Archived</Badge>}
                </div>

                <h2 className="font-heading text-xl font-bold break-words text-foreground">
                  {task.title}
                </h2>

                {description ? (
                  <div
                    className="max-h-40 overflow-y-auto text-sm text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                    dangerouslySetInnerHTML={{ __html: sanitizeNotesHtml(description) }}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">No description added.</p>
                )}

                <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs text-muted-foreground">
                  <span>
                    Assignee:{" "}
                    <span className="font-medium text-foreground">
                      {assignee ? memberDisplayName(assignee) : "Unassigned"}
                    </span>
                  </span>
                  {task.deadline && (
                    <span>
                      Deadline:{" "}
                      <span className="font-medium text-foreground">
                        {formatDateTime(task.deadline)}
                      </span>
                    </span>
                  )}
                  {task.clientId !== null && (
                    <span>
                      Client: <span className="font-medium text-foreground">#{task.clientId}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Section title="Finance">
                <Row label="Job price" value={task.jobPriceUSD != null ? formatUsd(task.jobPriceUSD) : null} />
                <Row label="Editor wage" value={formatVnd(task.wageVND)} />
                <Row label="Exchange rate" value={`1 USD = ${task.exchangeRate.toLocaleString("en-US")} VND`} />
                <Row label="Invoice status" value={task.invoiceStatus} />
              </Section>

              <Section title="Lifecycle">
                <Row label="Claim source" value={task.claimSource} />
                <Row label="Claimed at" value={formatDateTime(task.claimedAt)} />
                <Row label="Duration" value={task.duration} />
                <Row label="Created" value={formatDateTime(task.createdAt)} />
                <Row label="Updated" value={formatDateTime(task.updatedAt)} />
              </Section>
            </div>

            {(task.references || task.resources || task.fileLink || task.productLink || task.collectFilesLink || task.submissionFolder) && (
              <Section title="Assets & links">
                <Row label="References" value={task.references} />
                <Row label="Resources" value={task.resources} />
                <LinkRow label="Submission" href={task.fileLink} />
                <LinkRow label="Product link" href={task.productLink} />
                <LinkRow label="Collected files" href={task.collectFilesLink} />
                <LinkRow label="Submission folder" href={task.submissionFolder} />
              </Section>
            )}

            {hasFrameAccess && (
              <Section title="Frame.io access">
                <Row label="Username" value={task.frameUsername} />
                <Row label="Password" value={task.framePassword} />
                <Row label="Note" value={task.frameNote} />
              </Section>
            )}

            {hasClientFeedback && (
              <Section title="Client feedback">
                <Row label="Feedback" value={task.clientFeedback} />
                <Row label="Review" value={task.clientReview} />
                <Row label="Reviewed at" value={formatDateTime(task.clientReviewedAt)} />
              </Section>
            )}

            <TaskComments taskId={task.id} members={members} isWorkspaceAdmin={isWorkspaceAdmin} />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
