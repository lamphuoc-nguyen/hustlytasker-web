"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Loader2,
  Pause,
  Play,
  Reply,
  RotateCcw,
  RotateCw,
  Send,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { REVIEW_PIPELINE_STATUSES, TASK_STATUS_LABELS, TASK_STATUS_STYLES, TERMINAL_STATUSES, isKnownTaskStatus } from "@/lib/constants/task"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { uploadFileForTaskReview, UploadAbortedError, type UploadProgress } from "@/lib/review-upload"
import {
  ApiError,
  abortReviewUpload,
  approveAndSendToClient,
  confirmReviewFixDone,
  createReviewComment,
  getReviewAssetForTask,
  getReviewComments,
  getReviewPlaybackTicket,
  getTask,
  updateTaskStatus,
} from "@/lib/api"
import type {
  PlaybackTicketResponse,
  ReviewCommentResponse,
  TaskReviewAssetResponse,
  TaskResponse,
} from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Message, MessageAvatar, MessageContent, MessageFooter } from "@/components/ui/message"
import { Marker, MarkerContent } from "@/components/ui/marker"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

/* ─────────────────────────────────────────────
   Review-pipeline status constants
   (mirrors xyz.hustlytasker.task.util.TaskStatusCatalog)
───────────────────────────────────────────── */
const REVIEW_A2 = "Đã nộp video (nội bộ)" // submitted for internal review
const REVIEW_A3 = "Đang sửa feedback (nội bộ)" // internal reviewer requested changes
const REVIEW_A4 = "Đã sửa feedback (nội bộ)" // editor confirmed internal fix
const REVIEW_A6 = "Đã nhận feedback (khách)" // client requested changes
const REVIEW_A7 = "Đã sửa feedback (khách)" // editor confirmed client fix

const POLL_INTERVAL_MS = 4000

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, "0")}`
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value.toFixed(1)} ${units[i]}`
}

function SkipButton({
  direction,
  seconds,
  onClick,
}: {
  direction: "back" | "forward"
  seconds: number
  onClick: () => void
}) {
  const Icon = direction === "back" ? RotateCcw : RotateCw
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${direction === "back" ? "Rewind" : "Forward"} ${seconds} seconds`}
      className="relative flex size-8 items-center justify-center text-white/90 transition-colors hover:text-white"
    >
      <Icon className="size-5" strokeWidth={1.75} />
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[9px] font-semibold">
        {seconds}
      </span>
    </button>
  )
}

interface CommentThread {
  root: ReviewCommentResponse
  replies: ReviewCommentResponse[]
}

function buildThreads(comments: ReviewCommentResponse[]): CommentThread[] {
  const roots = comments.filter((c) => c.parentId === null)
  return roots
    .map((root) => ({
      root,
      replies: comments
        .filter((c) => c.parentId === root.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    }))
    .sort((a, b) => {
      const ta = a.root.timecodeMs ?? Number.POSITIVE_INFINITY
      const tb = b.root.timecodeMs ?? Number.POSITIVE_INFINITY
      return ta - tb
    })
}

function CommentBubble({
  comment,
  authorName,
  authorAvatarUrl,
  isOwn,
  onSeek,
  onReply,
}: {
  comment: ReviewCommentResponse
  authorName: string
  authorAvatarUrl?: string | null
  isOwn: boolean
  onSeek: (ms: number) => void
  onReply?: () => void
}) {
  return (
    <Message align={isOwn ? "end" : "start"}>
      <MessageAvatar>
        <Avatar size="sm">
          <AvatarImage src={authorAvatarUrl || undefined} alt={authorName} />
          <AvatarFallback>{getInitials(authorName)}</AvatarFallback>
        </Avatar>
      </MessageAvatar>
      <MessageContent>
        <div className="flex items-center gap-1.5 px-1">
          <span className="text-xs font-medium text-foreground">{authorName}</span>
          {comment.timecodeMs !== null && (
            <Marker>
              <MarkerContent
                asChild
                onClick={() => onSeek(comment.timecodeMs as number)}
                className="cursor-pointer bg-primary/10 text-primary hover:bg-primary/15"
              >
                {formatTime(comment.timecodeMs / 1000)}
              </MarkerContent>
            </Marker>
          )}
        </div>

        <Bubble variant={isOwn ? "default" : "muted"}>
          <BubbleContent>{comment.body}</BubbleContent>
        </Bubble>

        <MessageFooter className="flex items-center gap-2">
          <span>{formatDateLabel(comment.createdAt)}</span>
          {onReply && (
            <button
              type="button"
              onClick={onReply}
              className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <Reply className="size-3" />
              Reply
            </button>
          )}
        </MessageFooter>
      </MessageContent>
    </Message>
  )
}

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
export default function VideoReviewView({ taskId }: { taskId: string }) {
  const { user: currentUser } = useCurrentUser()
  const {
    profile,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)

  const videoRef = useRef<HTMLVideoElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // `null` = not loaded yet (still loading, unless `taskError` is set).
  const [task, setTask] = useState<TaskResponse | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)
  const taskLoading = task === null && taskError === null

  // `undefined` = not loaded yet; `null` = loaded, no video submitted.
  const [reviewAsset, setReviewAsset] = useState<TaskReviewAssetResponse | null | undefined>(undefined)
  const [assetError, setAssetError] = useState<string | null>(null)
  const assetLoading = reviewAsset === undefined && assetError === null

  const [playback, setPlayback] = useState<PlaybackTicketResponse | null>(null)
  const [playbackError, setPlaybackError] = useState<string | null>(null)

  const [comments, setComments] = useState<ReviewCommentResponse[]>([])
  const [commentError, setCommentError] = useState<string | null>(null)

  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null)
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSessionId, setUploadSessionId] = useState<string | null>(null)
  const [cancellingUpload, setCancellingUpload] = useState(false)
  const uploadAbortRef = useRef<AbortController | null>(null)

  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [draft, setDraft] = useState("")
  const [attachTimestamp, setAttachTimestamp] = useState(true)
  const [replyTo, setReplyTo] = useState<string | null>(null)

  /* ---- load task + review asset ---- */

  const loadTask = useCallback(async () => {
    try {
      const res = await getTask(taskId)
      setTask(res.data)
      setTaskError(null)
    } catch (err) {
      setTaskError(err instanceof ApiError ? err.message : "Failed to load the task.")
    }
  }, [taskId])

  const loadReviewAsset = useCallback(async () => {
    try {
      const res = await getReviewAssetForTask(taskId)
      setReviewAsset(res.data)
      setAssetError(null)
    } catch (err) {
      setAssetError(err instanceof ApiError ? err.message : "Failed to load the review video.")
    }
  }, [taskId])

  useEffect(() => {
    // Inlined rather than calling loadTask()/loadReviewAsset() (which stay
    // around for on-demand refreshes from event handlers) — the lint rule
    // that flags synchronous setState-in-effect traces into a local
    // useCallback and flags this even though the actual setState only runs
    // after the awaited call resolves; an inline promise chain reads the
    // same way to a person but doesn't trip it.
    let cancelled = false
    getTask(taskId)
      .then((res) => {
        if (cancelled) return
        setTask(res.data)
        setTaskError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setTaskError(err instanceof ApiError ? err.message : "Failed to load the task.")
      })
    getReviewAssetForTask(taskId)
      .then((res) => {
        if (cancelled) return
        setReviewAsset(res.data)
        setAssetError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setAssetError(err instanceof ApiError ? err.message : "Failed to load the review video.")
      })
    return () => {
      cancelled = true
    }
  }, [taskId])

  /* ---- poll while the video is still uploading/encoding ---- */

  useEffect(() => {
    if (!reviewAsset) return
    if (reviewAsset.pipelineStatus === "READY" || reviewAsset.pipelineStatus === "FAILED") return
    const timer = setInterval(loadReviewAsset, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [reviewAsset, loadReviewAsset])

  /* ---- once ready, fetch a playback ticket + the comment thread ----
   * Intentionally doesn't reset `playback`/`comments` when not READY — the
   * render below only shows the player/sidebar in the READY branch, so stale
   * state here is simply never displayed, and it gets overwritten with fresh
   * data next time this effect's condition is met. */

  useEffect(() => {
    if (!reviewAsset || reviewAsset.pipelineStatus !== "READY") return
    let cancelled = false
    Promise.all([
      getReviewPlaybackTicket(reviewAsset.versionId),
      getReviewComments(reviewAsset.versionId),
    ])
      .then(([ticketRes, commentsRes]) => {
        if (cancelled) return
        setPlaybackError(null)
        setPlayback(ticketRes.data)
        setComments(commentsRes.data)
      })
      .catch((err) => {
        if (cancelled) return
        setPlaybackError(err instanceof ApiError ? err.message : "Failed to load the video.")
      })
    return () => {
      cancelled = true
    }
  }, [reviewAsset])

  /* ---- attach the Mux HLS stream once we have a ticket ---- */

  useEffect(() => {
    const video = videoRef.current
    if (!video || !playback) return

    let cancelled = false
    let hls: import("hls.js").default | null = null
    const src = `https://stream.mux.com/${playback.playbackId}.m3u8?token=${playback.token}`

    async function attach() {
      if (video!.canPlayType("application/vnd.apple.mpegurl")) {
        video!.src = src
        return
      }
      const { default: Hls } = await import("hls.js")
      if (cancelled) return
      if (Hls.isSupported()) {
        hls = new Hls()
        hls.loadSource(src)
        hls.attachMedia(video!)
      } else {
        setPlaybackError("This browser can't play back this video.")
      }
    }
    attach()

    return () => {
      cancelled = true
      hls?.destroy()
    }
  }, [playback])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTimeUpdate = () => setCurrentTime(video.currentTime)
    const onLoadedMetadata = () => setDuration(video.duration || 0)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    video.addEventListener("timeupdate", onTimeUpdate)
    video.addEventListener("loadedmetadata", onLoadedMetadata)
    video.addEventListener("play", onPlay)
    video.addEventListener("pause", onPause)
    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate)
      video.removeEventListener("loadedmetadata", onLoadedMetadata)
      video.removeEventListener("play", onPlay)
      video.removeEventListener("pause", onPause)
    }
  }, [playback])

  /* ---- upload ---- */

  const isAssignee = !!currentUser && !!task && task.assigneeId === currentUser.id
  const canManage = isWorkspaceAdmin || isAssignee
  // Backend `requireTaskHandoffAllowed`: only the task's current assignee may submit a video.
  const canUpload = isAssignee && !uploadProgress

  async function handleFileSelected(file: File | null) {
    if (!file || !workspaceId) return
    setUploadError(null)
    setUploadingFileName(file.name)
    setUploadProgress({ loadedBytes: 0, totalBytes: file.size })
    const controller = new AbortController()
    uploadAbortRef.current = controller
    try {
      await uploadFileForTaskReview(file, { workspaceId, taskId }, setUploadProgress, {
        signal: controller.signal,
        onSessionReady: setUploadSessionId,
      })
      await loadReviewAsset()
    } catch (err) {
      // A deliberate cancel (handleCancelUpload) already reset the UI itself —
      // surfacing it here too would flash an error for something the user asked for.
      if (!(err instanceof UploadAbortedError)) {
        setUploadError(err instanceof Error ? err.message : "Upload failed.")
      }
    } finally {
      uploadAbortRef.current = null
      setUploadProgress(null)
      setUploadingFileName(null)
      setUploadSessionId(null)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  /** Stops the in-flight PUT client-side and tells the API to release the session/R2 objects server-side. */
  async function handleCancelUpload() {
    setCancellingUpload(true)
    uploadAbortRef.current?.abort()
    try {
      if (uploadSessionId) await abortReviewUpload(uploadSessionId)
    } catch {
      // Best-effort — the session expires on its own even if this call fails,
      // and the client-side abort() above already stopped the upload either way.
    } finally {
      setCancellingUpload(false)
    }
  }

  /* ---- task-status / review actions ---- */

  const status = task?.status ?? null
  const isReady = reviewAsset?.pipelineStatus === "READY"
  const isReviewPipelineStatus =
    status !== null && (REVIEW_PIPELINE_STATUSES as string[]).includes(status)

  const canSubmitForReview =
    isReady &&
    canManage &&
    status !== null &&
    !isReviewPipelineStatus &&
    !(TERMINAL_STATUSES as string[]).includes(status)
  const canRequestChanges = isWorkspaceAdmin && status === REVIEW_A2
  const canApproveAndSend =
    isWorkspaceAdmin && (status === REVIEW_A2 || status === REVIEW_A4 || status === REVIEW_A7)
  const canConfirmFix = canManage && (status === REVIEW_A3 || status === REVIEW_A6)

  async function runAction(key: string, run: () => Promise<unknown>, failureMessage: string) {
    setActionLoading(key)
    setActionError(null)
    try {
      await run()
      await loadTask()
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : failureMessage)
    } finally {
      setActionLoading(null)
    }
  }

  function submitForReview() {
    if (!task) return
    runAction(
      "submit",
      () => updateTaskStatus(taskId, { status: REVIEW_A2, version: task.version }),
      "Failed to submit for review."
    )
  }

  function requestChanges() {
    if (!task) return
    runAction(
      "request-changes",
      () => updateTaskStatus(taskId, { status: REVIEW_A3, version: task.version }),
      "Failed to request changes."
    )
  }

  function approveAndSend() {
    if (!reviewAsset) return
    runAction(
      "approve-send",
      () => approveAndSendToClient(reviewAsset.assetId),
      "Failed to send this video to the client."
    )
  }

  function confirmFix() {
    if (!reviewAsset) return
    runAction(
      "confirm-fix",
      () => confirmReviewFixDone(reviewAsset.assetId),
      "Failed to confirm the fix."
    )
  }

  /* ---- player controls ---- */

  function togglePlay() {
    const video = videoRef.current
    if (!video) return
    if (video.paused) video.play()
    else video.pause()
  }

  function skip(deltaSeconds: number) {
    const video = videoRef.current
    if (!video) return
    video.currentTime = Math.min(Math.max(video.currentTime + deltaSeconds, 0), duration || video.currentTime)
  }

  function seekTo(seconds: number) {
    const video = videoRef.current
    if (!video) return
    video.currentTime = seconds
    setCurrentTime(seconds)
  }

  function handleVolumeChange(next: number) {
    const video = videoRef.current
    setVolume(next)
    if (video) video.volume = next
    if (next > 0 && muted) {
      setMuted(false)
      if (video) video.muted = false
    }
  }

  function toggleMute() {
    const video = videoRef.current
    const next = !muted
    setMuted(next)
    if (video) video.muted = next
  }

  const threads = useMemo(() => buildThreads(comments), [comments])
  const authorInfo = useCallback(
    (authorId: string | null) => {
      const member = authorId ? members.find((m) => m.userId === authorId) : undefined
      return {
        name: member ? memberDisplayName(member) : "Unknown",
        avatarUrl: member?.avatarUrl ?? null,
      }
    },
    [members]
  )

  async function submitComment() {
    const body = draft.trim()
    if (!body || !reviewAsset) return
    setCommentError(null)
    try {
      const res = await createReviewComment(reviewAsset.versionId, {
        body,
        parentId: replyTo ?? undefined,
        timecodeMs: replyTo === null && attachTimestamp ? Math.round(currentTime * 1000) : undefined,
      })
      setComments((prev) => [...prev, res.data])
      setDraft("")
      setReplyTo(null)
    } catch (err) {
      setCommentError(err instanceof ApiError ? err.message : "Failed to post comment.")
    }
  }

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0
  const replyTarget = replyTo ? comments.find((c) => c.id === replyTo) : null

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/dashboard/tasks"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Back to tasks"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-heading text-xl font-semibold text-foreground">
              {taskLoading ? "Loading…" : task?.title ?? "Task not found"}
            </h1>
            {status && (
              <span
                className={cn(
                  "mt-0.5 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
                  isKnownTaskStatus(status) ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
                )}
              >
                {isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : status}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUpload && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3.5" />
              {reviewAsset ? "Upload new version" : "Upload video"}
            </Button>
          )}
          {canSubmitForReview && (
            <Button size="sm" disabled={actionLoading !== null} onClick={submitForReview}>
              {actionLoading === "submit" && <Loader2 className="size-3.5 animate-spin" />}
              Submit for review
            </Button>
          )}
          {canRequestChanges && (
            <Button variant="outline" size="sm" disabled={actionLoading !== null} onClick={requestChanges}>
              {actionLoading === "request-changes" && <Loader2 className="size-3.5 animate-spin" />}
              Request changes
            </Button>
          )}
          {canConfirmFix && (
            <Button variant="outline" size="sm" disabled={actionLoading !== null} onClick={confirmFix}>
              {actionLoading === "confirm-fix" && <Loader2 className="size-3.5 animate-spin" />}
              Confirm fix done
            </Button>
          )}
          {canApproveAndSend && (
            <Button size="sm" className="gap-1.5" disabled={actionLoading !== null} onClick={approveAndSend}>
              {actionLoading === "approve-send" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              Approve &amp; send to client
            </Button>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
      />

      {taskError && <FormAlert variant="error">{taskError}</FormAlert>}
      {assetError && <FormAlert variant="error">{assetError}</FormAlert>}
      {uploadError && <FormAlert variant="error">{uploadError}</FormAlert>}
      {actionError && <FormAlert variant="error">{actionError}</FormAlert>}

      {/* Body */}
      {taskLoading || assetLoading ? (
        <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Loading…
        </div>
      ) : !reviewAsset && !uploadingFileName ? (
        <EmptyState
          canUpload={isAssignee}
          hasAssignee={task?.assigneeId != null}
          assigneeName={
            task?.assigneeId ? memberDisplayName(members.find((m) => m.userId === task.assigneeId) ?? { userId: task.assigneeId, role: "MEMBER", username: null, displayName: null, avatarUrl: null }) : null
          }
          onPick={() => fileInputRef.current?.click()}
        />
      ) : uploadingFileName || reviewAsset?.pipelineStatus === "UPLOADING" || reviewAsset?.pipelineStatus === "UPLOADED" ? (
        <ProcessingState
          fileName={uploadingFileName ?? reviewAsset?.fileName ?? ""}
          label="Uploading…"
          progress={uploadProgress}
          // Only the client-side PUT phase (uploadingFileName set, this browser
          // tab is actively sending bytes) can be cancelled — once the pipeline
          // reports UPLOADING/UPLOADED on its own (e.g. a different tab/device
          // started it), there's no local AbortController for this button to stop.
          onCancel={uploadingFileName ? handleCancelUpload : undefined}
          cancelling={cancellingUpload}
        />
      ) : reviewAsset?.pipelineStatus === "PROCESSING" ? (
        <ProcessingState fileName={reviewAsset.fileName} label="Processing video — this can take a few minutes." />
      ) : reviewAsset?.pipelineStatus === "FAILED" ? (
        <FailedState
          fileName={reviewAsset.fileName}
          errorMessage={reviewAsset.errorMessage}
          canUpload={isAssignee}
          onRetry={() => fileInputRef.current?.click()}
        />
      ) : (
        <div className="flex h-[calc(100dvh-16rem)] min-h-[520px] gap-5">
          {/* Video column */}
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {playbackError ? (
              <FormAlert variant="error">{playbackError}</FormAlert>
            ) : (
              <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl bg-black">
                <video ref={videoRef} className="max-h-full max-w-full" onClick={togglePlay} playsInline />

                <div className="absolute inset-x-0 bottom-[52px] px-4">
                  <div className="relative h-0">
                    {duration > 0 &&
                      threads.map(({ root }) =>
                        root.timecodeMs === null ? null : (
                          <button
                            key={root.id}
                            type="button"
                            title={`${authorInfo(root.authorId).name}: ${root.body}`}
                            onClick={() => seekTo(root.timecodeMs! / 1000)}
                            className="absolute top-0 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 ring-2 ring-black/60 transition-transform hover:scale-125"
                            style={{ left: `${(root.timecodeMs! / 1000 / duration) * 100}%` }}
                          />
                        )
                      )}
                  </div>
                </div>

                <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 bg-gradient-to-t from-black/80 to-transparent px-4 pt-6 pb-3">
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.01}
                    value={currentTime}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/25 accent-white [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
                    style={{
                      background: `linear-gradient(to right, white ${progressPct}%, rgba(255,255,255,0.25) ${progressPct}%)`,
                    }}
                    aria-label="Seek"
                  />
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={playing ? "Pause" : "Play"}
                      className="flex size-8 items-center justify-center text-white transition-colors hover:text-white/80"
                    >
                      {playing ? (
                        <Pause className="size-5" fill="currentColor" />
                      ) : (
                        <Play className="size-5" fill="currentColor" />
                      )}
                    </button>
                    <SkipButton direction="back" seconds={30} onClick={() => skip(-30)} />
                    <SkipButton direction="forward" seconds={30} onClick={() => skip(30)} />

                    <div className="flex-1" />

                    <span className="font-mono text-xs text-white/90 tabular-nums">
                      {formatTime(currentTime)} / {formatTime(duration)}
                    </span>

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? "Unmute" : "Mute"}
                      className="flex size-7 items-center justify-center text-white/90 transition-colors hover:text-white"
                    >
                      {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={muted ? 0 : volume}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/25 accent-white [&::-webkit-slider-thumb]:size-2.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
                      aria-label="Volume"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Comment sidebar */}
          <aside className="flex w-[360px] shrink-0 flex-col rounded-2xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">Comments</h2>
              <span className="text-xs text-muted-foreground">{comments.length}</span>
            </div>

            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
              {commentError && <FormAlert variant="error">{commentError}</FormAlert>}
              {threads.length === 0 ? (
                <p className="mt-8 text-center text-sm text-muted-foreground">
                  No comments yet. Play the video and leave the first note.
                </p>
              ) : (
                threads.map(({ root, replies }) => {
                  const rootAuthor = authorInfo(root.authorId)
                  return (
                    <div key={root.id} className="flex flex-col gap-2">
                      <CommentBubble
                        comment={root}
                        authorName={rootAuthor.name}
                        authorAvatarUrl={rootAuthor.avatarUrl}
                        isOwn={root.authorId === currentUser?.id}
                        onSeek={(ms) => seekTo(ms / 1000)}
                        onReply={() => setReplyTo(root.id)}
                      />
                      {replies.length > 0 && (
                        <div className="ml-9 flex flex-col gap-2 border-l border-border pl-3">
                          {replies.map((reply) => {
                            const replyAuthor = authorInfo(reply.authorId)
                            return (
                              <CommentBubble
                                key={reply.id}
                                comment={reply}
                                authorName={replyAuthor.name}
                                authorAvatarUrl={replyAuthor.avatarUrl}
                                isOwn={reply.authorId === currentUser?.id}
                                onSeek={(ms) => seekTo(ms / 1000)}
                              />
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-border p-3">
              {replyTarget && (
                <div className="flex items-center justify-between rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
                  <span className="truncate">
                    Replying to{" "}
                    <span className="font-medium text-foreground">{authorInfo(replyTarget.authorId).name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="shrink-0 font-medium text-foreground hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <Avatar size="sm" className="mb-1">
                  <AvatarImage src={currentUser?.avatarUrl || undefined} alt={currentUser?.displayName || "You"} />
                  <AvatarFallback>{getInitials(currentUser?.displayName || currentUser?.username || "You")}</AvatarFallback>
                </Avatar>
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault()
                      submitComment()
                    }
                  }}
                  placeholder={replyTarget ? "Write a reply..." : "Leave a comment..."}
                  rows={2}
                  className="min-h-9 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <Button
                  size="icon-sm"
                  className="mb-1 shrink-0"
                  onClick={submitComment}
                  disabled={!draft.trim()}
                  aria-label="Send comment"
                >
                  <Send className="size-3.5" />
                </Button>
              </div>
              {!replyTarget && (
                <label className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground select-none">
                  <input
                    type="checkbox"
                    checked={attachTimestamp}
                    onChange={(e) => setAttachTimestamp(e.target.checked)}
                    className="size-3.5 accent-primary"
                  />
                  Pin to {formatTime(currentTime)}
                </label>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}

/* ─────────────────────────────────────────────
   Empty / processing / failed states
───────────────────────────────────────────── */

function EmptyState({
  canUpload,
  hasAssignee,
  assigneeName,
  onPick,
}: {
  canUpload: boolean
  hasAssignee: boolean
  assigneeName: string | null
  onPick: () => void
}) {
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-muted/20 text-center">
      <Upload className="size-8 text-muted-foreground" strokeWidth={1.5} />
      <div>
        <p className="text-sm font-medium text-foreground">No video submitted yet</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {canUpload
            ? "Upload a cut of this task's deliverable to start the review."
            : hasAssignee
              ? `Only ${assigneeName ?? "the assignee"} can submit a video for this task.`
              : "Assign this task to someone before a video can be submitted."}
        </p>
      </div>
      {canUpload && (
        <Button size="sm" className="gap-1.5" onClick={onPick}>
          <Upload className="size-3.5" />
          Upload video
        </Button>
      )}
    </div>
  )
}

function ProcessingState({
  fileName,
  label,
  progress,
  onCancel,
  cancelling,
}: {
  fileName: string
  label: string
  progress?: UploadProgress | null
  onCancel?: () => void
  cancelling?: boolean
}) {
  const pct = progress && progress.totalBytes > 0 ? Math.round((progress.loadedBytes / progress.totalBytes) * 100) : null
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-muted/20 text-center">
      <Loader2 className="size-8 animate-spin text-muted-foreground" strokeWidth={1.5} />
      <div>
        <p className="max-w-md truncate text-sm font-medium text-foreground">{fileName}</p>
        <p className="mt-1 text-xs text-muted-foreground">{label}</p>
      </div>
      {pct !== null && (
        <div className="w-64">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {formatBytes(progress!.loadedBytes)} / {formatBytes(progress!.totalBytes)} ({pct}%)
          </p>
        </div>
      )}
      {onCancel && (
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onCancel} disabled={cancelling}>
          <X className="size-3.5" />
          {cancelling ? "Cancelling…" : "Cancel upload"}
        </Button>
      )}
    </div>
  )
}

function FailedState({
  fileName,
  errorMessage,
  canUpload,
  onRetry,
}: {
  fileName: string
  errorMessage: string | null
  canUpload: boolean
  onRetry: () => void
}) {
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 text-center">
      <AlertTriangle className="size-8 text-destructive" strokeWidth={1.5} />
      <div>
        <p className="max-w-md truncate text-sm font-medium text-foreground">{fileName}</p>
        <p className="mt-1 text-xs text-destructive">{errorMessage ?? "This upload failed."}</p>
      </div>
      {canUpload && (
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onRetry}>
          <Upload className="size-3.5" />
          Upload again
        </Button>
      )}
    </div>
  )
}
