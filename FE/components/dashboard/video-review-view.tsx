"use client"

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  Check,
  Columns2,
  Link2,
  ImageIcon,
  ImagePlus,
  Loader2,
  MessageSquare,
  Pause,
  PenLine,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Scan,
  Send,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatClock } from "@/lib/format-timecode"
import { REVIEW_PIPELINE_STATUSES, TASK_STATUS_LABELS, TASK_STATUS_STYLES, TERMINAL_STATUSES, isKnownTaskStatus } from "@/lib/constants/task"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import ReviewHistory, { standingApprovalAt, useReviewHistory } from "@/components/dashboard/review/review-history"
import {
  COMMENT_BODY_MAX,
  CommentBubble,
  buildThreads,
  reviewCommentErrorMessage,
  type CommentActions,
} from "@/components/dashboard/review/review-comment-bubble"
import {
  ClientDownloadRow,
  ClientLinkDialog,
  ClientReviewBanner,
  EmptyState,
  FailedState,
  NextReviewPrompt,
  PendingReopenNotice,
  ProcessingPanel,
  ProcessingState,
  UploadReceipt,
} from "@/components/dashboard/review/video-review-panels"
import { uploadFileForTaskReview, UploadAbortedError, type UploadProgress } from "@/lib/review-upload"
import { useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useEntitlements } from "@/lib/hooks/use-entitlements"
import {
  DRAWING_COLORS,
  DRAWING_STROKE_WIDTH,
  drawingTooLarge,
  parseDrawing,
  toAnnotation,
  type DrawingStroke,
} from "@/lib/review-drawing"
import {
  COMMENT_ATTACHMENT_ACCEPT,
  COMMENT_ATTACHMENT_MAX_COUNT,
  commentAttachmentProblem,
  uploadCommentAttachment,
} from "@/lib/review-comment-attachments"
import {
  ApiError,
  abortReviewUpload,
  addReviewReaction,
  approveAndSendToClient,
  confirmReviewFixDone,
  confirmReviewTaskComplete,
  createReviewComment,
  deleteReviewComment,
  editReviewComment,
  getReviewAssetForTask,
  getReviewAssetVersions,
  getReviewClientComments,
  getReviewClientLink,
  setTaskClientDownload,
  getReviewComments,
  getReviewPlaybackTicket,
  getTask,
  getWorkspaceSettings,
  markReviewFeedbackDone,
  removeReviewReaction,
  reopenReviewComment,
  resolveReviewComment,
  updateTaskStatus,
} from "@/lib/api"
import type {
  ReviewAssetVersionItem,
  ReviewCommentResponse,
  TaskReviewAssetResponse,
  TaskResponse,
  WorkspaceSettingsResponse,
  ReviewShareLinkResponse,
} from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import ReviewAssetStatus from "@/components/dashboard/review-asset-status"
import DrawingOverlay from "@/components/dashboard/review/drawing-overlay"
import ToolButton from "@/components/dashboard/review/tool-button"
import ReviewInstructions from "@/components/dashboard/review/review-instructions"
import VersionSelect, { versionLabel } from "@/components/dashboard/review/version-select"
import PdfPageView from "@/components/dashboard/review/pdf-page-view"
import VersionCompare from "@/components/dashboard/review/version-compare"
import TaskViewHeader from "@/components/dashboard/task-view/task-view-header"

/* ─────────────────────────────────────────────
   Review-pipeline status constants
   (mirrors xyz.hustlytasker.task.util.TaskStatusCatalog)
───────────────────────────────────────────── */
const REVIEW_A2 = "Đã nộp video (nội bộ)" // submitted for internal review
const REVIEW_A3 = "Đang sửa feedback (nội bộ)" // internal reviewer requested changes
const REVIEW_A4 = "Đã sửa feedback (nội bộ)" // editor confirmed internal fix
const REVIEW_A5 = "Đã gửi video (khách)" // sent to the client
const REVIEW_A6 = "Đã nhận feedback (khách)" // client requested changes
const REVIEW_A7 = "Đã sửa feedback (khách)" // editor confirmed client fix
const TASK_COMPLETED = "Hoàn tất" // the task is done

const POLL_INTERVAL_MS = 4000
/** Re-reads of the task after a version turns READY, waiting for the backend's automatic move to A2. */
const TASK_SYNC_ATTEMPTS = 5
const TASK_SYNC_INTERVAL_MS = 2000

function isInFlight(status: TaskReviewAssetResponse["pipelineStatus"]): boolean {
  return status === "UPLOADING" || status === "UPLOADED" || status === "PROCESSING"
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

export default function VideoReviewView({
  taskId,
  assetId = null,
  variant = "page",
  onClose,
  onOpenDetails,
}: {
  taskId: string
  /** VX-OUTPUTS-001 — which of the task's outputs to review; null opens its most recent upload. */
  assetId?: string | null
  /** "overlay" is the full-screen task view opened from a list (`?task=`): its own top bar, the body fills the screen. */
  variant?: "page" | "overlay"
  onClose?: () => void
  onOpenDetails?: () => void
}) {
  const overlay = variant === "overlay"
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
  // Version compare is a plan feature (Agency and up).
  const { hasFeature } = useEntitlements(profile?.id ?? null)
  const canCompare = hasFeature("VERSION_COMPARE")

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

  // A version this page saw in flight — once it's READY, keep re-reading the task until the backend's A2 flip lands.
  const [syncVersionId, setSyncVersionId] = useState<string | null>(null)
  const [confirmUploadOpen, setConfirmUploadOpen] = useState(false)
  // VX-REVIEW-REVISION-001 / VX-REVIEW-APPROVE-001 — the two decisions that end an internal round, each asked once.
  const [confirmDecision, setConfirmDecision] = useState<"request-changes" | "approve-send" | null>(null)
  const [clientLink, setClientLink] = useState<{ share: ReviewShareLinkResponse; justSent: boolean } | null>(null)
  const [clientLinkLoading, setClientLinkLoading] = useState(false)

  const [comments, setComments] = useState<ReviewCommentResponse[]>([])
  const [commentError, setCommentError] = useState<string | null>(null)
  // The client's review-link comments are a separate list from the team thread (backend keeps the two apart).
  const [clientComments, setClientComments] = useState<ReviewCommentResponse[]>([])
  // VX-E06 — the workspace's review automations, so the page can say what is about to happen on its own.
  const [reviewRules, setReviewRules] = useState<WorkspaceSettingsResponse | null>(null)
  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getWorkspaceSettings(workspaceId)
      .then(({ data }) => {
        if (!cancelled) setReviewRules(data)
      })
      .catch(() => {
        // Without the rules the page just doesn't announce them; nothing else depends on this.
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])
  const [clientCommentsError, setClientCommentsError] = useState<string | null>(null)
  const [commentTab, setCommentTab] = useState<"team" | "client">("team")

  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null)
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null)
  // VX-E05: what this browser just delivered — kept after the upload so "sent", "processing" and "ready for review"
  // stay three separate, visible steps instead of one spinner.
  const [receipt, setReceipt] = useState<{ fileName: string; totalBytes: number } | null>(null)
  // VX-E08: "Ready for the next review?" — "Not now" hides it for this version only (remembered in this browser).
  const nextStepKey = `velox-next-review-dismissed:${taskId}`
  const [dismissedNextStep, setDismissedNextStep] = useState<string | null>(() => {
    try {
      return typeof window === "undefined" ? null : window.localStorage.getItem(nextStepKey)
    } catch {
      return null
    }
  })
  function dismissNextStep(versionId: string) {
    setDismissedNextStep(versionId)
    try {
      window.localStorage.setItem(nextStepKey, versionId)
    } catch {
      // Private mode or blocked storage: it just comes back on the next visit.
    }
  }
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
  const [posting, setPosting] = useState(false)
  const [composerError, setComposerError] = useState<string | null>(null)
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const attachmentInputRef = useRef<HTMLInputElement>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [commentBusyId, setCommentBusyId] = useState<string | null>(null)

  // Versions: every cut of this output. `viewVersionId` null = the latest; an older cut keeps its own feedback.
  const [versions, setVersions] = useState<ReviewAssetVersionItem[]>([])
  const [viewVersionId, setViewVersionId] = useState<string | null>(null)
  // VX-E09: Compare opens VersionCompare (its own two players and transport) in place of the review player.
  const [compareOn, setCompareOn] = useState(false)

  const [sidebarTab, setSidebarTab] = useState<"comments" | "instructions" | "history">("comments")
  const [commentFilter, setCommentFilter] = useState<"all" | "open" | "resolved">("all")
  // Section: a time range for the next comment — in-point first, then out-point.
  const [section, setSection] = useState<{ startMs: number; endMs: number | null } | null>(null)
  // Draw: the next comment's drawing — pinned to the frame it was drawn on (`atMs`), editable while `editing`.
  // `shownDrawing` is a posted comment's drawing being looked at.
  // VX-E07: on a PDF the drawing belongs to a page instead of a frame (`page`; `atMs` unused).
  const [drawing, setDrawing] = useState<{ atMs: number; page?: number; strokes: DrawingStroke[]; editing: boolean } | null>(null)
  // VX-E07 — the PDF page on screen, and the canvas the drawing layer sits on.
  const [pdfPage, setPdfPage] = useState(1)
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null)
  const [drawColor, setDrawColor] = useState<string>(DRAWING_COLORS[0])
  const [shownDrawing, setShownDrawing] = useState<{ commentId: string; strokes: DrawingStroke[] } | null>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)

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
      const res = await getReviewAssetForTask(taskId, assetId)
      // A task with nothing uploaded answers without `data` at all — that's "no video", not "still loading".
      setReviewAsset(res.data ?? null)
      setAssetError(null)
      if (res.data && isInFlight(res.data.pipelineStatus)) setSyncVersionId(res.data.versionId)
    } catch (err) {
      setAssetError(err instanceof ApiError ? err.message : "Failed to load the review video.")
    }
  }, [taskId, assetId])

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
    getReviewAssetForTask(taskId, assetId)
      .then((res) => {
        if (cancelled) return
        setReviewAsset(res.data ?? null)
        setAssetError(null)
        if (res.data && isInFlight(res.data.pipelineStatus)) setSyncVersionId(res.data.versionId)
      })
      .catch((err) => {
        if (cancelled) return
        setAssetError(err instanceof ApiError ? err.message : "Failed to load the review video.")
      })
    return () => {
      cancelled = true
    }
  }, [taskId, assetId])

  /* ---- poll while the video is still uploading/encoding ---- */

  useEffect(() => {
    if (!reviewAsset) return
    if (reviewAsset.pipelineStatus === "READY" || reviewAsset.pipelineStatus === "FAILED") return
    const timer = setInterval(loadReviewAsset, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [reviewAsset, loadReviewAsset])

  /* ---- after processing finishes, pick up the task status the backend changes on its own ----
   * A READY version moves the task to A2 (and revokes a live client link) in a listener that commits a moment
   * after the version does — re-read the task a few times rather than leave stale status and buttons up. */

  const syncTarget =
    syncVersionId !== null && reviewAsset?.pipelineStatus === "READY" && reviewAsset.versionId === syncVersionId
      ? syncVersionId
      : null

  useEffect(() => {
    if (!syncTarget) return
    let cancelled = false
    let attempts = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      attempts++
      try {
        const res = await getTask(taskId)
        if (cancelled) return
        setTask(res.data)
        if (res.data.status === REVIEW_A2) {
          setSyncVersionId(null)
          return
        }
      } catch {
        if (cancelled) return
      }
      if (attempts >= TASK_SYNC_ATTEMPTS) setSyncVersionId(null)
      else timer = setTimeout(tick, TASK_SYNC_INTERVAL_MS)
    }
    timer = setTimeout(tick, 500)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [syncTarget, taskId])

  /* ---- once ready, fetch the team thread ----
   * Keyed by version id, not the polled asset object, so an identical re-poll doesn't refetch. */

  const readyVersionId = reviewAsset?.pipelineStatus === "READY" ? reviewAsset.versionId : null
  // The cut on screen: a picked older version, else the latest ready one. Comments, playback and new notes follow it.
  const activeVersionId = viewVersionId ?? readyVersionId
  const activeVersion = versions.find((v) => v.id === activeVersionId)
  const viewingOlder = viewVersionId !== null && viewVersionId !== readyVersionId

  // Switching cut: drop the previous cut's threads and any half-made section/drawing at once (adjusted during render).
  const [shownVersionId, setShownVersionId] = useState(activeVersionId)
  if (activeVersionId !== shownVersionId) {
    setShownVersionId(activeVersionId)
    setComments([])
    setClientComments([])
    setSection(null)
    setDrawing(null)
    setShownDrawing(null)
    setReplyTo(null)
  }

  // The version list, refetched when a new cut lands or finishes encoding.
  const versionsKey = reviewAsset ? `${reviewAsset.assetId}:${reviewAsset.versionId}:${reviewAsset.pipelineStatus}` : null
  useEffect(() => {
    if (!versionsKey || !reviewAsset) return
    let cancelled = false
    getReviewAssetVersions(reviewAsset.assetId)
      .then((res) => {
        if (!cancelled) setVersions(res.data.versions)
      })
      .catch(() => {
        // The selector just offers the latest cut; review itself still works.
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the id/status string, not the polled object
  }, [versionsKey])

  useEffect(() => {
    if (!activeVersionId) return
    let cancelled = false
    getReviewComments(activeVersionId)
      .then((res) => {
        if (cancelled) return
        setComments(res.data)
        setCommentError(null)
      })
      .catch((err) => {
        if (cancelled) return
        // Never leave the previous version's thread on screen under a new cut.
        setComments([])
        setCommentError(err instanceof ApiError ? err.message : "Failed to load comments.")
      })
    return () => {
      cancelled = true
    }
  }, [activeVersionId])

  /* ---- client comments: fetched on their own so a failure can't take the player down ---- */

  useEffect(() => {
    if (!activeVersionId) return
    let cancelled = false
    getReviewClientComments(activeVersionId)
      .then((res) => {
        if (cancelled) return
        setClientComments(res.data)
        setClientCommentsError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setClientComments([])
        setClientCommentsError(err instanceof ApiError ? err.message : "Failed to load client comments.")
      })
    return () => {
      cancelled = true
    }
  }, [activeVersionId])

  /* ---- attach the Mux HLS stream once we have a ticket ---- */

  const loadPlaybackTicket = useCallback(async () => {
    if (!activeVersionId) throw new Error("This video isn't ready yet.")
    try {
      return (await getReviewPlaybackTicket(activeVersionId)).data
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : "Failed to load the video.")
    }
  }, [activeVersionId])
  // The <video> unmounts while a new file uploads; detach then, and re-attach to the fresh element afterwards.
  // A PDF (VX-E07) has no stream to play — its pages are drawn by PdfPageView.
  const isPdf = reviewAsset?.mediaKind === "PDF"
  // Only while the <video> is actually on screen: the hook attaches to the element it finds when the key changes, so a
  // key set while the task was still loading (or Compare was open) found no element and never attached — a black
  // player with no stream request at all.
  // (The workspace gate below returns early too — on a fresh load the workspace is often the last thing to arrive.)
  const playerMounted =
    !workspaceLoading && !!profile && !!workspaceId && task !== null && reviewAsset !== undefined && !compareOn
  const playerKey = activeVersionId && !uploadingFileName && !isPdf && playerMounted ? activeVersionId : null
  // Re-mints the signed ticket if it expires mid-session (they last ~2h) and resumes where playback was.
  const playbackError = useSignedHlsPlayback(videoRef, playerKey, loadPlaybackTicket)

  // Compare: the cut on screen against the one before it (or any other ready cut).
  const readyVersions = versions.filter((v) => v.pipelineStatus === "READY")
  // VX-E13: a version still uploading/processing can be compared too — as a placeholder until it's ready. Right = the
  // newest file; left = the cut being watched when that's another one, else the newest ready one before it.
  const compareVersions = versions.filter((v) => v.pipelineStatus !== "FAILED")
  const compareRightId = [...compareVersions].sort((a, b) => b.versionNumber - a.versionNumber)[0]?.id ?? null
  const compareLeftId =
    activeVersionId && activeVersionId !== compareRightId
      ? activeVersionId
      : ([...readyVersions]
          .filter((v) => v.id !== compareRightId)
          .sort((a, b) => b.versionNumber - a.versionNumber)[0]?.id ?? null)
  const compareAvailable = canCompare && compareVersions.length >= 2 && readyVersions.length >= 1 && !!compareLeftId

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTimeUpdate = () => setCurrentTime(video.currentTime)
    const onLoadedMetadata = () => setDuration(video.duration || 0)
    const onPlay = () => {
      setPlaying(true)
      setShownDrawing(null)
    }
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
  }, [playerKey])

  /* ---- upload ---- */

  const isAssignee = !!currentUser && !!task && task.assigneeId === currentUser.id
  const canManage = isWorkspaceAdmin || isAssignee
  // Backend `requireTaskHandoffAllowed`: only the task's current assignee may submit a video.
  const canUpload = isAssignee && !uploadProgress

  async function handleFileSelected(file: File | null) {
    if (!file || !workspaceId) return
    setUploadError(null)
    setReceipt(null)
    setUploadingFileName(file.name)
    setUploadProgress({ loadedBytes: 0, totalBytes: file.size })
    const controller = new AbortController()
    uploadAbortRef.current = controller
    try {
      await uploadFileForTaskReview(file, { workspaceId, taskId }, setUploadProgress, {
        signal: controller.signal,
        onSessionReady: setUploadSessionId,
      })
      setReceipt({ fileName: file.name, totalBytes: file.size })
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

  const clientWantsChanges = task?.clientReview === "CHANGES"
  const canSubmitForReview =
    isReady &&
    canManage &&
    status !== null &&
    !isReviewPipelineStatus &&
    !(TERMINAL_STATUSES as string[]).includes(status) &&
    // Client asked for changes (portal → Revision): the fix is a new upload first — its arrival clears the request, and
    // then (VX-E08) the editor submits it like any other version.
    !clientWantsChanges
  // feedback-done: A2 → A3, or A4 → A3 to open another internal round.
  const canRequestChanges = isWorkspaceAdmin && (status === REVIEW_A2 || status === REVIEW_A4)
  // Admins, or the assignee when the workspace allows it — the backend's own answer (ReviewSendPolicy), not a guess.
  const canApproveAndSend =
    !!reviewAsset?.callerCanSendToClient && (status === REVIEW_A2 || status === REVIEW_A4 || status === REVIEW_A7)
  const canConfirmFix = canManage && (status === REVIEW_A3 || status === REVIEW_A6)
  // VX-E14: the newest cut has no notes on it yet — it's the revision, not the version the changes were asked on.
  const latestVersionIsFresh =
    !!reviewAsset && (versions.find((v) => v.id === reviewAsset.versionId)?.commentCount ?? 0) === 0
  // Backend confirm-complete: the task is at A2 or A5 and this cut's status is Completed. A client approval on the
  // review link sets that status itself (task waits at A5); otherwise someone sets it from the cut status menu.
  const canConfirmComplete =
    isWorkspaceAdmin &&
    (status === REVIEW_A2 || status === REVIEW_A5) &&
    (reviewAsset?.statusId === "Hoàn tất" || (status === REVIEW_A5 && task?.clientReview === "APPROVED"))
  // While the client holds a live link, a new upload revokes it and pulls the task back to internal review.
  const clientLinkLive = task?.clientReview === "AWAITING" || clientWantsChanges
  const canShowClientLink =
    !!reviewAsset && (status === REVIEW_A5 || status === REVIEW_A6 || status === REVIEW_A7 || clientLinkLive)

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
    if (!reviewAsset) return
    runAction(
      "request-changes",
      () => markReviewFeedbackDone(reviewAsset.assetId),
      "Failed to request changes."
    )
  }

  function approveAndSend() {
    if (!reviewAsset) return
    const assetId = reviewAsset.assetId
    runAction(
      "approve-send",
      async () => {
        await approveAndSendToClient(assetId)
        // Nobody is emailed on a first send, so hand the sender the link. The task's productLink is written by an
        // after-commit step and may not be there yet — ask for the same client link directly instead.
        try {
          const { data } = await getReviewClientLink(assetId)
          setClientLink({ share: data, justSent: true })
        } catch {
          // The send itself succeeded; the link stays one click away behind "Client link".
        }
      },
      "Failed to send this video to the client."
    )
  }

  function confirmComplete() {
    runAction("confirm-complete", () => confirmReviewTaskComplete(taskId), "Failed to mark the task complete.")
  }

  async function showClientLink() {
    if (!reviewAsset) return
    setClientLinkLoading(true)
    try {
      const { data } = await getReviewClientLink(reviewAsset.assetId)
      setClientLink({ share: data, justSent: false })
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to get the client link.")
    } finally {
      setClientLinkLoading(false)
    }
  }

  function pickUploadFile() {
    if (clientLinkLive) setConfirmUploadOpen(true)
    else fileInputRef.current?.click()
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
    if (video.paused) {
      // Playing puts the pen down — the strokes stay with their frame and still go out with the next comment.
      if (drawing?.editing) setDrawing(drawing.strokes.length > 0 ? { ...drawing, editing: false } : null)
      void video.play()
    } else {
      video.pause()
    }
  }

  function skip(deltaSeconds: number) {
    const video = videoRef.current
    if (!video) return
    seekTo(Math.min(Math.max(video.currentTime + deltaSeconds, 0), duration || video.currentTime))
  }

  function seekTo(seconds: number) {
    const video = videoRef.current
    if (!video) return
    video.currentTime = seconds
    setCurrentTime(seconds)
  }

  function pause() {
    videoRef.current?.pause()
  }

  /* ---- review tools ---- */

  function startComment() {
    setSidebarTab("comments")
    setCommentFilter((f) => (f === "resolved" ? "all" : f))
    setReplyTo(null)
    setAttachTimestamp(true)
    composerRef.current?.focus()
  }

  // First press marks one end of a range at the playhead, the second the other end (either order); a third clears it.
  function toggleSection() {
    const nowMs = Math.round(currentTime * 1000)
    if (!section) {
      setSection({ startMs: nowMs, endMs: null })
      return
    }
    if (section.endMs === null) {
      if (nowMs === section.startMs) return
      pause()
      setSection({ startMs: Math.min(nowMs, section.startMs), endMs: Math.max(nowMs, section.startMs) })
      startComment()
      return
    }
    setSection(null)
  }

  // Draw → pen down on the paused frame; press again when done. A kept drawing reopens on its own frame.
  function toggleDraw() {
    if (drawing?.editing) {
      setDrawing(drawing.strokes.length > 0 ? { ...drawing, editing: false } : null)
      return
    }
    pause()
    setShownDrawing(null)
    if (isPdf) {
      // VX-E07: the drawing is pinned to the page it was started on.
      if (drawing?.page) setPdfPage(drawing.page)
      setDrawing(drawing ? { ...drawing, editing: true } : { atMs: 0, page: pdfPage, strokes: [], editing: true })
      startComment()
      return
    }
    if (drawing) {
      seekTo(drawing.atMs / 1000)
      setDrawing({ ...drawing, editing: true })
    } else {
      setDrawing({ atMs: Math.round(currentTime * 1000), strokes: [], editing: true })
    }
    startComment()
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
  const clientThreads = useMemo(() => buildThreads(clientComments), [clientComments])
  /** Guests have no member row — they're identified by the name they gave on the review link. */
  const commentAuthor = useCallback(
    (comment: ReviewCommentResponse) =>
      comment.guestName
        ? { name: comment.guestName, avatarUrl: null, isClient: true }
        : { ...authorInfo(comment.authorId), isClient: false },
    [authorInfo]
  )

  // VX-R12: the cut's workflow — uploads, the send, the client's decisions, status changes. Kept out of the comment
  // list on purpose: a saved comment is not a workflow event, and the page should never let the two read alike.
  const history = useReviewHistory(reviewAsset?.assetId ?? null)
  const historyNameOf = useCallback(
    (userId: string | null) => {
      if (!userId) return null
      const member = members.find((m) => m.userId === userId)
      return member ? memberDisplayName(member) : null
    },
    [members]
  )
  const standingApproval = standingApprovalAt(history.entries)

  const hasDrawing = !!drawing && drawing.strokes.length > 0
  // VX-E14: the nearest earlier version that has feedback, for a new version that starts without any.
  const previousWithNotes = activeVersion
    ? ([...versions]
        .filter((v) => v.versionNumber < activeVersion.versionNumber && v.pipelineStatus === "READY" && (v.commentCount ?? 0) > 0)
        .sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null)
    : null
  // VX-E07: open notes pinned to the PDF page on screen, and their drawings — shown on the page, where they were made.
  const pdfPageRoots = isPdf ? threads.map(({ root }) => root).filter((r) => r.pageNumber === pdfPage && !r.resolvedAt) : []
  const pdfPageNoteCount = pdfPageRoots.length
  const pdfPageStrokes = pdfPageRoots.flatMap((r) => parseDrawing(r.annotation)?.strokes ?? [])

  async function submitComment() {
    const body = draft.trim()
    if ((!body && pendingFiles.length === 0 && !hasDrawing) || !activeVersionId || !workspaceId || posting) return
    if (drawing && drawingTooLarge(drawing.strokes)) {
      setComposerError("That drawing is too detailed to save — undo a few strokes.")
      return
    }
    setComposerError(null)
    setPosting(true)
    try {
      // Images go straight to storage first; the comment then claims them.
      const attachments = []
      for (const file of pendingFiles) attachments.push(await uploadCommentAttachment(workspaceId, file))
      // Root comments carry where they point: a section's range, else the drawing's frame, else the pinned playhead.
      const isRoot = replyTo === null
      const ranged = isRoot && section?.endMs != null ? section : null
      // VX-E07: a PDF comment points at a page (the drawing's, else the one on screen when pinned), never a timecode.
      const pageNumber = !isRoot || !isPdf ? undefined : hasDrawing ? drawing!.page : attachTimestamp ? pdfPage : undefined
      const timecodeMs = !isRoot || isPdf
        ? undefined
        : ranged
          ? ranged.startMs
          : hasDrawing
            ? drawing!.atMs
            : attachTimestamp
              ? Math.round(currentTime * 1000)
              : undefined
      const res = await createReviewComment(activeVersionId, {
        body: body || undefined,
        parentId: replyTo ?? undefined,
        timecodeMs,
        durationMs: ranged && !isPdf ? ranged.endMs! - ranged.startMs : undefined,
        pageNumber,
        annotation: isRoot && hasDrawing ? toAnnotation(drawing!.strokes) : undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
      })
      // A reply inherits its parent's visibility, so answering a client comment lands in the client list.
      if (res.data.internal) setComments((prev) => [...prev, res.data])
      else setClientComments((prev) => [...prev, res.data])
      setDraft("")
      setReplyTo(null)
      setPendingFiles([])
      setSection(null)
      setDrawing(null)
    } catch (err) {
      setComposerError(reviewCommentErrorMessage(err, "Failed to post comment."))
    } finally {
      setPosting(false)
    }
  }

  function addPendingFiles(files: FileList | null) {
    if (!files) return
    const next = [...pendingFiles]
    let problem: string | null = null
    for (const file of Array.from(files)) {
      const reason = commentAttachmentProblem(file)
      if (reason) {
        problem = reason
        continue
      }
      if (next.length >= COMMENT_ATTACHMENT_MAX_COUNT) {
        problem = `You can attach up to ${COMMENT_ATTACHMENT_MAX_COUNT} images to one comment.`
        break
      }
      next.push(file)
    }
    setPendingFiles(next)
    setComposerError(problem)
    if (attachmentInputRef.current) attachmentInputRef.current.value = ""
  }

  /** Applies a change to a comment wherever it lives — the team list or the client list. */
  function updateComment(commentId: string, change: (comment: ReviewCommentResponse) => ReviewCommentResponse) {
    const apply = (list: ReviewCommentResponse[]) => list.map((c) => (c.id === commentId ? change(c) : c))
    setComments(apply)
    setClientComments(apply)
  }

  async function runCommentAction(commentId: string, run: () => Promise<void>, failureTitle: string) {
    setCommentBusyId(commentId)
    try {
      await run()
    } catch (err) {
      toast.add({ type: "error", title: failureTitle, description: reviewCommentErrorMessage(err, "Please try again.") })
    } finally {
      setCommentBusyId(null)
    }
  }

  function commentActions(comment: ReviewCommentResponse, hasReplies: boolean): CommentActions {
    // Client comments have no author id, so only a workspace admin can delete them and nobody can edit them.
    const mine = !!currentUser && comment.authorId === currentUser.id
    return {
      busy: commentBusyId === comment.id,
      canEdit: mine,
      canDelete: mine || isWorkspaceAdmin,
      canResolve: comment.parentId === null,
      hasReplies,
      editing: editingId === comment.id,
      editDraft,
      confirmingDelete: confirmDeleteId === comment.id,
      onEditDraftChange: setEditDraft,
      onStartEdit: () => {
        setEditingId(comment.id)
        setEditDraft(comment.body ?? "")
        setConfirmDeleteId(null)
      },
      onCancelEdit: () => setEditingId(null),
      onSubmitEdit: () => {
        const body = editDraft.trim()
        if (!body) return
        void runCommentAction(
          comment.id,
          async () => {
            const { data } = await editReviewComment(comment.id, body)
            updateComment(comment.id, () => data)
            setEditingId(null)
          },
          "Couldn't save your edit"
        )
      },
      onAskDelete: () => {
        setConfirmDeleteId(comment.id)
        setEditingId(null)
      },
      onCancelDelete: () => setConfirmDeleteId(null),
      onDelete: () =>
        void runCommentAction(
          comment.id,
          async () => {
            await deleteReviewComment(comment.id)
            // Deleting a top-level comment takes its replies with it.
            const drop = (list: ReviewCommentResponse[]) =>
              list.filter((c) => c.id !== comment.id && c.parentId !== comment.id)
            setComments(drop)
            setClientComments(drop)
            setConfirmDeleteId(null)
            if (replyTo === comment.id) setReplyTo(null)
          },
          "Couldn't delete the comment"
        ),
      onToggleResolved: () =>
        void runCommentAction(
          comment.id,
          async () => {
            const { data } = comment.resolvedAt
              ? await reopenReviewComment(comment.id)
              : await resolveReviewComment(comment.id)
            updateComment(comment.id, () => data)
          },
          comment.resolvedAt ? "Couldn't reopen the comment" : "Couldn't resolve the comment"
        ),
      onReact: (emoji, reactedByMe) =>
        void runCommentAction(
          comment.id,
          async () => {
            const { data } = reactedByMe
              ? await removeReviewReaction(comment.id, emoji)
              : await addReviewReaction(comment.id, emoji)
            updateComment(comment.id, (c) => ({ ...c, reactions: data }))
          },
          "Couldn't update your reaction"
        ),
    }
  }

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0
  const replyTarget = replyTo ? [...comments, ...clientComments].find((c) => c.id === replyTo) : null
  const tabThreads = commentTab === "team" ? threads : clientThreads
  const openCount = tabThreads.filter((t) => t.root.resolvedAt === null).length
  const resolvedCount = tabThreads.length - openCount
  const visibleThreads = tabThreads.filter((t) =>
    commentFilter === "all" ? true : commentFilter === "open" ? t.root.resolvedAt === null : t.root.resolvedAt !== null
  )
  const { byId: clientsById } = useClientTree()
  const clientName = task?.clientId != null ? clientsById.get(task.clientId)?.name ?? null : null
  const assigneeMember = task?.assigneeId ? members.find((m) => m.userId === task.assigneeId) : undefined
  // VX-R12: the first note written after the cut was approved. Saving a comment doesn't reopen anything, and the
  // thread is the one place that could suggest otherwise — so it says which side of the decision each note is on.
  const firstThreadAfterApproval = standingApproval
    ? (visibleThreads.find((t) => Date.parse(t.root.createdAt) > Date.parse(standingApproval))?.root.id ?? null)
    : null

  const hasDecision = canSubmitForReview || canRequestChanges || canConfirmFix || canApproveAndSend || canConfirmComplete
  // VX-R12: what you may do here is role AND status together, never one admin flag. When that combination leaves
  // nothing to press, say which half of it is the reason instead of showing an empty space.
  const decisionNote: string | null = hasDecision
    ? null
    : !reviewAsset
      ? "Upload a version — there's nothing to decide on yet."
      : !isReady
        ? "This version is still processing. The decision opens once it's ready to watch."
        : !canManage
          ? "Decisions on this cut belong to the task's editor and the workspace's admins."
          : status === REVIEW_A5
            ? "It's with the client now. It comes back when they approve or ask for changes — or when a new version is uploaded."
            : status === TASK_COMPLETED
              ? "This task is complete. Comments don't reopen it — upload a new version to start another round."
              : `Nothing to decide while the task is "${status ?? "unknown"}".`
  // The assignee sees the round's own buttons but not the send, because the workspace keeps that with an admin.
  const sendIsWithAnAdmin =
    !canApproveAndSend &&
    reviewAsset?.callerCanSendToClient === false &&
    (status === REVIEW_A2 || status === REVIEW_A4 || status === REVIEW_A7)
  const composerPlaceholder = replyTarget
    ? "Write a reply..."
    : section?.endMs != null
      ? `Add a comment on ${formatClock(section.startMs / 1000)} – ${formatClock(section.endMs / 1000)}...`
      : isPdf
        ? `Add a comment on page ${pdfPage}...`
        : `Add a comment at ${formatClock(currentTime)}...`

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  const versionControl =
    versions.length > 1 ? (
      <VersionSelect
        versions={versions}
        value={activeVersionId}
        onChange={(id) => setViewVersionId(id === readyVersionId ? null : id)}
        className={overlay ? "h-7 w-32 text-xs" : "h-8 w-40 text-sm"}
      />
    ) : reviewAsset ? (
      overlay ? (
        <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold text-foreground">
          V{reviewAsset.versionNumber}
        </span>
      ) : (
        <span className="rounded-lg border border-border px-2.5 py-1 text-sm">Version {reviewAsset.versionNumber}</span>
      )
    ) : null
  const statusPill = status ? (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
        isKnownTaskStatus(status) ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
      )}
    >
      {isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : status}
    </span>
  ) : null
  const assetStatusControl =
    reviewAsset && isReady ? (
      <ReviewAssetStatus
        assetId={reviewAsset.assetId}
        statusId={reviewAsset.statusId}
        rowVersion={reviewAsset.rowVersion}
        members={members}
        onSaved={(next) => setReviewAsset((prev) => (prev ? { ...prev, ...next } : prev))}
        onConflict={() => void loadReviewAsset()}
        onParentAdvanced={() => void loadTask()}
      />
    ) : null
  const clientLinkButton = canShowClientLink ? (
    <Button variant="outline" size="sm" className="gap-1.5" disabled={clientLinkLoading} onClick={() => void showClientLink()}>
      {clientLinkLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Link2 className="size-3.5" />}
      Client link
    </Button>
  ) : null
  const uploadButton = canUpload ? (
    // The backend decides whether a new cut is allowed now (assignee only, review state) — this only offers it.
    <Button size="sm" variant={overlay ? "outline" : "default"} className="gap-1.5" onClick={pickUploadFile}>
      {overlay ? <Plus className="size-3.5" /> : <Upload className="size-3.5" />}
      {reviewAsset ? "New version" : "Upload file"}
    </Button>
  ) : null

  return (
    <div className={cn("flex flex-col", overlay ? "h-full min-h-0" : "gap-3")}>
      {overlay && (
        <TaskViewHeader
          task={task}
          projectName={clientName}
          canRename={isWorkspaceAdmin}
          onClose={() => onClose?.()}
          onRenamed={(next) => setTask(next)}
          onOpenDetails={onOpenDetails}
          version={versionControl}
          leftActions={reviewAsset ? uploadButton : null}
          status={
            <>
              {assetStatusControl}
              {statusPill}
            </>
          }
          rightActions={clientLinkButton}
        />
      )}
      <div className={cn("flex flex-col gap-3", overlay && "min-h-0 flex-1 overflow-y-auto p-4")}>
      {/* Header: where this is, what it is, which cut */}
      {!overlay && (
      <div className="flex flex-col gap-2">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <Link href="/dashboard/tasks" className="hover:text-foreground">
            Task Board
          </Link>
          {task?.clientId != null && clientName && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={`/dashboard/projects/${task.clientId}`} className="truncate hover:text-foreground">
                {clientName}
              </Link>
            </>
          )}
          <span aria-hidden="true">/</span>
          <span className="text-foreground">Review</span>
        </nav>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate font-heading text-2xl font-semibold text-foreground">
              {taskLoading ? "Loading…" : task?.title ?? "Task not found"}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {status && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium",
                    isKnownTaskStatus(status) ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
                  )}
                >
                  {isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : status}
                </span>
              )}
              <span>
                {[clientName, assigneeMember ? `Assigned to ${memberDisplayName(assigneeMember)}` : task && !task.assigneeId ? "Unassigned" : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {versionControl}
            {assetStatusControl}
            {clientLinkButton}
            {uploadButton}
          </div>
        </div>
      </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        // VX-E07: the first file may be a video or a PDF; a new version must be the same kind (the server says 1328).
        accept={isPdf ? "application/pdf" : reviewAsset ? "video/*" : "video/*,application/pdf"}
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
      />

      {taskError && <FormAlert variant="error">{taskError}</FormAlert>}
      {assetError && <FormAlert variant="error">{assetError}</FormAlert>}
      {uploadError && <FormAlert variant="error">{uploadError}</FormAlert>}
      {actionError && <FormAlert variant="error">{actionError}</FormAlert>}
      {task && <ClientReviewBanner task={task} canUpload={isAssignee} />}
      {/* VX-R02 — what the client may take home, and the per-task switch the Manual policy needs. */}
      {task && reviewRules && (
        <ClientDownloadRow
          policy={reviewRules.clientDownloadPolicy}
          granted={task.clientDownloadGranted}
          canChange={!!reviewAsset?.callerCanSendToClient}
          onChange={async (next) => {
            try {
              const { data } = await setTaskClientDownload(task.id, next)
              setTask((prev) => (prev ? { ...prev, clientDownloadGranted: data.granted } : prev))
            } catch (err) {
              toast.add({
                type: "error",
                title: "Couldn't change client downloads",
                description: err instanceof ApiError ? err.message : undefined,
              })
            }
          }}
        />
      )}
      {task &&
        reviewRules?.reopenAfterClientFeedback &&
        task.status === REVIEW_A5 &&
        task.clientReview === "AWAITING" &&
        clientComments.length > 0 && <PendingReopenNotice comments={clientComments} />}
      {task && reviewAsset && isReady && canSubmitForReview && !viewingOlder && dismissedNextStep !== reviewAsset.versionId && (
        <NextReviewPrompt
          versionNumber={reviewAsset.versionNumber}
          revision={status === "Revision"}
          busy={actionLoading === "submit"}
          onSubmit={submitForReview}
          onNotNow={() => dismissNextStep(reviewAsset.versionId)}
        />
      )}
      {/* VX-E14: changes were requested and a fresh version (no notes on it yet) is ready — the manual send-back. */}
      {task &&
        reviewAsset &&
        isReady &&
        canConfirmFix &&
        !viewingOlder &&
        reviewAsset.versionNumber > 1 &&
        latestVersionIsFresh &&
        dismissedNextStep !== reviewAsset.versionId && (
          <NextReviewPrompt
            versionNumber={reviewAsset.versionNumber}
            revision
            busy={actionLoading === "confirm-fix"}
            onSubmit={confirmFix}
            onNotNow={() => dismissNextStep(reviewAsset.versionId)}
          />
        )}
      {receipt && !uploadingFileName && (
        <UploadReceipt
          fileName={receipt.fileName}
          totalBytes={receipt.totalBytes}
          pipelineStatus={reviewAsset?.pipelineStatus ?? null}
          versionNumber={reviewAsset?.versionNumber ?? null}
          onDismiss={() => setReceipt(null)}
        />
      )}

      {/* Body */}
      {taskLoading || assetLoading ? (
        <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Loading…
        </div>
      ) : !reviewAsset && !uploadingFileName ? (
        overlay ? (
          // Nothing uploaded yet: the drop zone where the player will be, and the brief beside it — the editor reads
          // what's wanted before there's anything to review.
          <div className="flex min-h-0 flex-1 flex-col gap-5 lg:h-[calc(100dvh-7rem)] lg:flex-row">
            <EmptyState
              fill
              canUpload={isAssignee}
              hasAssignee={task?.assigneeId != null}
              assigneeName={
                task?.assigneeId ? memberDisplayName(members.find((m) => m.userId === task.assigneeId) ?? { userId: task.assigneeId, role: "MEMBER", username: null, displayName: null, avatarUrl: null }) : null
              }
              onPick={() => fileInputRef.current?.click()}
              onDropFile={(file) => void handleFileSelected(file)}
            />
            <aside className="flex w-full shrink-0 flex-col rounded-2xl border border-border bg-card max-lg:min-h-[420px] lg:w-[380px]">
              <div className="flex items-center gap-1 border-b border-border px-2 pt-2" role="tablist" aria-label="Task panel">
                <span role="tab" aria-selected className="-mb-px border-b-2 border-foreground px-2.5 pb-2 text-sm font-medium">
                  Brief
                </span>
              </div>
              <div className="flex-1 overflow-y-auto">
                <ReviewInstructions task={task} canEdit={isWorkspaceAdmin} onTaskSaved={setTask} />
              </div>
            </aside>
          </div>
        ) : (
        <EmptyState
          canUpload={isAssignee}
          hasAssignee={task?.assigneeId != null}
          assigneeName={
            task?.assigneeId ? memberDisplayName(members.find((m) => m.userId === task.assigneeId) ?? { userId: task.assigneeId, role: "MEMBER", username: null, displayName: null, avatarUrl: null }) : null
          }
          onPick={() => fileInputRef.current?.click()}
          onDropFile={(file) => void handleFileSelected(file)}
        />
        )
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
      ) : compareOn && compareLeftId && compareRightId ? (
        <VersionCompare
          versions={compareVersions}
          initialLeftId={compareLeftId}
          initialRightId={compareRightId}
          authorName={(c) => commentAuthor(c).name}
          onClose={() => setCompareOn(false)}
        />
      ) : reviewAsset?.pipelineStatus === "PROCESSING" && !viewVersionId ? (
        <ProcessingPanel
          fileName={reviewAsset.fileName}
          versionNumber={reviewAsset.versionNumber}
          previous={versions
            .filter((v) => v.pipelineStatus === "READY" && v.id !== reviewAsset.versionId)
            .sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null}
          onWatchPrevious={(id) => setViewVersionId(id)}
          onCompare={compareAvailable ? () => setCompareOn(true) : undefined}
        />
      ) : reviewAsset?.pipelineStatus === "FAILED" ? (
        <FailedState
          fileName={reviewAsset.fileName}
          errorMessage={reviewAsset.errorMessage}
          canUpload={isAssignee}
          onRetry={() => fileInputRef.current?.click()}
        />
      ) : (
        // Side by side from lg; below it the panel stacks under the player — a fixed 360px panel beside the player
        // squeezed the video column to 0px on a phone.
        <div
          className={cn(
            "flex flex-col gap-5 lg:min-h-[520px] lg:flex-row",
            overlay ? "lg:h-[calc(100dvh-7rem)]" : "lg:h-[calc(100dvh-16rem)]"
          )}
        >
          {/* Video column */}
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {viewingOlder && activeVersion && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-xs text-muted-foreground">
                <span>
                  Viewing {versionLabel(activeVersion)} and its feedback. New comments go on this version.
                </span>
                <button type="button" onClick={() => setViewVersionId(null)} className="font-medium text-foreground hover:underline">
                  Back to latest
                </button>
              </div>
            )}
            <div className="flex min-h-0 flex-1">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5">
            {isPdf && activeVersionId ? (
              <PdfPageView
                versionId={activeVersionId}
                page={pdfPage}
                onPageChange={(next) => {
                  setPdfPage(next)
                  setShownDrawing(null)
                }}
                canvasRef={pdfCanvasRef}
                toolbarExtra={
                  pdfPageNoteCount > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {pdfPageNoteCount} open {pdfPageNoteCount === 1 ? "note" : "notes"} on this page
                    </span>
                  ) : null
                }
                overlay={
                  <DrawingOverlay
                    videoRef={pdfCanvasRef}
                    strokes={
                      drawing?.editing && drawing.page === pdfPage
                        ? drawing.strokes
                        : shownDrawing
                          ? shownDrawing.strokes
                          : pdfPageStrokes
                    }
                    editable={!!drawing?.editing && drawing.page === pdfPage}
                    color={drawColor}
                    strokeWidth={DRAWING_STROKE_WIDTH}
                    onStrokesChange={(strokes) => drawing && setDrawing({ ...drawing, strokes })}
                  />
                }
              />
            ) : playbackError ? (
              <FormAlert variant="error">{playbackError}</FormAlert>
            ) : (
              <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl bg-black max-lg:min-h-56">
                <video ref={videoRef} className="max-h-full max-w-full" onClick={togglePlay} playsInline />
                {(drawing?.editing || shownDrawing) && (
                  <DrawingOverlay
                    videoRef={videoRef}
                    strokes={drawing?.editing ? drawing.strokes : (shownDrawing?.strokes ?? [])}
                    editable={!!drawing?.editing}
                    color={drawColor}
                    strokeWidth={DRAWING_STROKE_WIDTH}
                    onStrokesChange={(strokes) => drawing && setDrawing({ ...drawing, strokes })}
                  />
                )}

                <div className="absolute inset-x-0 bottom-[52px] px-4">
                  <div className="relative h-0">
                    {duration > 0 &&
                      section && (
                        <div
                          aria-hidden="true"
                          className="absolute top-0 h-1.5 -translate-y-1/2 rounded-full bg-sky-400/80"
                          style={{
                            left: `${(section.startMs / 1000 / duration) * 100}%`,
                            width: `${Math.max((((section.endMs ?? currentTime * 1000) - section.startMs) / 1000 / duration) * 100, 0.5)}%`,
                          }}
                        />
                      )}
                    {duration > 0 &&
                      threads.map(({ root }) =>
                        root.timecodeMs === null ? null : (
                          <button
                            key={root.id}
                            type="button"
                            title={`${authorInfo(root.authorId).name}: ${root.body ?? "Image"}`}
                            onClick={() => seekTo(root.timecodeMs! / 1000)}
                            className={cn(
                              "absolute top-0 h-2 min-w-2 -translate-y-1/2 rounded-full ring-2 ring-black/60 transition-transform hover:scale-y-125",
                              root.resolvedAt ? "bg-emerald-400/80" : "bg-amber-400",
                              !root.durationMs && "-translate-x-1/2"
                            )}
                            style={{
                              left: `${(root.timecodeMs! / 1000 / duration) * 100}%`,
                              width: root.durationMs ? `${(root.durationMs / 1000 / duration) * 100}%` : undefined,
                            }}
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
                      {formatClock(currentTime)} / {formatClock(duration)}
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
            </div>

            {/* Review tools: Comment · Section · Draw · Compare */}
            <div className="flex flex-wrap items-center gap-2">
              <ToolButton icon={MessageSquare} label="Comment" onClick={startComment} />
              {!isPdf && (
              <ToolButton
                icon={Scan}
                label={
                  !section
                    ? "Section"
                    : section.endMs === null
                      ? `Section from ${formatClock(section.startMs / 1000)} — set end`
                      : `Section ${formatClock(section.startMs / 1000)} – ${formatClock(section.endMs / 1000)}`
                }
                active={!!section}
                title={
                  !section
                    ? "Mark the start of a range at the playhead"
                    : section.endMs === null
                      ? "Play or seek to the end, then press again"
                      : "Clear the range"
                }
                onClick={toggleSection}
              />
              )}
              <ToolButton
                icon={PenLine}
                label={drawing?.editing ? "Done drawing" : hasDrawing ? "Edit drawing" : "Draw"}
                active={!!drawing?.editing}
                onClick={toggleDraw}
              />
              {!isPdf && (
              <ToolButton
                icon={Columns2}
                label="Compare"
                active={compareOn}
                disabled={!compareAvailable}
                title={
                  !canCompare
                    ? "Version compare isn't on this plan"
                    : readyVersions.length < 2
                      ? "Needs a second version"
                      : "Play two versions side by side"
                }
                onClick={() => {
                  pause()
                  setCompareOn(!compareOn)
                }}
              />
              )}
              {drawing?.editing && (
                <div className="ml-1 flex items-center gap-1.5">
                  {DRAWING_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Draw in ${c}`}
                      aria-pressed={drawColor === c}
                      onClick={() => setDrawColor(c)}
                      className={cn(
                        "size-5 rounded-full border border-border",
                        drawColor === c && "ring-2 ring-ring ring-offset-1 ring-offset-background"
                      )}
                      style={{ background: c }}
                    />
                  ))}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Undo last stroke"
                    disabled={drawing.strokes.length === 0}
                    onClick={() => setDrawing({ ...drawing, strokes: drawing.strokes.slice(0, -1) })}
                  >
                    <Undo2 className="size-3.5" />
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    Drawing on {isPdf ? `page ${drawing.page ?? pdfPage}` : formatClock(drawing.atMs / 1000)} — add a note and send
                  </span>
                </div>
              )}
            </div>

            {/* The decision for the whole cut — separate from resolving single notes. */}
            {!hasDecision && decisionNote && (
              <p
                aria-label="Review decision"
                className="rounded-xl border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground"
              >
                {decisionNote}
              </p>
            )}
            {hasDecision && (
              <section aria-label="Review decision" className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">
                    {status === REVIEW_A5 || status === REVIEW_A6 || status === REVIEW_A7 ? "Client review decision" : "Internal review decision"}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {viewingOlder && reviewAsset
                      ? `Applies to the latest cut (Version ${reviewAsset.versionNumber}), not the one on screen.`
                      : "Resolving comments doesn't approve the cut."}
                  </span>
                </div>
                {sendIsWithAnAdmin && (
                  <p className="text-xs text-muted-foreground">
                    Approve &amp; send isn&apos;t on this list for you — the workspace keeps sending to the client with
                    an admin (Agency settings → Team permissions).
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {canSubmitForReview && (
                    <Button size="sm" disabled={actionLoading !== null} onClick={submitForReview}>
                      {actionLoading === "submit" && <Loader2 className="size-3.5 animate-spin" />}
                      Submit for review
                    </Button>
                  )}
                  {canRequestChanges && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={actionLoading !== null}
                      onClick={() => setConfirmDecision("request-changes")}
                    >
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
                    <Button
                      size="sm"
                      className="gap-1.5"
                      disabled={actionLoading !== null}
                      onClick={() => setConfirmDecision("approve-send")}
                    >
                      {actionLoading === "approve-send" ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                      Approve &amp; send
                    </Button>
                  )}
                  {canConfirmComplete && (
                    <Button size="sm" className="gap-1.5" disabled={actionLoading !== null} onClick={confirmComplete}>
                      {actionLoading === "confirm-complete" ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                      Mark complete
                    </Button>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* Comment sidebar — the team thread and the client's review-link comments are separate lists */}
          <aside className="flex w-full shrink-0 flex-col rounded-2xl border border-border bg-card max-lg:min-h-[420px] lg:w-[360px]">
            <div className="flex items-center gap-1 border-b border-border px-2 pt-2" role="tablist" aria-label="Review panel">
              {(
                [
                  ["comments", "Review"],
                  ["instructions", "Brief"],
                  // VX-R12 — the workflow, apart from the conversation.
                  ["history", "History"],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === tab}
                  onClick={() => setSidebarTab(tab)}
                  className={cn(
                    "-mb-px border-b-2 px-2.5 pb-2 text-sm font-medium transition-colors",
                    sidebarTab === tab ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
              <span
                role="tab"
                aria-selected={false}
                aria-disabled="true"
                title="Transcripts aren't generated for review videos yet"
                className="-mb-px ml-auto cursor-not-allowed border-b-2 border-transparent px-2.5 pb-2 text-sm text-muted-foreground/60"
              >
                Transcript
              </span>
            </div>

            {sidebarTab === "instructions" ? (
              <div className="flex-1 overflow-y-auto">
                <ReviewInstructions task={task} canEdit={isWorkspaceAdmin} onTaskSaved={setTask} />
              </div>
            ) : sidebarTab === "history" ? (
              <div className="flex-1 overflow-y-auto">
                <ReviewHistory
                  entries={history.entries}
                  versions={versions}
                  nameOf={historyNameOf}
                  loading={history.loading}
                  error={history.error}
                  onRetry={history.reload}
                />
              </div>
            ) : (
            <>
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
              <div className="flex items-center gap-1" role="group" aria-label="Filter comments">
                {(
                  [
                    ["all", "All", tabThreads.length],
                    ["open", "Open", openCount],
                    ["resolved", "Resolved", resolvedCount],
                  ] as const
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={commentFilter === key}
                    onClick={() => setCommentFilter(key)}
                    className={cn(
                      "rounded-md px-2 py-1 text-xs font-medium transition-colors",
                      commentFilter === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {label} <span className="tabular-nums">{count}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-0.5 rounded-md border border-border p-0.5" role="tablist" aria-label="Audience">
              {(["team", "client"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={commentTab === tab}
                  onClick={() => {
                    setCommentTab(tab)
                    setReplyTo(null)
                  }}
                  className={cn(
                    "rounded px-2 py-0.5 text-xs font-medium transition-colors",
                    commentTab === tab ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab === "team" ? "Internal" : "Client"}
                </button>
              ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
              {commentTab === "team" && commentError && <FormAlert variant="error">{commentError}</FormAlert>}
              {commentTab === "client" && clientCommentsError && (
                <FormAlert variant="error">{clientCommentsError}</FormAlert>
              )}
              {visibleThreads.length === 0 && tabThreads.length > 0 ? (
                <p className="mt-8 text-center text-sm text-muted-foreground">
                  {commentFilter === "open" ? "Nothing open — every note on this version is resolved." : "No resolved notes yet."}
                </p>
              ) : visibleThreads.length === 0 ? (
                <div className="mt-8 flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
                  <p>
                    {commentTab === "team"
                      ? activeVersion && activeVersion.versionNumber > 1
                        ? `No comments on ${versionLabel(activeVersion)} yet — it starts clean.`
                        : "No comments yet. Play the video and leave the first note."
                      : "No client comments yet. They show up here once the client reviews the link you sent."}
                  </p>
                  {/* VX-E14: earlier feedback stays on the version it was about, one click away. */}
                  {commentTab === "team" && previousWithNotes && (
                    <button
                      type="button"
                      onClick={() => setViewVersionId(previousWithNotes.id)}
                      className="text-xs font-medium text-foreground underline underline-offset-2"
                    >
                      {versionLabel(previousWithNotes)}&apos;s {previousWithNotes.commentCount}{" "}
                      {previousWithNotes.commentCount === 1 ? "comment" : "comments"} — view them
                    </button>
                  )}
                </div>
              ) : (
                visibleThreads.map(({ root, replies }) => {
                  const rootAuthor = commentAuthor(root)
                  return (
                    <Fragment key={root.id}>
                    {root.id === firstThreadAfterApproval && standingApproval && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="h-px flex-1 bg-border" />
                        <span className="shrink-0">
                          Approved {new Date(standingApproval).toLocaleDateString([], { day: "numeric", month: "short" })} —
                          notes below don&apos;t reopen it
                        </span>
                        <span className="h-px flex-1 bg-border" />
                      </div>
                    )}
                    <div className="flex flex-col gap-2">
                      <CommentBubble
                        comment={root}
                        authorName={rootAuthor.name}
                        authorAvatarUrl={rootAuthor.avatarUrl}
                        isClient={rootAuthor.isClient}
                        isOwn={root.authorId === currentUser?.id}
                        onSeek={(ms) => seekTo(ms / 1000)}
                        onGoToPage={(page) => {
                          setPdfPage(page)
                          setShownDrawing(null)
                        }}
                        onReply={() => setReplyTo(root.id)}
                        onShowDrawing={
                          parseDrawing(root.annotation)
                            ? () => {
                                pause()
                                if (drawing?.editing) setDrawing(drawing.strokes.length > 0 ? { ...drawing, editing: false } : null)
                                if (root.timecodeMs !== null) seekTo(root.timecodeMs / 1000)
                                if (root.pageNumber != null) setPdfPage(root.pageNumber)
                                setShownDrawing({ commentId: root.id, strokes: parseDrawing(root.annotation)!.strokes })
                              }
                            : undefined
                        }
                        actions={commentActions(root, replies.length > 0)}
                      />
                      {replies.length > 0 && (
                        <div className="ml-9 flex flex-col gap-2 border-l border-border pl-3">
                          {replies.map((reply) => {
                            const replyAuthor = commentAuthor(reply)
                            return (
                              <CommentBubble
                                key={reply.id}
                                comment={reply}
                                authorName={replyAuthor.name}
                                authorAvatarUrl={replyAuthor.avatarUrl}
                                isClient={replyAuthor.isClient}
                                isOwn={reply.authorId === currentUser?.id}
                                onSeek={(ms) => seekTo(ms / 1000)}
                                actions={commentActions(reply, false)}
                              />
                            )
                          })}
                        </div>
                      )}
                    </div>
                    </Fragment>
                  )
                })
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-border p-3">
              {replyTarget && (
                <div className="flex items-center justify-between rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
                  <span className="truncate">
                    Replying to{" "}
                    <span className="font-medium text-foreground">{commentAuthor(replyTarget).name}</span>
                    {!replyTarget.internal && " · visible to the client"}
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
              {commentTab === "client" && !replyTarget ? (
                // A new staff comment is always internal — the only way to talk to the client here is a reply.
                <p className="px-1 text-xs text-muted-foreground">
                  Reply to a client comment to answer them; your reply shows on their review link. Internal notes go in
                  the Team tab.
                </p>
              ) : (
                <>
                  {composerError && <p className="px-1 text-xs text-destructive">{composerError}</p>}
                  {pendingFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 px-1">
                      {pendingFiles.map((file, index) => (
                        <span
                          key={`${file.name}-${index}`}
                          className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs text-foreground"
                        >
                          <ImageIcon className="size-3 shrink-0 text-muted-foreground" />
                          <span className="max-w-36 truncate">{file.name}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${file.name}`}
                            disabled={posting}
                            onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== index))}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <Avatar size="sm" className="mb-1">
                      <AvatarImage src={currentUser?.avatarUrl || undefined} alt={currentUser?.displayName || "You"} />
                      <AvatarFallback>{getInitials(currentUser?.displayName || currentUser?.username || "You")}</AvatarFallback>
                    </Avatar>
                    <textarea
                      ref={composerRef}
                      value={draft}
                      maxLength={COMMENT_BODY_MAX}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault()
                          submitComment()
                        }
                      }}
                      placeholder={composerPlaceholder}
                      rows={2}
                      disabled={posting}
                      className="min-h-9 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    />
                    <div className="mb-1 flex shrink-0 flex-col gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => attachmentInputRef.current?.click()}
                        disabled={posting || pendingFiles.length >= COMMENT_ATTACHMENT_MAX_COUNT}
                        aria-label="Attach images"
                        title="Attach images"
                      >
                        <ImagePlus className="size-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        onClick={submitComment}
                        disabled={posting || (!draft.trim() && pendingFiles.length === 0 && !hasDrawing)}
                        aria-label="Send comment"
                      >
                        {posting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                      </Button>
                    </div>
                  </div>
                  <input
                    ref={attachmentInputRef}
                    type="file"
                    accept={COMMENT_ATTACHMENT_ACCEPT}
                    multiple
                    className="hidden"
                    onChange={(e) => addPendingFiles(e.target.files)}
                  />
                  {!replyTarget && (section?.endMs != null || hasDrawing) && (
                    <div className="flex flex-wrap gap-1.5 px-1 text-xs">
                      {section?.endMs != null && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-1.5 py-0.5 text-sky-700 dark:text-sky-300">
                          <Scan className="size-3" />
                          {formatClock(section.startMs / 1000)} – {formatClock(section.endMs / 1000)}
                          <button type="button" aria-label="Remove the range" onClick={() => setSection(null)}>
                            <X className="size-3" />
                          </button>
                        </span>
                      )}
                      {hasDrawing && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-primary">
                          <PenLine className="size-3" />
                          Drawing {isPdf ? `on page ${drawing!.page ?? pdfPage}` : `at ${formatClock(drawing!.atMs / 1000)}`} · {drawing!.strokes.length} stroke
                          {drawing!.strokes.length === 1 ? "" : "s"}
                          <button type="button" aria-label="Discard the drawing" onClick={() => setDrawing(null)}>
                            <X className="size-3" />
                          </button>
                        </span>
                      )}
                    </div>
                  )}
                  {!replyTarget && section?.endMs == null && !hasDrawing && (
                    <label className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground select-none">
                      <input
                        type="checkbox"
                        checked={attachTimestamp}
                        onChange={(e) => setAttachTimestamp(e.target.checked)}
                        className="size-3.5 accent-primary"
                      />
                      Pin to {isPdf ? `page ${pdfPage}` : formatClock(currentTime)}
                    </label>
                  )}
                </>
              )}
            </div>
            </>
            )}
          </aside>
        </div>
      )}

      <ClientLinkDialog
        link={clientLink}
        onClose={() => setClientLink(null)}
        onShareChange={(share) => setClientLink((prev) => (prev ? { ...prev, share } : prev))}
      />

      {/* VX-REVIEW-REVISION-001 — sending the cut back is a round of work for someone; it names what it is about
          and says what survives it, since the wording people fear here is "does my feedback disappear". */}
      <Dialog
        open={confirmDecision === "request-changes"}
        onOpenChange={(open) => !open && setConfirmDecision(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request changes</DialogTitle>
            <DialogDescription>
              {task?.title ?? "This task"}
              {reviewAsset ? ` · Version ${reviewAsset.versionNumber}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 text-sm">
            <p>Explain what needs to change.</p>
            <p className="text-muted-foreground">The current version and its feedback are preserved.</p>
            {/* Nothing here writes a note, so the comments ARE the explanation — say so when there are none, rather
                than letting the editor receive a status change and no reason. */}
            {openCount === 0 && (
              <p className="text-muted-foreground">
                There are no open comments on this version. Add one on the timeline first, or the editor sees only
                the status change.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDecision(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setConfirmDecision(null)
                requestChanges()
              }}
            >
              Request revision
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* VX-REVIEW-APPROVE-001 — the one action on this page that reaches outside the agency. */}
      <Dialog open={confirmDecision === "approve-send"} onOpenChange={(open) => !open && setConfirmDecision(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Approve and send to client?</DialogTitle>
            <DialogDescription>
              {task?.title ?? "This task"}
              {reviewAsset ? ` · Version ${reviewAsset.versionNumber}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 text-sm">
            <p>The client will receive access to this version.</p>
            {/* True by construction: a staff comment is stored internal and the client's review link never returns
                one — only replies to their own comments reach them. */}
            <p className="text-muted-foreground">Internal comments remain private.</p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDecision(null)}>
              Cancel
            </Button>
            <Button
              className="gap-1.5"
              onClick={() => {
                setConfirmDecision(null)
                approveAndSend()
              }}
            >
              <Check className="size-3.5" />
              Approve &amp; send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmUploadOpen} onOpenChange={setConfirmUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload a new version?</DialogTitle>
            <DialogDescription>
              The client is reviewing the current cut. A new version turns off the link they have and moves the task
              back to internal review; send them a fresh link once it&apos;s approved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmUploadOpen(false)}>
              Cancel
            </Button>
            <Button
              className="gap-1.5"
              onClick={() => {
                setConfirmUploadOpen(false)
                fileInputRef.current?.click()
              }}
            >
              <Upload className="size-3.5" />
              Choose file
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────
   Empty / processing / failed states
───────────────────────────────────────────── */
