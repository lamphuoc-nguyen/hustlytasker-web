"use client"

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  ArrowUpDown,
  Captions,
  Check,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderArchive,
  Globe,
  GripVertical,
  History,
  Info,
  Link2,
  ListFilter,
  ListTodo,
  Loader2,
  Lock,
  MessageSquare,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  Plus,
  Search,
  Share2,
  UnfoldHorizontal,
  Upload,
} from "lucide-react"

import ReviewInstructions from "@/components/dashboard/review/review-instructions"
import { cn } from "@/lib/utils"
import { formatClock } from "@/lib/format-timecode"
import { canManageWorkspace } from "@/lib/access"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import {
  REVIEW_CLIENT_LINK_GONE,
  approveSendFailure,
  approveSendTarget,
  clientLinkFailure,
  guidedReviewAction,
  selfApprovalBlocked,
} from "@/lib/review-send"
import { isReopenPending } from "@/lib/client-review-time"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useNowAt } from "@/lib/hooks/use-now-at"
import { useReviewSession } from "@/lib/hooks/use-review-session"
import { useReviewShortcuts } from "@/lib/hooks/use-review-shortcuts"
import { useReviewTransport } from "@/lib/hooks/use-review-transport"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import ReviewHistory, {
  standingApprovalAt,
  taskStatusRows,
  useReviewHistory,
} from "@/components/dashboard/review/review-history"
import { StatusHistorySection, TaskStatusHistorySection } from "@/components/dashboard/task-view/task-status-history"
import { buildThreads, filterThreads, type ThreadFilters } from "@/lib/review-threads"
import {
  COMMENT_BODY_MAX,
  CommentBubble,
  reviewCommentErrorMessage,
  type CommentActions,
} from "@/components/dashboard/review/review-comment-bubble"
import {
  ClientDownloadRow,
  ClientLinkDialog,
  downloadRuleInWords,
  type ClientLinkSummary,
  ClientReviewBanner,
  EmptyState,
  FailedState,
  PendingReopenNotice,
  ProcessingPanel,
  ProcessingState,
  UploadReceipt,
  currentPortalNote,
} from "@/components/dashboard/review/video-review-panels"
import {
  OpenFeedbackList,
  portalNotesFrom,
  type OpenFeedbackTarget,
} from "@/components/dashboard/review/open-feedback-list"
import ConfirmFixDialog, { type ConfirmFixCount } from "@/components/dashboard/review/confirm-fix-dialog"
import { useOpenFeedback } from "@/lib/hooks/use-open-feedback"
import { TASK_STATUS_LABELS } from "@/lib/constants/task"
import { describeTaskUploadError, uploadFileForTaskReview, UploadAbortedError, type UploadProgress } from "@/lib/review-upload"
import { startBrowserDownload } from "@/lib/review-folder-download"
import { muxThumbnailUrl } from "@/lib/video-preview"
import { qualityLevels, setQualityLevel, useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"
import { taskPlace, useClientTree } from "@/lib/hooks/use-client-tree"
import { useEntitlements } from "@/lib/hooks/use-entitlements"
import {
  DRAWING_COLORS,
  DRAWING_STROKE_WIDTH,
  addShape,
  drawingTooLarge,
  parseDrawing,
  redoShape,
  toAnnotation,
  undoShape,
  type DrawingTool,
} from "@/lib/review-drawing"
import { formatRangeLabel, formatTenths, frameMs, isPointRange, type TimeRange } from "@/lib/review-range"
import {
  anchorOf,
  canRetarget,
  draftDrawingShown,
  draftKey,
  focusedDrawing,
  frameTolerance,
  hasContent,
  markIn,
  markOut,
  noteTargetOf,
  playWindowOn,
  type DraftDrawing,
  type DraftSection,
  type NoteDraft,
} from "@/lib/review-session"
import {
  COMMENT_ATTACHMENT_ACCEPT,
  COMMENT_ATTACHMENT_MAX_COUNT,
  COMMENT_NOT_SENT,
  commentAttachmentProblem,
  uploadCommentAttachment,
  uploadMissing,
} from "@/lib/review-comment-attachments"
import {
  abortReviewUpload,
  addReviewReaction,
  approveAndSendToClient,
  confirmReviewFixDone,
  confirmReviewTaskComplete,
  createReviewComment,
  deleteReviewComment,
  editReviewComment,
  getCommentUnreadCounts,
  getReviewAssetForTask,
  getReviewAssetVersions,
  getReviewClientComments,
  getReviewClientLink,
  setTaskClientDownload,
  getReviewComments,
  getReviewPlaybackTicket,
  getReviewVersionDownloadUrl,
  getClientInvites,
  getTask,
  getWorkspaceSettings,
  markReviewFeedbackDone,
  removeReviewReaction,
  reopenReviewComment,
  resolveReviewComment,
} from "@/lib/api"
import type {
  ProductLinkSource,
  ReviewAssetVersionItem,
  ReviewCommentAttachmentInput,
  ReviewCommentResponse,
  TaskReviewAssetResponse,
  TaskResponse,
  WorkspaceSettingsResponse,
  ReviewShareLinkResponse,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { InviteClientDialog, InviteClientMenuItem } from "@/components/dashboard/client-invite/invite-client-dialog"
import { toast } from "@/components/ui/toast"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import ReviewAssetStatus from "@/components/dashboard/review-asset-status"
import DrawingOverlay from "@/components/dashboard/review/drawing-overlay"
import DrawingToolbar from "@/components/dashboard/review/drawing-toolbar"
import { reviewPanelCollapseClass } from "@/components/dashboard/review/review-panel-layout"
import CompareComments, { type CompareCommentRow } from "@/components/dashboard/review/compare-comments"
import { versionLabel } from "@/components/dashboard/review/version-select"
import ReviewFilterBar from "@/components/dashboard/review/review-filter-bar"
import ReviewVersionsPopover from "@/components/dashboard/review/review-versions-popover"
import ReviewPlayerBar, { PlayerTool, type TimelineMarker } from "@/components/dashboard/review/review-player-bar"
import ReviewComposer, { NoteChips } from "@/components/dashboard/review/review-composer"
import ProjectFilePanel from "@/components/dashboard/review/project-file-panel"
import PdfPageView from "@/components/dashboard/review/pdf-page-view"
import VersionCompare, { type CompareSide } from "@/components/dashboard/review/version-compare"
import TaskViewHeader from "@/components/dashboard/task-view/task-view-header"
import TaskStageSelect from "@/components/dashboard/task-view/task-stage-select"
import TaskGuidedActions from "@/components/dashboard/task-view/task-guided-actions"
import { guidedActionsFor, showsPendingPayNote } from "@/components/dashboard/task-view/task-flow-rules"
import TaskOverdueBadge from "@/components/dashboard/task-overdue-badge"
import { ReviewPageBreadcrumb } from "@/components/dashboard/review/review-page-breadcrumb"
import NextStepStrip from "@/components/dashboard/next-step-strip"
import DeliveryLink, { DELIVERY_LINK_TONE, parseDeliveryLink } from "@/components/dashboard/task-view/delivery-link"
import StatusChip from "@/components/ui/status-chip"
import PersonChip from "@/components/ui/person-chip"
import { removedPeopleHelp, removedPerson, REMOVED_MARKER } from "@/lib/removed-member"
import {
  deliveryLinkShown,
  fixUploadedFrom,
  limeAction,
  nextStep,
  submitNoteShown,
} from "@/lib/next-step"
import { formatDateLabel } from "@/lib/format-invitation"
import { turnLabel, whoseTurn, type TurnInput } from "@/lib/task-turn"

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

const POLL_INTERVAL_MS = 4000
const NO_COMMENTS: ReviewCommentResponse[] = []
const NO_FILES: File[] = []

/** A version's comments, with the version they were read for: a slow answer can never sit under another cut. */
interface CommentsRead {
  versionId: string | null
  list: ReviewCommentResponse[]
}
const NOTHING_READ: CommentsRead = { versionId: null, list: NO_COMMENTS }
/** Re-reads of the task after a version turns READY, waiting for the backend's automatic move to A2. */
const TASK_SYNC_ATTEMPTS = 5
const TASK_SYNC_INTERVAL_MS = 2000

/**
 * A Share card's action: the card's title, stretched over the whole card (its parent is `relative`) so the card is still
 * one click target, with the focus ring drawn round the card. The card's (?) sits above the stretch (`z-10`).
 */
const SHARE_CARD_ACTION =
  "text-left text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring/50 disabled:cursor-default"

function isInFlight(status: TaskReviewAssetResponse["pipelineStatus"]): boolean {
  return status === "UPLOADING" || status === "UPLOADED" || status === "PROCESSING"
}

/** The review panel's width, dragged by its edge and remembered in this browser. */
const PANEL_WIDTH_KEY = "velox-review-panel-width"
const PANEL_WIDTH_DEFAULT = 380

function clampPanelWidth(width: number) {
  return Math.round(Math.min(Math.max(width, 300), 640))
}

function storedPanelWidth() {
  try {
    const stored = typeof window === "undefined" ? null : Number(window.localStorage.getItem(PANEL_WIDTH_KEY))
    return stored ? clampPanelWidth(stored) : PANEL_WIDTH_DEFAULT
  } catch {
    return PANEL_WIDTH_DEFAULT
  }
}

function rememberPanelWidth(width: number) {
  try {
    window.localStorage.setItem(PANEL_WIDTH_KEY, String(width))
  } catch {
    // Private mode or blocked storage: the panel just opens at its default width next time.
  }
}

/** Video-review R6 (V13): the review panel can be hidden (in review and in Compare) — remembered in this browser. */
const PANEL_COLLAPSED_KEY = "velox-review-panel-collapsed"

function storedPanelCollapsed() {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(PANEL_COLLAPSED_KEY) === "1"
  } catch {
    return false
  }
}

function rememberPanelCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(PANEL_COLLAPSED_KEY, collapsed ? "1" : "0")
  } catch {
    // Blocked storage: the panel just opens shown next time.
  }
}

type PanelTab = "comments" | "openFeedback" | "instructions" | "history" | "transcript" | "projectFile"

const IN_PROGRESS = "Đang thực hiện"
const REVISION = "Revision"

/** Confirm fix done's target (API TaskTransitionGuard.FIX_TARGET), as the dialog names it. */
const FIX_TARGET_LABEL: Record<string, string> = {
  [REVIEW_A3]: TASK_STATUS_LABELS[REVIEW_A4],
  [REVIEW_A6]: TASK_STATUS_LABELS[REVIEW_A7],
}

/**
 * PLAN WP2.A / PLAN-REVIEW #17 — no "Ready for the next review?" prompt after an upload. With "Move to review when a cut
 * is ready" (C1) known to be off, a finished cut leaves In progress / Revision where it is (Table A, API
 * TaskSyncServiceImpl.applyReadyTable), so the editor's strip names the submit; the header's Submit for review is the
 * button. Null when the general step (lib/next-step.ts) stands: C1 on or unknown, someone else, or no finished cut.
 */
export function submitAfterUploadStep(input: {
  status: string | null
  isAssignee: boolean
  /** guidedReviewAction(...) for this viewer: "submit" once a cut is ready and no client request is open. */
  guidedAction: "start" | "submit" | null
  /** C1 `moveToReviewWhenReady`; undefined/null while the switches aren't known. */
  moveToReviewWhenReady: boolean | null | undefined
  /** The finished cut the submit would put up for review (the head). */
  versionNumber: number | null
  ready: boolean
}): { line: string; help: string[] } | null {
  const { status } = input
  if (status !== IN_PROGRESS && status !== REVISION) return null
  if (!input.isAssignee || input.guidedAction !== "submit" || !input.ready) return null
  if (input.moveToReviewWhenReady !== false || typeof input.versionNumber !== "number") return null
  return {
    line: `Your turn: submit V${input.versionNumber} for review.`,
    help: ["“Move to review when a cut is ready” is off in this folder, so a finished cut doesn't move the task."],
  }
}

/**
 * B4r — what the link row is called, from `TaskResponse.productLinkSource`: "Submitted link" when the editor's own
 * submission saved it, else the neutral "Delivery link" — a manager typed it (MANAGER), Approve & send wrote the review
 * link (REVIEW_LINK), a link from before V69 (null) or a server before V101 (undefined), as D11 had it.
 */
export function productLinkLabel(source: ProductLinkSource | null | undefined): "Submitted link" | "Delivery link" {
  return source === "EDITOR" ? "Submitted link" : "Delivery link"
}

/** B4r — the note of the latest submission as the card shows it: the text, who wrote it ("You" for the viewer), when. */
export interface SubmissionNoteView {
  body: string
  /** "You", a member's name, or null when the writer isn't on the loaded roster (left out, never guessed). */
  by: string | null
  /** The day it was written ("Oct 21, 2026"), or null when the time can't be read. */
  on: string | null
}

/**
 * B4r — what the latest submission handed in, under the next step: the link saved on the task, named by who saved it
 * ("Submitted link" for the editor's own submission, "Delivery link" otherwise — D11's rule decides when it shows), and
 * the note sent with the latest submission, with who wrote it and the day. Drawn from DeliveryLink's own parts
 * (`parseDeliveryLink`, `DELIVERY_LINK_TONE`), so the link reads and opens exactly as the D11 row does.
 */
export function SubmissionCard({
  link,
  linkLabel,
  note,
}: {
  link: string | null
  linkLabel: string
  note: SubmissionNoteView | null
}) {
  const parsed = link ? parseDeliveryLink(link) : null
  if (!parsed && !note) return null
  const meta = note ? [note.by, note.on].filter((part): part is string => !!part) : []
  return (
    <div
      data-slot="submission"
      className={cn("flex min-w-0 flex-col gap-2 rounded-lg border px-3 py-2", DELIVERY_LINK_TONE.container)}
    >
      {parsed && (
        <div data-slot="delivery-link" className="flex min-w-0 items-center gap-2.5">
          <Link2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className={cn("text-xs font-medium", DELIVERY_LINK_TONE.label)}>{linkLabel}</span>
            <a
              href={parsed.href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
                DELIVERY_LINK_TONE.link
              )}
            >
              <span className="min-w-0 truncate">{parsed.display}</span>{" "}
              <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        </div>
      )}
      {note && (
        <div data-slot="submit-note" className="flex min-w-0 items-start gap-2.5">
          <MessageSquareText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className={cn("text-xs font-medium", DELIVERY_LINK_TONE.label)}>
              Submission note
              {meta.map((part) => (
                <Fragment key={part}>
                  <span aria-hidden="true"> · </span>
                  {part}
                </Fragment>
              ))}
            </span>
            <p className="text-sm break-words whitespace-pre-wrap text-foreground">{note.body}</p>
          </div>
        </div>
      )}
    </div>
  )
}

export default function VideoReviewView({
  taskId,
  assetId = null,
  variant = "page",
  onClose,
  onOpenChat,
  onContentLocked,
}: {
  taskId: string
  /** VX-OUTPUTS-001 — which of the task's outputs to review; null opens its most recent upload. */
  assetId?: string | null
  /** "overlay" is the full-screen task view opened from a list (`?task=`): its own top bar, the body fills the screen. */
  variant?: "page" | "overlay"
  onClose?: () => void
  onOpenChat?: () => void
  /** Start gate — a re-read of the task came back `contentLocked`: the opener shows the Start panel instead of this. */
  onContentLocked?: (task: TaskResponse) => void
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

  const fileInputRef = useRef<HTMLInputElement>(null)
  // Approve & send opens on its Cancel, as it did before a (?) joined its header.
  const approveCancelRef = useRef<HTMLButtonElement>(null)
  // The Share cards' actions keep their (?) text as their description, like the Invite client card beside them.
  const shareHelpId = useId()
  // CO-05: why Compare versions is off, as visible text under it (a disabled button gets no hover, so no title=).
  const compareReasonId = useId()

  // `null` = not loaded yet (still loading, unless `taskError` is set).
  const [task, setTask] = useState<TaskResponse | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)
  const taskLoading = task === null && taskError === null
  // Start gate: the lock wins over whatever this screen already shows — handed up before the browser paints.
  useLayoutEffect(() => {
    if (task?.contentLocked) onContentLocked?.(task)
  }, [task, onContentLocked])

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
  // 1564 — the client link of the task (at Sent to client) expired or was revoked: holds the task snapshot it was seen on.
  const [goneLinkKey, setGoneLinkKey] = useState<string | null>(null)
  // 1565 — a newer cut became the head while this page showed the old one; the message, with a Reload next to it.
  const [staleHead, setStaleHead] = useState<string | null>(null)
  // Status automation v2 (W5-C) — Share -> Invite client: personal links for the client's contacts.
  const [inviteClientOpen, setInviteClientOpen] = useState(false)
  // PLAN WP2.A (PLAN-REVIEW #7) — Confirm fix done asks once, with the open notes it resolves on the live versions.
  const [confirmFixOpen, setConfirmFixOpen] = useState(false)
  // Bumped when this page changes notes (a note written, resolved, reopened or deleted; Confirm fix done): Open feedback
  // reads again. `threadsRevision` re-reads the version's threads after Confirm fix done resolved them on the server.
  const [feedbackRevision, setFeedbackRevision] = useState(0)
  const [threadsRevision, setThreadsRevision] = useState(0)
  // The task Chat's unread count, next to Open feedback's "Client messages are in Chat" (null = not read).
  const [chatUnread, setChatUnread] = useState<number | null>(null)
  const [teamRead, setTeamRead] = useState<CommentsRead>(NOTHING_READ)
  const [commentError, setCommentError] = useState<string | null>(null)
  // The client's review-link comments are a separate list from the team thread (backend keeps the two apart).
  const [clientRead, setClientRead] = useState<CommentsRead>(NOTHING_READ)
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
  // Timeliner's one list, narrowed from its filter: everyone, the team's internal notes, or the client's.
  const [audience, setAudience] = useState<"all" | "internal" | "client">("all")
  const [commentSort, setCommentSort] = useState<"timecode" | "newest" | "oldest">("timecode")
  const [commentSearch, setCommentSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  // Bumped by the player's mic button: the composer opens and starts recording a voice note.
  const [recordToken, setRecordToken] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const [panelWidth, setPanelWidth] = useState(storedPanelWidth)
  const [resizing, setResizing] = useState(false)
  const stageColumnRef = useRef<HTMLDivElement>(null)
  const splitRef = useRef<HTMLDivElement>(null)
  const threadListRef = useRef<HTMLDivElement>(null)

  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null)
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null)
  // VX-E05: what this browser just delivered — kept after the upload so "sent", "processing" and "ready for review"
  // stay three separate, visible steps instead of one spinner.
  const [receipt, setReceipt] = useState<{ fileName: string; totalBytes: number } | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSessionId, setUploadSessionId] = useState<string | null>(null)
  const [cancellingUpload, setCancellingUpload] = useState(false)
  const uploadAbortRef = useRef<AbortController | null>(null)

  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [posting, setPosting] = useState(false)
  const [composerError, setComposerError] = useState<string | null>(null)
  const attachmentInputRef = useRef<HTMLInputElement>(null)
  // What already reached storage: sending again after a failure uploads only the rest.
  const uploadedRef = useRef(new Map<File, ReviewCommentAttachmentInput>())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [commentBusyId, setCommentBusyId] = useState<string | null>(null)

  // Versions: every cut of this output. `viewVersionId` null = the latest; an older cut keeps its own feedback.
  const [versions, setVersions] = useState<ReviewAssetVersionItem[]>([])
  const [viewVersionId, setViewVersionId] = useState<string | null>(null)
  // VX-E09: Compare opens VersionCompare (its own two players and transport) in place of the review player.
  const [compareOn, setCompareOn] = useState(false)
  // Video-review R6 (V13): the version and moment Compare was opened from (closing returns there), the two sides shown,
  // and the shared seek a comment in the review panel calls while comparing.
  const [compareEntry, setCompareEntry] = useState<{ versionId: string | null; timeSec: number } | null>(null)
  const [compareSides, setCompareSides] = useState<{ leftId: string; rightId: string } | null>(null)
  const compareSeekRef = useRef<((seconds: number) => void) | null>(null)
  const [panelCollapsed, setPanelCollapsed] = useState(storedPanelCollapsed)

  // The panel's tab: what was picked, else the brief while there's nothing uploaded yet (the editor reads what's wanted
  // first), else the comments.
  const [chosenTab, setSidebarTab] = useState<PanelTab | null>(null)
  const [commentFilter, setCommentFilter] = useState<"all" | "open" | "resolved">("all")
  // The open note and every note being written (lib/review-session.ts), the drafts kept in this browser per task.
  const session = useReviewSession(currentUser ? `staff:${currentUser.id}:${taskId}` : null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  // While comparing: the side a new note lands on, the notes of both sides, and the shared playhead when it last settled.
  const [compareTarget, setCompareTarget] = useState<CompareSide>("right")
  const [compareRows, setCompareRows] = useState<CompareCommentRow[]>([])
  const [compareMomentMs, setCompareMomentMs] = useState(0)
  const compareMomentRef = useRef(0)
  const [clientLinkInvites, setClientLinkInvites] = useState<ClientLinkSummary["invites"]>(null)
  // VX-E07 — the PDF page on screen, and the canvas the drawing layer sits on.
  const [pdfPage, setPdfPage] = useState(1)
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null)
  const [drawColor, setDrawColor] = useState<string>(DRAWING_COLORS[0])
  const [drawTool, setDrawTool] = useState<DrawingTool>("pen")
  const composerRef = useRef<HTMLTextAreaElement>(null)

  /* ---- load task + review asset ---- */

  const loadTask = useCallback(async () => {
    try {
      const res = await getTask(taskId)
      setTask(res.data)
      setTaskError(null)
    } catch (err) {
      setTaskError(apiErrorMessage(err, "Failed to load the task."))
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
      setAssetError(apiErrorMessage(err, "Failed to load the review video."))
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
        setTaskError(apiErrorMessage(err, "Failed to load the task."))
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
        setAssetError(apiErrorMessage(err, "Failed to load the review video."))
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
  // The cut on screen: a picked version, else the one a note is being written on, else the latest ready one. So a newer
  // cut turning ready never carries a note over: the page stays on the note's version, with "Back to latest" (R6).
  // Comments, playback and new notes follow it.
  const pinnedVersionId = viewVersionId ?? session.composerDraft?.versionId ?? null
  const activeVersionId = pinnedVersionId ?? readyVersionId
  const activeVersion = versions.find((v) => v.id === activeVersionId)
  const viewingOlder = pinnedVersionId !== null && pinnedVersionId !== readyVersionId
  // R6 (spec §3.7): one frame of the version on screen — what ← / → step by (1/30 s while its rate is unknown).
  const frameSeconds = frameMs(activeVersion?.fpsNumerator, activeVersion?.fpsDenominator) / 1000

  const comments = teamRead.versionId === activeVersionId ? teamRead.list : NO_COMMENTS
  const clientComments = clientRead.versionId === activeVersionId ? clientRead.list : NO_COMMENTS

  // The note in the composer, and this cut's new note: a section can be marked on it before the composer opens, and a
  // closed one keeps its range and drawing for when it reopens.
  const composerKey = session.state.composer
  const composerDraft = session.composerDraft
  const rootKey = activeVersionId ? draftKey(activeVersionId) : null
  const rootDraft = rootKey ? (session.state.drafts[rootKey] ?? null) : null
  const composerOpen = composerDraft !== null && composerDraft.parentId === null
  const replyTo = composerDraft?.parentId ?? null
  const draft = composerDraft?.body ?? ""
  const pendingFiles = composerDraft?.files ?? NO_FILES
  const attachTimestamp = !composerDraft?.general
  const section = composerOpen || rootDraft?.section?.endMs === null ? (rootDraft?.section ?? null) : null
  const drawing = composerOpen ? (rootDraft?.drawing ?? null) : null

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
        setTeamRead({ versionId: activeVersionId, list: res.data })
        setCommentError(null)
      })
      .catch((err) => {
        if (cancelled) return
        // Never leave the previous version's thread on screen under a new cut.
        setTeamRead({ versionId: activeVersionId, list: NO_COMMENTS })
        setCommentError(apiErrorMessage(err, "Failed to load comments."))
      })
    return () => {
      cancelled = true
    }
    // threadsRevision: read again after Confirm fix done resolved the notes on the server.
  }, [activeVersionId, threadsRevision])

  /* ---- client comments: fetched on their own so a failure can't take the player down ---- */

  useEffect(() => {
    if (!activeVersionId) return
    let cancelled = false
    getReviewClientComments(activeVersionId)
      .then((res) => {
        if (cancelled) return
        setClientRead({ versionId: activeVersionId, list: res.data })
        setClientCommentsError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setClientRead({ versionId: activeVersionId, list: NO_COMMENTS })
        setClientCommentsError(apiErrorMessage(err, "Failed to load client comments."))
      })
    return () => {
      cancelled = true
    }
  }, [activeVersionId, threadsRevision])

  /* ---- attach the Mux HLS stream once we have a ticket ---- */

  const loadPlaybackTicket = useCallback(async () => {
    if (!activeVersionId) throw new Error("This video isn't ready yet.")
    try {
      return (await getReviewPlaybackTicket(activeVersionId)).data
    } catch (err) {
      throw new Error(apiErrorMessage(err, "Failed to load the video."))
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
  const playWindow = playWindowOn(session.state, activeVersionId)
  const {
    videoRef,
    attachVideo,
    streamKey: playerKey,
    playing,
    currentTime,
    duration,
    speed,
    setSpeed,
    doubleSpeed,
    volume,
    setVolume,
    muted,
    toggleMute,
    fullscreen,
    toggleFullscreen,
    seekTo,
    userSeek,
    scrubTo,
    pause,
    togglePlay: togglePlayback,
    skip,
    seekWhenAttached,
    getResumeAt,
  } = useReviewTransport(activeVersionId && !uploadingFileName && !isPdf && playerMounted ? activeVersionId : null, {
    playWindow,
    onLeaveWindow: session.closeWindow,
  })
  // Re-mints the signed ticket if it expires mid-session (they last ~2h) and resumes where playback was.
  const playbackError = useSignedHlsPlayback(videoRef, playerKey, loadPlaybackTicket, getResumeAt)

  const playheadMs = compareOn ? compareMomentMs : Math.round(currentTime * 1000)
  /** The exact moment, for a write: the rendered clock only refreshes a few times a second. */
  const playheadNow = () =>
    compareOn ? compareMomentRef.current : Math.round((videoRef.current?.currentTime ?? currentTime) * 1000)
  /** A change to the note in the composer (else this cut's new note). */
  function changeNote(change: Partial<NoteDraft>) {
    const key = composerKey ?? rootKey
    if (key) session.updateDraft(key, change, playheadNow())
  }
  function changeRootNote(change: Partial<NoteDraft>) {
    if (rootKey) session.updateDraft(rootKey, change, playheadNow())
  }
  const setSection = (next: DraftSection | null) => changeRootNote({ section: next })
  const setDrawing = (next: DraftDrawing | null) => changeRootNote({ drawing: next })
  const setPendingFiles = (files: File[]) => changeNote({ files, lostFiles: 0 })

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
  const compareTargetId = compareSides ? (compareTarget === "left" ? compareSides.leftId : compareSides.rightId) : null
  // The note's own cut, which a side's version picker may have left behind.
  const noteVersion = versions.find((v) => v.id === composerDraft?.versionId)
  // CO-05: why Compare is off, said under it (the button's old title= lines, in the same order).
  const compareOffReason = compareAvailable
    ? null
    : !canCompare
      ? "Version compare isn't on this plan."
      : "Needs a second version."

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
      // R6 (spec §3.7): "New version" names the output on screen, so a file with another name still becomes its next
      // version instead of a second output of the task.
      await uploadFileForTaskReview(file, { workspaceId, taskId, assetId: reviewAsset?.assetId ?? null }, setUploadProgress, {
        signal: controller.signal,
        onSessionReady: setUploadSessionId,
      })
      setReceipt({ fileName: file.name, totalBytes: file.size })
      await loadReviewAsset()
    } catch (err) {
      // A deliberate cancel (handleCancelUpload) already reset the UI itself —
      // surfacing it here too would flash an error for something the user asked for.
      if (!(err instanceof UploadAbortedError)) {
        setUploadError(describeTaskUploadError(err))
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

  const clientWantsChanges = task?.clientReview === "CHANGES"
  // Spec v2 §10: Start and Submit for review are the task header's guided buttons (TaskGuidedActions, shown on this page
  // too); here they only explain an empty decision area. Client asked for changes (portal → Revision): the fix is a new
  // upload first — its arrival clears the request, and then (VX-E08) the editor submits it like any other version.
  const guidedAction = guidedReviewAction({ status, isAssignee, canManage, ready: isReady, clientWantsChanges })
  // feedback-done: A2 → A3, or A4 → A3 to open another internal round.
  const canRequestChanges = isWorkspaceAdmin && (status === REVIEW_A2 || status === REVIEW_A4)
  // R5 / 1564: at Sent to client with its client link gone (expired, or revoked by hand), Approve & send re-sends — it
  // replaces the dead link. Known from Copy client link's answer; keyed to the task's version, so any change asks again.
  const linkProbeKey = task && reviewAsset ? `${task.id}:${task.version}:${reviewAsset.assetId}` : null
  const clientLinkGone = status === REVIEW_A5 && linkProbeKey !== null && goneLinkKey === linkProbeKey
  // Admins, or the assignee when the workspace allows it — the backend's own answer (ReviewSendPolicy), not a guess.
  const canApproveAndSend =
    !!reviewAsset?.callerCanSendToClient &&
    (status === REVIEW_A2 || status === REVIEW_A4 || status === REVIEW_A7 || clientLinkGone)
  const canConfirmFix = canManage && (status === REVIEW_A3 || status === REVIEW_A6)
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
  // R5: Approve & send vouches for the cut on screen (expectedVersionId); the server sends its head and answers 1565 when
  // that isn't it. With an older cut on screen the page doesn't send at all — it points to the latest version first.
  const sendTarget = approveSendTarget({
    viewVersionId: pinnedVersionId,
    readyVersionId,
    headVersionId: reviewAsset?.headVersionId,
  })
  const sendVersionId = reviewAsset ? sendTarget.versionId : null
  const sendingOlderCut = !!reviewAsset && sendTarget.olderOnScreen
  // The head's number — what the client receives.
  const sendVersionNumber = reviewAsset ? (reviewAsset.headVersionNumber ?? reviewAsset.versionNumber) : null

  // D11 / PLAN-REVIEW #12 — what is rendered, never wider than the can* above (those stay as they are). Request changes
  // and Confirm fix done are the version's own endpoints (markReviewFeedbackDone / confirmReviewFixDone take its asset):
  // with no version they would do nothing, so they aren't offered. A link-only task goes back through the stage menu,
  // and the next-step strip says so.
  // On Submitted for review / Internal feedback fixed / Client feedback fixed the decision acts on a finished cut — the one
  // on screen, else the head the server sends (sendTarget; the head is the newest READY version). With none finished yet
  // (the first upload still processing) the strip says the decision opens once it's ready, so the decisions wait for it
  // instead of sitting beside that line (Approve & send would only answer 1562 then).
  const decisionStatus = status === REVIEW_A2 || status === REVIEW_A4 || status === REVIEW_A7
  const decisionWaitsForCut = decisionStatus && !!reviewAsset && sendVersionId === null
  const showRequestChanges = canRequestChanges && !!reviewAsset && !decisionWaitsForCut
  const showConfirmFix = canConfirmFix && !!reviewAsset
  // The Confirm fix done dialog lives only while the button does: when the task moves on under it (another manager
  // confirmed, T3, a stage-menu move), it closes — never a confirmation of a step that's gone, nor one that pops back
  // up when the task returns to a fix round later. (Adjusted during render, as the version switch above.)
  if (confirmFixOpen && task && !showConfirmFix) setConfirmFixOpen(false)
  const showApproveAndSend = canApproveAndSend && !decisionWaitsForCut
  const showConfirmComplete = canConfirmComplete && !decisionWaitsForCut

  // At Sent to client, someone who may send asks once whether the client's link still works: copying only SHOWS a live
  // link (it never mints one), so a 1564 here just means "offer Approve & send again".
  const probeLink = status === REVIEW_A5 && !!reviewAsset?.callerCanSendToClient ? linkProbeKey : null
  const probeAssetId = reviewAsset?.assetId ?? null
  useEffect(() => {
    if (!probeLink || !probeAssetId) return
    let cancelled = false
    getReviewClientLink(probeAssetId).catch((err) => {
      if (!cancelled && apiErrorCode(err) === REVIEW_CLIENT_LINK_GONE) setGoneLinkKey(probeLink)
    })
    return () => {
      cancelled = true
    }
  }, [probeLink, probeAssetId])

  async function runAction(key: string, run: () => Promise<unknown>, failureMessage: string) {
    setActionLoading(key)
    setActionError(null)
    setStaleHead(null)
    try {
      await run()
      await loadTask()
    } catch (err) {
      setActionError(apiErrorMessage(err, failureMessage))
    } finally {
      setActionLoading(null)
    }
  }

  function requestChanges() {
    if (!reviewAsset) return
    runAction(
      "request-changes",
      () => markReviewFeedbackDone(reviewAsset.assetId),
      "Failed to request changes."
    )
  }

  async function approveAndSend() {
    // An older cut on screen: the confirmation offers the latest version instead (the server would answer 1565).
    if (!reviewAsset || sendingOlderCut) return
    const assetId = reviewAsset.assetId
    setActionLoading("approve-send")
    setActionError(null)
    setStaleHead(null)
    try {
      await approveAndSendToClient(assetId, sendVersionId)
      await loadTask()
      // Hand the sender the link (invited contacts get their own personal links by message). The task's productLink is
      // written by an after-commit step and may not be there yet — ask for the same client link directly instead.
      try {
        const { data } = await getReviewClientLink(assetId)
        setClientLink({ share: data, justSent: true })
      } catch {
        // The send itself succeeded; the link stays one click away behind "Client review link".
      }
    } catch (err) {
      const failure = approveSendFailure(err)
      if (failure.offerReload) setStaleHead(failure.message)
      else setActionError(failure.message)
      if (failure.reloadTask) void loadTask()
    } finally {
      setActionLoading(null)
    }
  }

  /** 1565 — show the new head (and the task as it is now) before anyone sends again. */
  function reloadAfterNewHead() {
    setStaleHead(null)
    session.closeComposer()
    setViewVersionId(null)
    void loadReviewAsset()
    void loadTask()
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
      const failure = clientLinkFailure(err)
      if (failure.linkGone && linkProbeKey) setGoneLinkKey(linkProbeKey)
      setActionError(failure.message)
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
      async () => {
        await confirmReviewFixDone(reviewAsset.assetId)
        // The server resolved the output's open notes on every version (TaskSyncServiceImpl.onReviewFixConfirmed, after
        // its commit, before it answered): read the threads and Open feedback again.
        setThreadsRevision((n) => n + 1)
        setFeedbackRevision((n) => n + 1)
      },
      "Failed to confirm the fix."
    )
  }

  // Who the link's dialog can say the client is: read each time it opens, for someone who may invite.
  const clientLinkOpen = clientLink !== null
  useEffect(() => {
    if (!clientLinkOpen || !isWorkspaceAdmin) return
    let cancelled = false
    getClientInvites(taskId)
      .then(({ data }) => {
        if (cancelled) return
        setClientLinkInvites(
          data
            .filter((invite) => invite.status !== "REVOKED")
            .map((invite) => ({ id: invite.id, name: invite.contactName, opened: invite.lastOpenedAt !== null }))
        )
      })
      .catch(() => {
        // The summary goes without its People row; the link itself is what the dialog is for.
        if (!cancelled) setClientLinkInvites(null)
      })
    return () => {
      cancelled = true
    }
  }, [clientLinkOpen, isWorkspaceAdmin, taskId])
  const headNumber = reviewAsset?.headVersionNumber ?? reviewAsset?.versionNumber ?? null
  const clientLinkVersion = headNumber !== null ? `V${headNumber} · latest` : null

  /* ---- comment filters ---- */

  function clearFilters() {
    setCommentFilter("all")
    setAudience("all")
    setCommentSearch("")
    setSearchOpen(false)
  }

  /** A note being opened is never left filtered away: the filters in its way step aside, and only those. */
  function revealNote(comment: ReviewCommentResponse) {
    const thread = allThreads.find((t) => t.root.id === comment.id) ?? { root: comment, replies: [], client: !comment.internal }
    const passes = (filters: ThreadFilters) => filterThreads([thread], filters, (c) => commentAuthor(c).name).length > 0
    if (!passes({ status: commentFilter })) setCommentFilter("all")
    if (!passes({ status: "all", audience })) setAudience("all")
    if (!passes({ status: "all", query: commentSearch })) {
      setCommentSearch("")
      setSearchOpen(false)
    }
  }

  /* ---- player controls ---- */

  function togglePlay() {
    // Playing puts the pen down — the strokes stay with their frame and still go out with the next comment.
    if (videoRef.current?.paused && drawing?.editing) setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
    togglePlayback()
  }

  /* ---- review tools ---- */

  function startComment() {
    const wasPlaying = !!videoRef.current && !videoRef.current.paused
    pause()
    setSidebarTab("comments")
    setCommentFilter((f) => (f === "resolved" ? "all" : f))
    if (compareOn && panelCollapsed) togglePanel()
    const versionId = compareOn ? compareTargetId : activeVersionId
    if (versionId) session.openComposer(versionId, null, wasPlaying)
    requestAnimationFrame(() => composerRef.current?.focus())
  }

  function startReply(commentId: string) {
    if (activeVersionId) session.openComposer(activeVersionId, commentId)
    requestAnimationFrame(() => composerRef.current?.focus())
  }

  /** The cursor is in the note: the moment holds still, and sending plays on if this is what stopped the video. */
  function holdForNote() {
    const video = videoRef.current
    if (!video || video.paused) return
    video.pause()
    changeNote({ autoPaused: true })
  }

  // Closing keeps the note (its range and drawing too) on its version: it comes back with the next Comment.
  function closeComposer() {
    session.closeComposer()
    setRecordToken(0)
    setComposerError(null)
  }

  /** Throws the note away, with a way back. */
  function discardNote() {
    const key = composerKey
    if (!key || !composerDraft) return
    const discarded = composerDraft
    session.removeDraft(key)
    setRecordToken(0)
    setComposerError(null)
    toast.add({
      type: "success",
      title: "Note discarded",
      actionProps: { children: "Undo", onClick: () => session.restoreDraft(key, discarded) },
    })
  }

  /**
   * Opening a note, from wherever: stop, its moment, its range and drawing. Never plays on by itself (R6 §5.1). A drawing
   * sits on its own frame, which on a range note can be inside the range rather than at its start.
   */
  function openNote(comment: ReviewCommentResponse) {
    const target = noteTargetOf(comment)
    pause()
    if (drawing?.editing) setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
    session.openNote(target)
    revealNote(comment)
    if (target.page !== null) setPdfPage(target.page)
    const at = target.frameMs ?? target.atMs
    if (at !== null) seekTo(at / 1000)
  }

  /** A click anywhere on a card opens its note. Its buttons keep their own jobs, and selecting its text stays selecting. */
  function openFromCard(event: React.MouseEvent, comment: ReviewCommentResponse) {
    if ((event.target as Element).closest("button, a, input, textarea, audio, [role=menuitem]")) return
    if (window.getSelection()?.toString()) return
    openNote(comment)
  }

  /** A note's avatar on the timeline opens it, and brings its card into view. */
  function pickMarker(marker: TimelineMarker) {
    const root = [...comments, ...clientComments].find((c) => c.id === marker.id)
    if (!root) return
    openNote(root)
    setSidebarTab("comments")
    requestAnimationFrame(() =>
      threadListRef.current
        ?.querySelector(`[data-thread-id="${marker.id}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    )
  }

  async function downloadVersion() {
    if (!activeVersionId) return
    setDownloading(true)
    try {
      const { data } = await getReviewVersionDownloadUrl(activeVersionId)
      startBrowserDownload(data.url)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't download this version",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setDownloading(false)
    }
  }

  async function copyTaskLink() {
    const url = new URL(window.location.href)
    url.searchParams.set("task", taskId)
    try {
      await navigator.clipboard.writeText(url.toString())
      toast.add({ type: "success", title: "Link copied", description: "Anyone on your team can open this task with it." })
    } catch {
      toast.add({ type: "error", title: "Couldn't copy the link" })
    }
  }

  /** Every note on this version, oldest moment first — for pasting into a brief or a chat. */
  function commentRows() {
    return [...threads.map((t) => ({ ...t, client: false })), ...clientThreads.map((t) => ({ ...t, client: true }))]
      .flatMap(({ root, replies, client }) => [root, ...replies].map((c) => ({ comment: c, client, reply: c !== root })))
      .map(({ comment, client, reply }) => ({
        at: comment.timecodeMs !== null ? formatClock(comment.timecodeMs / 1000) : comment.pageNumber != null ? `Page ${comment.pageNumber}` : "",
        author: commentAuthor(comment).name,
        audience: client ? "Client" : "Internal",
        status: comment.resolvedAt ? "Resolved" : "Open",
        reply,
        body: comment.body ?? (comment.attachments.length > 0 ? "[image]" : "[drawing]"),
        createdAt: comment.createdAt,
      }))
  }

  async function copyCommentsAsText() {
    const text = commentRows()
      .map((row) => `${row.reply ? "    ↳ " : ""}${row.at ? `[${row.at}] ` : ""}${row.author}: ${row.body}`)
      .join("\n")
    try {
      await navigator.clipboard.writeText(text)
      toast.add({ type: "success", title: "Comments copied" })
    } catch {
      toast.add({ type: "error", title: "Couldn't copy the comments" })
    }
  }

  function downloadCommentsCsv() {
    const quote = (value: string) => `"${value.replace(/"/g, '""')}"`
    const lines = [
      ["Timecode", "Author", "Visibility", "Status", "Reply", "Comment", "Created"].join(","),
      ...commentRows().map((row) =>
        [row.at, row.author, row.audience, row.status, row.reply ? "yes" : "", row.body, row.createdAt].map(quote).join(",")
      ),
    ]
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${(task?.title ?? "comments").replace(/[\\/:*?"<>|]+/g, " ").trim()} - comments.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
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
      setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
      return
    }
    startComment()
    const kept = rootDraft?.drawing ?? null
    if (isPdf) {
      // VX-E07: the drawing is pinned to the page it was started on.
      if (kept?.page) setPdfPage(kept.page)
      setDrawing(
        kept
          ? { ...kept, base: kept.shapes, redo: [], editing: true }
          : { atMs: 0, page: pdfPage, shapes: [], redo: [], base: [], editing: true }
      )
      return
    }
    if (kept) {
      seekTo(kept.atMs / 1000)
      setDrawing({ ...kept, base: kept.shapes, redo: [], editing: true })
    } else {
      setDrawing({ atMs: playheadNow(), shapes: [], redo: [], base: [], editing: true })
    }
  }

  /** R6: Cancel throws away this round of drawing — back to what was kept before (nothing, for a new drawing). */
  function cancelDrawing() {
    if (!drawing) return
    setDrawing(drawing.base.length > 0 ? { ...drawing, shapes: drawing.base, redo: [], editing: false } : null)
  }

  /** R6 (V12): the composer's Range chip — a 5-second range from the playhead, its two handles ready to drag. */
  function addRangeAtPlayhead() {
    const nowMs = playheadNow()
    const endMs = !compareOn && duration > 0 ? Math.round(duration * 1000) : nowMs + 5000
    const startMs = Math.max(0, Math.min(nowMs, endMs - 5000))
    setSection({ startMs, endMs: Math.min(startMs + 5000, endMs) })
  }

  /** The range dragged or nudged on the timeline: the note's range, with the frame it landed on in view. */
  function changeRange(next: TimeRange, previewMs: number) {
    setSection(isPointRange(next) ? null : { startMs: next.startMs, endMs: next.endMs })
    if (composerOpen) holdForNote()
    else startComment()
    if (compareOn) compareSeekRef.current?.(previewMs / 1000)
    else scrubTo(previewMs / 1000)
  }

  /** I: the range starts at the playhead. Once its end is known too, the note is ready to be written. */
  function markRangeStart() {
    const next = markIn(rootDraft?.section ?? null, playheadNow())
    setSection(next)
    if (next.endMs === null) return
    if (composerOpen) holdForNote()
    else startComment()
  }

  /** O: the range ends at the playhead. */
  function markRangeEnd() {
    setSection(markOut(rootDraft?.section ?? null, playheadNow()))
    if (composerOpen) holdForNote()
    else startComment()
  }

  /** Shift+I / Shift+O: an end of the range being marked, else of the one playing. */
  function goToRange(end: "startMs" | "endMs") {
    const range = section?.endMs != null ? { startMs: section.startMs, endMs: section.endMs } : playWindow
    if (range) userSeek(range[end] / 1000)
  }

  function stepFrames(frames: number) {
    pause()
    skip(frames * frameSeconds)
  }

  /**
   * Switching version. A note being written stays on its own version and waits there, listed in the versions menu, so
   * there's nothing to ask: coming back to that version brings it back.
   */
  function requestVersion(next: string | null) {
    closeComposer()
    setViewVersionId(next)
    const target = next ?? readyVersionId
    if (target && hasContent(session.state.drafts[draftKey(target)])) session.openComposer(target)
  }

  /** The side a note lands on. The note in hand moves with it, words, images and range, unless it's already there. */
  function changeCompareTarget(side: CompareSide) {
    setCompareTarget(side)
    if (!compareSides) return
    const nextId = side === "left" ? compareSides.leftId : compareSides.rightId
    if (!composerKey || !composerDraft || composerDraft.parentId || composerDraft.versionId === nextId) return
    const nextKey = draftKey(nextId)
    if (hasContent(session.state.drafts[nextKey])) {
      session.openComposer(nextId)
      return
    }
    session.removeDraft(composerKey)
    session.restoreDraft(nextKey, { ...composerDraft, versionId: nextId })
  }

  /** Leaves Compare for a note in the normal review, where it can be answered. */
  function openFromCompare(comment: ReviewCommentResponse) {
    setCompareOn(false)
    setCompareSides(null)
    setCompareEntry(null)
    const note = noteTargetOf(comment)
    session.openNote(note)
    revealNote(comment)
    const at = note.frameMs ?? note.atMs
    if (at !== null) seekWhenAttached(comment.versionId, at / 1000)
    requestVersion(comment.versionId === readyVersionId ? null : comment.versionId)
  }

  /** VX-E09 / R6: Compare remembers where it was opened from — the version on screen and the moment. */
  function openCompare() {
    if (!compareLeftId || !compareRightId) return
    pause()
    closeComposer()
    setCompareEntry({ versionId: activeVersionId, timeSec: currentTime })
    setCompareSides({ leftId: compareLeftId, rightId: compareRightId })
    setCompareRows([])
    setCompareTarget("right")
    setCompareOn(true)
  }

  /** Back to normal review on the version Compare was opened from, at the shared playhead (within that version). */
  function closeCompare(timeSec: number) {
    const entry = compareEntry
    setCompareOn(false)
    setCompareSides(null)
    setCompareEntry(null)
    // The note stays on its side, in its draft: the page goes back to where Compare was opened from.
    closeComposer()
    if (!entry) return
    setViewVersionId(entry.versionId && entry.versionId !== readyVersionId ? entry.versionId : null)
    const entryVersion = versions.find((v) => v.id === entry.versionId)
    const maxSec = entryVersion?.durationMs != null ? entryVersion.durationMs / 1000 : timeSec
    const target = entry.versionId ?? readyVersionId
    if (target) seekWhenAttached(target, Math.min(Math.max(timeSec, 0), maxSec))
  }

  function togglePanel() {
    const next = !panelCollapsed
    setPanelCollapsed(next)
    rememberPanelCollapsed(next)
  }

  // Frame.io's keys where a browser can do the same. J stays 5 seconds back: video doesn't play backwards reliably here.
  const openNoteHere = session.state.focus?.versionId === activeVersionId ? session.state.focus : null
  const noteKeys: Record<string, () => void> = {
    c: startComment,
    d: toggleDraw,
    p: toggleDraw,
    ...(openNoteHere && { "shift+r": () => startReply(openNoteHere.commentId) }),
    ...(drawing?.editing && {
      "mod+z": () => setDrawing({ ...drawing, ...undoShape(drawing) }),
      "mod+shift+z": () => setDrawing({ ...drawing, ...redoShape(drawing) }),
    }),
  }
  useReviewShortcuts({
    keys: isPdf
      ? noteKeys
      : playerKey
        ? {
            ...noteKeys,
            " ": togglePlay,
            k: togglePlay,
            l: () => (videoRef.current?.paused ? togglePlay() : doubleSpeed()),
            j: () => skip(-5),
            arrowleft: () => stepFrames(-1),
            arrowright: () => stepFrames(1),
            "shift+arrowleft": () => stepFrames(-10),
            "shift+arrowright": () => stepFrames(10),
            s: toggleSection,
            i: markRangeStart,
            o: markRangeEnd,
            "shift+i": () => goToRange("startMs"),
            "shift+o": () => goToRange("endMs"),
            m: toggleMute,
            f: () => toggleFullscreen(stageColumnRef.current),
            "0": () => userSeek(0),
            "?": () => setShortcutsOpen(true),
          }
        : {},
    // One step back at a time: the pen, the note, the range playing, the open note. Nothing left: Escape closes the task view.
    onEscape: () => {
      if (drawing?.editing) cancelDrawing()
      else if (composerKey) closeComposer()
      else if (playWindow) session.closeWindow()
      else if (session.state.focus) session.clearFocus()
      else return false
      return true
    },
  })

  const threads = buildThreads(comments)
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
  const clientThreads = buildThreads(clientComments)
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
  // Spec v2 §14: the same read carries the task's status-history rows of this cut (v2 fields), re-read when the task moves.
  const taskHistoryKey = task ? `${task.version}#${task.status}` : null
  const history = useReviewHistory(reviewAsset?.assetId ?? null, taskHistoryKey)
  const historyTaskRows = useMemo(() => taskStatusRows(history.entries), [history.entries])
  // T2: the server's reopen time for the task (TaskReviewAssetResponse.reopensAt); re-read the clock once it passes.
  const reopensAt = reviewAsset?.reopensAt ?? null
  const reopenNow = useNowAt(reopensAt)
  const historyNameOf = useCallback(
    (userId: string | null) => {
      if (!userId) return null
      const member = members.find((m) => m.userId === userId)
      return member ? memberDisplayName(member) : null
    },
    [members]
  )
  const standingApproval = standingApprovalAt(history.entries)

  const hasDrawing = !!drawing && drawing.shapes.length > 0
  const activeCommentId = session.state.focus?.commentId ?? null
  // What's on the picture is read from the note and the playhead, never switched on and off. A new note starts clean,
  // so an open note's drawing steps aside for it; a reply is about that very note, so it stays.
  const drawingFrameMs = frameTolerance(frameSeconds * 1000)
  const focusShapes = composerOpen
    ? null
    : focusedDrawing(session.state.focus, {
        versionId: activeVersionId,
        playheadMs,
        frameMs: drawingFrameMs,
        paused: !playing,
        page: isPdf ? pdfPage : undefined,
      })
  const draftOnFrame = draftDrawingShown(drawing, { playheadMs, toleranceMs: drawingFrameMs, paused: !playing })
  const overlayShapes = draftOnFrame ? drawing!.shapes : focusShapes
  // VX-E14: the nearest earlier version that has feedback, for a new version that starts without any.
  const previousWithNotes = activeVersion
    ? ([...versions]
        .filter((v) => v.versionNumber < activeVersion.versionNumber && v.pipelineStatus === "READY" && (v.commentCount ?? 0) > 0)
        .sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null)
    : null
  // VX-E07: open notes pinned to the PDF page on screen, and their drawings — shown on the page, where they were made.
  const pdfPageRoots = isPdf ? threads.map(({ root }) => root).filter((r) => r.pageNumber === pdfPage && !r.resolvedAt) : []
  const pdfPageNoteCount = pdfPageRoots.length
  const pdfPageShapes = pdfPageRoots.flatMap((r) => parseDrawing(r.annotation)?.items ?? [])

  async function submitComment() {
    const body = draft.trim()
    const key = composerKey
    const note = composerDraft
    if (!key || !note || (!body && pendingFiles.length === 0 && !hasDrawing) || !workspaceId || posting) return
    if (drawing && drawingTooLarge(drawing.shapes)) {
      setComposerError("That drawing is too detailed to save — undo a few shapes.")
      return
    }
    setComposerError(null)
    setPosting(true)
    try {
      // Images go straight to storage first; the comment then claims them.
      const attachments = await uploadMissing(pendingFiles, uploadedRef.current, (file) =>
        uploadCommentAttachment(workspaceId, file)
      )
      // Root comments carry where they point: a section's range, else the drawing's frame, else the pinned playhead.
      const isRoot = replyTo === null
      // R6 (V12): the range never ends past this version (the server refuses that: 1295); equal handles are a point.
      const versionEndMs = versions.find((v) => v.id === note.versionId)?.durationMs ?? null
      const clamp = (ms: number) => (versionEndMs != null ? Math.min(ms, versionEndMs) : ms)
      const sectionRange =
        isRoot && section?.endMs != null ? { startMs: clamp(section.startMs), endMs: clamp(section.endMs) } : null
      const ranged = sectionRange && !isPointRange(sectionRange) ? sectionRange : null
      const sectionPoint = sectionRange && isPointRange(sectionRange) ? sectionRange.startMs : null
      // VX-E07: a PDF comment points at a page (the drawing's, else the one on screen when pinned), never a timecode.
      const pageNumber = !isRoot || !isPdf ? undefined : hasDrawing ? drawing!.page : attachTimestamp ? pdfPage : undefined
      const timecodeMs = !isRoot || isPdf
        ? undefined
        : ranged
          ? ranged.startMs
          : sectionPoint !== null
            ? sectionPoint
            : hasDrawing
            ? drawing!.atMs
            : note.general
              ? undefined
              : anchorOf(note, playheadNow())
      // A range's moment is its start; the drawing keeps its own frame, which can be anywhere inside it.
      const drawnAtMs = ranged && !isPdf ? drawing?.atMs : undefined
      const res = await createReviewComment(note.versionId, {
        body: body || undefined,
        parentId: replyTo ?? undefined,
        timecodeMs,
        durationMs: ranged && !isPdf ? ranged.endMs - ranged.startMs : undefined,
        pageNumber,
        annotation: isRoot && hasDrawing ? toAnnotation(drawing!.shapes, drawnAtMs) : undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
      })
      // A reply inherits its parent's visibility, so answering a client comment lands in the client list. Only a list
      // still showing that version takes it: the page may have moved on while this was being sent.
      const add = (read: CommentsRead) =>
        read.versionId === res.data.versionId ? { ...read, list: [...read.list, res.data] } : read
      if (res.data.internal) setTeamRead(add)
      else setClientRead(add)
      session.removeDraft(key)
      setRecordToken(0)
      uploadedRef.current.clear()
      const posted = res.data.parentId ? [...comments, ...clientComments].find((c) => c.id === res.data.parentId) : res.data
      if (posted) session.openNote(noteTargetOf(posted), true)
      setFeedbackRevision((n) => n + 1)
      if (note.autoPaused) void videoRef.current?.play()
    } catch (err) {
      setComposerError(err instanceof TypeError ? COMMENT_NOT_SENT : reviewCommentErrorMessage(err, "Failed to post comment."))
    } finally {
      setPosting(false)
    }
  }

  /** A recorded voice note joins the note's attachments, under the same count and size rules as an image. */
  function addVoiceNote(file: File) {
    const problem = commentAttachmentProblem(file)
    if (problem) {
      setComposerError(problem)
      return
    }
    if (pendingFiles.length >= COMMENT_ATTACHMENT_MAX_COUNT) {
      setComposerError(`You can attach up to ${COMMENT_ATTACHMENT_MAX_COUNT} files to one comment.`)
      return
    }
    setPendingFiles([...pendingFiles, file])
    setComposerError(null)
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
    const apply = (read: CommentsRead) => ({ ...read, list: read.list.map((c) => (c.id === commentId ? change(c) : c)) })
    setTeamRead(apply)
    setClientRead(apply)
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
            setFeedbackRevision((n) => n + 1)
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
            // Deleting a top-level comment takes its replies with it, and any reply still being written to it.
            const drop = (read: CommentsRead) => ({
              ...read,
              list: read.list.filter((c) => c.id !== comment.id && c.parentId !== comment.id),
            })
            setTeamRead(drop)
            setClientRead(drop)
            setConfirmDeleteId(null)
            session.removeDraft(draftKey(comment.versionId, comment.id))
            setFeedbackRevision((n) => n + 1)
          },
          "Couldn't delete the comment"
        ),
      onToggleResolved: () => setResolved(comment, !comment.resolvedAt),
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

  /** Resolving takes a note off an Open list, so it comes with a way back. */
  function setResolved(comment: ReviewCommentResponse, resolved: boolean) {
    void runCommentAction(
      comment.id,
      async () => {
        const { data } = resolved ? await resolveReviewComment(comment.id) : await reopenReviewComment(comment.id)
        updateComment(comment.id, () => data)
        // Open feedback lists open notes only: read it again the next time it shows.
        setFeedbackRevision((n) => n + 1)
        if (resolved) {
          toast.add({
            type: "success",
            title: "Note resolved",
            actionProps: { children: "Undo", onClick: () => setResolved(comment, false) },
          })
        }
      },
      resolved ? "Couldn't resolve the comment" : "Couldn't reopen the comment"
    )
  }

  const replyTarget = replyTo ? [...comments, ...clientComments].find((c) => c.id === replyTo) : null

  /* ---- Open feedback (PLAN WP2.A): every open note on every live version of this output, in the review panel ----
   * The portal note comes first, only while the client's request is open and dated (currentPortalNote, PLAN-REVIEW #3).
   * The list covers the output on screen: Confirm fix done resolves that output's notes (resolveAllOpenRootCommentsOfAsset
   * takes its asset), and a click can switch to any of its versions here. */
  const portalNoteBody = task ? currentPortalNote(task) : null
  const portalNote = portalNoteBody && task?.clientReviewedAt ? { body: portalNoteBody, at: task.clientReviewedAt } : null
  const reviewAssetId = reviewAsset?.assetId ?? null
  const openFeedbackOffered = !!reviewAsset || !!portalNote
  // CO-13: in a fix round with T3 known off the cut doesn't move the task, so the assignee's strip and lime depend on
  // whether the fix is up — the fact Confirm fix done's dialog reads from the open notes per live version. Only then is
  // the list read without being shown (one output's versions and their notes).
  // At Client requested changes only with no client mark (as nextStep reads it): while the client holds one, a cut that
  // finished since would already have moved the task (V7), so a newer head there is the cut the client saw.
  const needsFixFact =
    (status === REVIEW_A3 || (status === REVIEW_A6 && task?.clientReview === null)) &&
    showConfirmFix &&
    isAssignee &&
    reviewRules?.autoSubmitRevisedVersions === false
  const sidebarTab: PanelTab =
    chosenTab === "openFeedback" && !openFeedbackOffered
      ? reviewAsset === null
        ? "instructions"
        : "comments"
      : (chosenTab ?? (reviewAsset === null ? "instructions" : "comments"))
  const feedbackShown = sidebarTab === "openFeedback"
  // Loads only while the list shows, or while Confirm fix done counts what it resolves (PLAN-REVIEW #23). Read again
  // once the notes may have moved on: a note changed on this page, a new version, a status the server moved (T3).
  const openFeedback = useOpenFeedback({
    assetIds: reviewAssetId ? [reviewAssetId] : [],
    enabled: feedbackShown || confirmFixOpen || needsFixFact,
    refreshKey: `${feedbackRevision}|${reviewAsset?.versionId ?? ""}|${reviewAsset?.pipelineStatus ?? ""}|${status ?? ""}`,
    // B2: the client's portal notes come with it (null on a server before V101: the task's own note shows instead).
    taskId,
  })
  // B2: every stored portal note, with the version the portal showed ("V2 · Current" when it's the head on screen).
  const portalNotes = openFeedback.clientNotes
    ? portalNotesFrom(
        openFeedback.clientNotes,
        reviewAsset ? { assetId: reviewAsset.assetId, versionId: reviewAsset.headVersionId ?? reviewAsset.versionId } : null
      )
    : null
  // "Client messages are in Chat" — where this view has a Chat to open and the task belongs to a brand (a client can
  // only write on a brand's task: the portal's ClientCommentServiceImpl.postComment writes to the task's thread, which
  // is the Chat). Its unread count is the Chat's: getCommentUnreadCounts counts every live message of that thread, the
  // portal client's included, so the list labels it as Chat's, team and client together.
  const openChatForClient = onOpenChat && task?.clientId != null ? onOpenChat : undefined
  const hasChat = !!openChatForClient
  const chatWorkspaceId = task?.workspaceId ?? workspaceId
  useEffect(() => {
    if (!feedbackShown || !hasChat || !chatWorkspaceId) return
    let cancelled = false
    getCommentUnreadCounts(chatWorkspaceId, [taskId])
      .then(({ data }) => {
        if (!cancelled) setChatUnread(typeof data?.[taskId] === "number" ? data[taskId] : null)
      })
      .catch(() => {
        // No count is shown rather than a wrong one; the link still opens Chat.
        if (!cancelled) setChatUnread(null)
      })
    return () => {
      cancelled = true
    }
  }, [feedbackShown, hasChat, chatWorkspaceId, taskId])

  /** The client banner's "See open feedback": the list in the panel (shown if hidden), its title focused. */
  function showOpenFeedback() {
    setSidebarTab("openFeedback")
    if (panelCollapsed) {
      setPanelCollapsed(false)
      rememberPanelCollapsed(false)
    }
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-slot="open-feedback"] h3')?.focus())
  }

  /** A note picked in Open feedback: its version, at its moment (or page), paused there — the list stays open. */
  function selectOpenNote(versionId: string, timecodeMs: number | null, target: OpenFeedbackTarget) {
    const wasComparing = compareOn
    if (wasComparing) {
      setCompareOn(false)
      setCompareSides(null)
      setCompareEntry(null)
    }
    const comment = openFeedback.notes.find((n) => n.comment.id === target.commentId)?.comment
    if (comment && versionId === activeVersionId && !wasComparing) {
      openNote(comment)
      return
    }
    // Another version (or the player coming back from Compare): its moment once that version's stream is attached.
    pause()
    if (target.page != null) setPdfPage(target.page)
    if (comment) {
      const note = noteTargetOf(comment)
      session.openNote(note)
      revealNote(comment)
      const at = note.frameMs ?? note.atMs
      if (at !== null) seekWhenAttached(versionId, at / 1000)
    } else if (timecodeMs !== null) {
      seekWhenAttached(versionId, timecodeMs / 1000)
    }
    requestVersion(versionId === readyVersionId ? null : versionId)
  }

  // Confirm fix done's counts: the open notes per ready live version of this output (the hook skips versions that
  // aren't READY — a note needs a ready cut — and trashed versions aren't returned at all).
  const confirmFixCounts: ConfirmFixCount[] = openFeedback.counts
    .filter((c) => c.assetId === reviewAssetId)
    .map((c) => ({ key: c.versionId, label: `V${c.versionNumber}`, order: c.versionNumber, open: c.open }))
  // The newest live version that didn't fail, a processing one included: a fix still processing is a fix uploaded.
  const liveNumbers = [
    ...versions.filter((v) => v.pipelineStatus !== "FAILED").map((v) => v.versionNumber),
    ...(reviewAsset && reviewAsset.pipelineStatus !== "FAILED" ? [reviewAsset.versionNumber] : []),
  ]
  const newestLiveVersionNumber = liveNumbers.length > 0 ? Math.max(...liveNumbers) : null
  // CO-13: the fix is up once a FINISHED version is newer than the newest one holding open notes (fixUploadedFrom). A
  // fix still processing isn't one yet for the strip: it says the version is processing until it's ready.
  const readyNumbers = [
    ...versions.filter((v) => v.pipelineStatus === "READY").map((v) => v.versionNumber),
    ...(reviewAsset?.pipelineStatus === "READY" ? [reviewAsset.versionNumber] : []),
    ...(typeof reviewAsset?.headVersionNumber === "number" ? [reviewAsset.headVersionNumber] : []),
  ]
  const fixUploaded =
    needsFixFact && openFeedback.loaded && openFeedback.complete
      ? fixUploadedFrom(confirmFixCounts, readyNumbers.length > 0 ? Math.max(...readyNumbers) : null) === true
      : false

  const { byId: clientsById, foldersByClient } = useClientTree()
  const clientName = task?.clientId != null ? clientsById.get(task.clientId)?.name ?? null : null
  // The page's "Brand › Project" (a campaign under its brand), else the brand alone, else the name the task carries.
  const place = task ? taskPlace(clientsById, foldersByClient, task.clientId, null) : null
  const placeText = place?.brand
    ? place.project
      ? `${place.brand.name} › ${place.project.name}`
      : place.brand.name
    : clientName
  // D13: a person the server marks removed keeps their name (the server's) with the marker; the roster isn't asked for
  // them, so they are never named as the one to act either.
  const removedAssignee = removedPerson(task, "assignee")
  const removedManager = removedPerson(task, "manager")
  const assigneeMember =
    task?.assigneeId && !removedAssignee ? members.find((m) => m.userId === task.assigneeId) : undefined

  // Timeliner keeps one list: the team's notes (locked — the client never sees them) and the client's, together.
  const allThreads = [
    ...threads.map((t) => ({ ...t, client: false })),
    ...clientThreads.map((t) => ({ ...t, client: true })),
  ]
  const authorNameOf = (c: ReviewCommentResponse) => commentAuthor(c).name
  const query = commentSearch.trim()
  // All / Open / Resolved count what picking them would show, so they read everything but the status itself.
  const facetThreads = filterThreads(allThreads, { status: "all", audience, query }, authorNameOf)
  const openCount = facetThreads.filter((t) => t.root.resolvedAt === null).length
  const resolvedCount = facetThreads.length - openCount
  const allOpenCount = allThreads.filter((t) => t.root.resolvedAt === null).length
  const teamOpenCount = threads.filter((t) => t.root.resolvedAt === null).length
  const visibleThreads = filterThreads(allThreads, { status: commentFilter, audience, query }, authorNameOf).sort((a, b) => {
    if (commentSort === "newest") return b.root.createdAt.localeCompare(a.root.createdAt)
    if (commentSort === "oldest") return a.root.createdAt.localeCompare(b.root.createdAt)
    const at = (c: ReviewCommentResponse) => c.timecodeMs ?? (c.pageNumber != null ? c.pageNumber * 1e9 : Number.POSITIVE_INFINITY)
    return at(a.root) - at(b.root) || a.root.createdAt.localeCompare(b.root.createdAt)
  })
  const filtersOn = commentFilter !== "all" || audience !== "all" || query !== ""
  // A note on the version in view that the filters are keeping off the list. Client comments with an audience of Client
  // and none yet isn't "no match": that case has its own empty state.
  const openNoteHidden =
    !!activeCommentId &&
    allThreads.some((t) => t.root.id === activeCommentId) &&
    !visibleThreads.some((t) => t.root.id === activeCommentId)
  const noMatch = visibleThreads.length === 0 && allThreads.length > 0 && !(audience === "client" && clientThreads.length === 0)
  // Earlier and later versions' notes stay where they were written, and within reach ("V1's notes" is what a team asks).
  const notesElsewhere = activeVersion
    ? versions.filter((v) => v.id !== activeVersion.id && v.pipelineStatus === "READY" && (v.commentCount ?? 0) > 0)
    : []
  const notesElsewhereCount = notesElsewhere.reduce((sum, v) => sum + (v.commentCount ?? 0), 0)
  const nearestWithNotes = [...notesElsewhere].sort(
    (a, b) =>
      Math.abs(a.versionNumber - (activeVersion?.versionNumber ?? 0)) - Math.abs(b.versionNumber - (activeVersion?.versionNumber ?? 0))
  )[0]
  // VX-R12: the first note written after the cut was approved. Saving a comment doesn't reopen anything, and the
  // thread is the one place that could suggest otherwise — so it says which side of the decision each note is on.
  const firstThreadAfterApproval = standingApproval
    ? (visibleThreads.find((t) => Date.parse(t.root.createdAt) > Date.parse(standingApproval))?.root.id ?? null)
    : null

  // Each note's author under the moment it is about.
  function markerOf(root: ReviewCommentResponse, client: boolean): TimelineMarker {
    const author = commentAuthor(root)
    return {
      id: root.id,
      atMs: root.timecodeMs as number,
      durationMs: root.durationMs ?? null,
      title: `${author.name}: ${root.body ?? (root.attachments.length > 0 ? "Image" : "Drawing")}`,
      authorName: author.name,
      avatarUrl: author.avatarUrl,
      resolved: root.resolvedAt !== null,
      client,
    }
  }
  const markers: TimelineMarker[] = isPdf
    ? []
    : visibleThreads.filter((t) => t.root.timecodeMs !== null).map(({ root, client }) => markerOf(root, client))
  // While comparing, the timeline carries the notes of the side a new one would join.
  const compareMarkers = compareRows
    .filter(({ comment }) => comment.parentId === null && comment.versionId === compareTargetId && comment.timecodeMs !== null)
    .map(({ comment, client }) => markerOf(comment, client))
  const compareLockedReason =
    composerOpen && (drawing?.shapes.length ?? 0) > 0
      ? `This note's drawing belongs to V${noteVersion?.versionNumber}: finish it there, or take the drawing off to move it.`
      : null

  // PLAN-REVIEW #12: from the buttons actually rendered, so an empty decision area is never a group of nothing.
  const hasDecision = showRequestChanges || showConfirmFix || showApproveAndSend || showConfirmComplete

  /* ---- next step (PLAN WP1.D): one state line, its explanation behind the strip's (?) ----
   * VX-R12: what you may do here is role AND status together, never one admin flag. The strip says whose move it is
   * and what that move is, from lib/next-step.ts — the notes that used to sit in title= on the decision group and the
   * stage menu (emptyDecisionNote, sendIsWithAnAdmin, the link-gone / older-cut / "resolving isn't approving" lines)
   * moved there, split into a state line and its (?), with "a manager" for "an admin". Every permission fact is an
   * input from data the page already has: callerCanSendToClient, the board role, the assignee and Manager links. */
  const managerMember = task?.managerId && !removedManager ? members.find((m) => m.userId === task.managerId) : undefined
  const turnNames = {
    assignee: assigneeMember ? memberDisplayName(assigneeMember) : null,
    manager: managerMember ? memberDisplayName(managerMember) : null,
  }
  const turnInput: TurnInput | null = task
    ? {
        status: task.status,
        assigneeId: task.assigneeId,
        managerId: task.managerId ?? null,
        isArchived: task.isArchived,
        clientReview: task.clientReview,
        settings: reviewRules,
        // The server's answer for this viewer once a version exists. Before that, a board manager always may
        // (ReviewSendPolicy.ADMIN) — words only: the chip's "with you", never a button.
        callerCanSendToClient: reviewAsset ? reviewAsset.callerCanSendToClient : isWorkspaceAdmin ? true : undefined,
      }
    : null
  // The cut on screen finished processing: a picked older cut, else the latest upload.
  const onScreenReady = pinnedVersionId !== null ? activeVersion?.pipelineStatus === "READY" : isReady
  // "Ready" as the strip means it: on a decision status, that the cut the decision acts on is finished (it waits above
  // otherwise); elsewhere, the cut on screen.
  const stepReady = decisionStatus ? !decisionWaitsForCut : onScreenReady
  // A failed upload isn't "still processing": with no finished cut to speak of, the stage's failure notice speaks alone.
  const cutFailed = reviewAsset?.pipelineStatus === "FAILED" && !stepReady
  // PLAN WP2.A / #17: with C1 known to be off, a finished cut leaves In progress / Revision where it is, so the
  // assignee's line names the submit (the header's Submit for review is the button). Null: the general step stands.
  const afterUploadStep =
    task && currentUser && !cutFailed
      ? submitAfterUploadStep({
          status,
          isAssignee,
          guidedAction,
          moveToReviewWhenReady: reviewRules?.moveToReviewWhenReady,
          versionNumber: sendVersionNumber,
          ready: isReady,
        })
      : null
  // Unknown means nothing extra (PLAN §2.3): no line until the task, its version answer and the viewer are known.
  const step = afterUploadStep
    ? afterUploadStep
    : task && turnInput && reviewAsset !== undefined && currentUser && !cutFailed
      ? nextStep({
          ...turnInput,
          kind: task.kind,
          viewer: { userId: currentUser.id, isBoardManager: isWorkspaceAdmin },
          names: turnNames,
          hasVersion: !!reviewAsset,
          versionNumber: sendVersionNumber,
          ready: stepReady,
          clientLinkGone,
          sendingOlderCut,
          guidedAction,
          fixUploaded,
        })
      : null
  const turn = turnInput ? turnLabel(whoseTurn(turnInput), { userId: currentUser?.id ?? null }, turnNames) : null
  // D11: a task waiting for review with no version shows the link saved on it, neutrally (WP0.2 rule, WP0.3 row).
  const showDeliveryLink =
    !!task &&
    reviewAsset !== undefined &&
    deliveryLinkShown({ status, hasVersion: !!reviewAsset, productLink: task.productLink })
  // B4r: the same row named by who saved the link ("Submitted link" for the editor's own submission), and the note of
  // the latest submission while the task waits for a decision. A server before V101 sends neither field: D11's row as is.
  const submitNote: SubmissionNoteView | null =
    task && submitNoteShown({ status, isArchived: task.isArchived, submitNote: task.submitNote })
      ? {
          body: task.submitNote!.trim(),
          by: (() => {
            const id = task.submitNoteById
            if (!id) return null
            if (currentUser && id === currentUser.id) return "You"
            const member = members.find((m) => m.userId === id)
            return member ? memberDisplayName(member) : null
          })(),
          on: task.submitNoteAt && !Number.isNaN(new Date(task.submitNoteAt).getTime()) ? formatDateLabel(task.submitNoteAt) : null,
        }
      : null
  const submissionKnown = task?.productLinkSource !== undefined || submitNote !== null
  // The one lime button of the view (PLAN §2.5, lib/next-step.ts limeAction). The header's Start / Submit for review
  // (TaskGuidedActions, the same guidedActionsFor) count too, so a decision here is never lime beside them.
  const headerGuided = guidedActionsFor(task, { userId: currentUser?.id ?? null, isAdmin: isWorkspaceAdmin })
  const lime = limeAction({
    status,
    isAssignee,
    // CO-13: once the fix is up and finished (the strip says "press Confirm fix done"), the lime leaves Upload for it.
    fixUploaded: fixUploaded && stepReady,
    offered: {
      start: headerGuided.start,
      submit: headerGuided.submit,
      approveSend: showApproveAndSend,
      markComplete: showConfirmComplete,
      upload: canUpload,
      confirmFix: showConfirmFix,
    },
  })
  const composerPlaceholder = replyTarget
    ? "Write a reply..."
    : section?.endMs != null
      ? `Add a comment on ${formatRangeLabel({ startMs: section.startMs, endMs: section.endMs })}...`
      : isPdf
        ? `Add a comment on page ${pdfPage}...`
        : "Add a comment..."
  const composerAtMs = composerDraft ? anchorOf(composerDraft, playheadMs) : playheadMs
  const composerAnchor =
    section?.endMs != null
      ? formatRangeLabel({ startMs: section.startMs, endMs: section.endMs })
      : isPdf
        ? `Page ${hasDrawing ? (drawing!.page ?? pdfPage) : pdfPage}`
        : formatClock((hasDrawing ? drawing!.atMs : composerAtMs) / 1000)
  // A moment past the end of the note's cut isn't a moment of that cut: the server would refuse it.
  const pastCompareEnd = compareOn && composerOpen && noteVersion?.durationMs != null && composerAtMs > noteVersion.durationMs
  const canSend = !posting && !pastCompareEnd && (!!draft.trim() || pendingFiles.length > 0 || (hasDrawing && !replyTarget))

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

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
        selfApprovalBlocked={selfApprovalBlocked(isAssignee, reviewAsset.callerCanSendToClient)}
      />
    ) : null
  const draftVersionIds = new Set(Object.values(session.state.drafts).filter(hasContent).map((d) => d.versionId))
  // Timeliner's "V1" badge: the versions, newest first — and Velox's per-cut tools under them.
  const versionControl = reviewAsset ? (
    <ReviewVersionsPopover
      versions={versions}
      currentNumber={reviewAsset.versionNumber}
      value={activeVersionId ?? reviewAsset.versionId}
      onChange={(id) => requestVersion(id === readyVersionId ? null : id)}
      uploaderName={historyNameOf}
      draftVersionIds={draftVersionIds}
      footer={
        assetStatusControl || !isPdf ? (
          <>
            {assetStatusControl && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-muted-foreground">Cut status</span>
                {assetStatusControl}
              </div>
            )}
            {!isPdf && (
              <div className="flex flex-col gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 self-start"
                  disabled={!compareAvailable}
                  aria-describedby={compareOffReason ? compareReasonId : undefined}
                  onClick={openCompare}
                >
                  <Columns2 className="size-3.5" />
                  Compare versions
                </Button>
                {/* CO-05: why it's off, as text — a disabled button never shows a title=. */}
                {compareOffReason && (
                  <p id={compareReasonId} className="text-xs text-muted-foreground">
                    {compareOffReason}
                  </p>
                )}
              </div>
            )}
          </>
        ) : null
      }
    />
  ) : null
  const thumbVersion = activeVersion ?? versions.find((v) => v.current)
  const thumbnail =
    thumbVersion?.playbackId && thumbVersion.thumbnailToken ? (
      // eslint-disable-next-line @next/next/no-img-element -- a signed Mux poster
      <img
        src={muxThumbnailUrl(thumbVersion.playbackId, thumbVersion.thumbnailToken)}
        alt=""
        className="size-8 shrink-0 rounded-md bg-muted object-cover"
      />
    ) : null
  // Default size; lime only for the assignee's fix round (limeAction "upload"), outline otherwise.
  const uploadButton = canUpload ? (
    // The backend decides whether a new cut is allowed now (assignee only, review state) — this only offers it.
    <Button variant={lime === "upload" ? "default" : "outline"} onClick={pickUploadFile}>
      {reviewAsset ? <Plus aria-hidden="true" /> : <Upload aria-hidden="true" />}
      {reviewAsset ? "New Version" : "Upload file"}
    </Button>
  ) : null
  // The decision for the whole cut — separate from resolving single notes, and next to the stage it moves. Default size;
  // Approve & send (or Mark complete when it isn't offered) is the lime one; Request changes never is, and Confirm fix
  // done only once the assignee's fix is up (CO-13). What the decision means is in the next-step strip, never in a
  // title= on this group.
  const decisionButtons = hasDecision ? (
    <div role="group" aria-label="Review decision" className="flex items-center gap-1.5">
      {showRequestChanges && (
        <Button variant="outline" disabled={actionLoading !== null} onClick={() => setConfirmDecision("request-changes")}>
          {actionLoading === "request-changes" && <Loader2 className="animate-spin" aria-hidden="true" />}
          Request changes
        </Button>
      )}
      {showConfirmFix && (
        // PLAN-REVIEW #7: asks once, with the open notes it resolves per live version (ConfirmFixDialog), read afresh
        // as it opens — someone may have resolved or added notes since the list was last read.
        <Button
          variant={lime === "confirm-fix" ? "default" : "outline"}
          disabled={actionLoading !== null}
          onClick={() => {
            openFeedback.reload()
            setConfirmFixOpen(true)
          }}
        >
          {actionLoading === "confirm-fix" && <Loader2 className="animate-spin" aria-hidden="true" />}
          Confirm fix done
        </Button>
      )}
      {showApproveAndSend && (
        <Button
          variant={lime === "approve-send" ? "default" : "outline"}
          disabled={actionLoading !== null}
          onClick={() => setConfirmDecision("approve-send")}
        >
          {actionLoading === "approve-send" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
          Approve &amp; send
        </Button>
      )}
      {showConfirmComplete && (
        <Button
          variant={lime === "mark-complete" ? "default" : "outline"}
          disabled={actionLoading !== null}
          onClick={confirmComplete}
        >
          {actionLoading === "confirm-complete" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
          Mark complete
        </Button>
      )}
    </div>
  ) : null
  // CO-04: on the page the stage menu takes the status chip's place for a board manager, so it carries the same turn
  // (the overlay's header gives it the turn through TaskTurnContext). canEdit is unchanged.
  const stageSelect = task ? (
    <TaskStageSelect
      task={task}
      canEdit={isWorkspaceAdmin}
      onChanged={() => void loadTask()}
      {...(overlay ? {} : { turn })}
    />
  ) : null
  // Under the header (overlay) or the title (page): the state line, and D11's link while there's no version.
  const nextStepArea = step ? (
    <div className="flex flex-col gap-2">
      <NextStepStrip line={step.line} help={step.help} />
      {task &&
        (submissionKnown ? (
          <SubmissionCard
            link={showDeliveryLink ? task.productLink : null}
            linkLabel={productLinkLabel(task.productLinkSource)}
            note={submitNote}
          />
        ) : (
          showDeliveryLink && <DeliveryLink url={task.productLink} />
        ))}
    </div>
  ) : null
  // CO-05: offered once a version on screen is processed (there's nothing to download before — the stage says it is
  // processing), so it never sits disabled with its reason in a title= nobody sees.
  const downloadButton = activeVersionId ? (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Download this version"
      title="Download this version"
      disabled={downloading}
      onClick={() => void downloadVersion()}
    >
      {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
    </Button>
  ) : null
  const shareButton = (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Share" title="Share" />}>
        <Share2 className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3">
        <p className="text-sm font-semibold">Share</p>
        {/* Each card's description waits behind its (?). The button stretches over the card; the (?) sits above it, so
            pressing it never copies or opens anything. */}
        <div className="relative flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 transition-colors hover:bg-muted">
          <Link2 className="size-4 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copyTaskLink()}
              aria-describedby={`${shareHelpId}-task`}
              className={SHARE_CARD_ACTION}
            >
              Copy link to this task
            </button>
            <HelpTip
              label="About the task link"
              content="For your team — it opens this view."
              descriptionId={`${shareHelpId}-task`}
              className="z-10"
            />
          </div>
        </div>
        {clientLinkGone ? (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            The client link expired or was revoked.{" "}
            {canApproveAndSend ? "Send it again with Approve & send." : "Someone who can send to the client needs to send it again."}
          </p>
        ) : canShowClientLink ? (
          <div
            className={cn(
              "relative flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 transition-colors hover:bg-muted",
              clientLinkLoading && "opacity-60"
            )}
          >
            {clientLinkLoading ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
            ) : (
              <Globe className="size-4 shrink-0 text-muted-foreground" />
            )}
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                disabled={clientLinkLoading}
                onClick={() => void showClientLink()}
                aria-describedby={`${shareHelpId}-client`}
                className={SHARE_CARD_ACTION}
              >
                Client review link
              </button>
              {/* The same (?) as the Invite client card below it: named after the card, the action described by it. */}
              <HelpTip
                topic="Client review link"
                content="Where your client watches, comments and approves."
                descriptionId={`${shareHelpId}-client`}
                className="z-10"
              />
            </div>
          </div>
        ) : (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            This version hasn&apos;t been sent to the client yet. The client link opens once it&apos;s approved and sent
            (Approve &amp; send).
          </p>
        )}
        {task && <InviteClientMenuItem clientId={task.clientId} onSelect={() => setInviteClientOpen(true)} />}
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
                  description: apiErrorMessage(err, "Please try again."),
                })
              }
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  )

  // R6 (V12): the timeline's two handles — the range being marked, or (a note open, nothing marked yet) both at the
  // playhead, Frame.io-style: drag one apart to turn the note into a range. Equal handles stay a point comment.
  const barRange: TimeRange | null = isPdf
    ? null
    : section
      ? section.endMs !== null
        ? { startMs: section.startMs, endMs: section.endMs }
        : { startMs: Math.min(section.startMs, playheadMs), endMs: Math.max(section.startMs, playheadMs) }
      : composerOpen && !replyTarget
        ? { startMs: composerAtMs, endMs: composerAtMs }
        : null

  // R6 (V13): hide / show the review panel — in review and in Compare; the player and Compare re-fit to the room.
  const panelToggleButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="max-lg:hidden"
      aria-label={panelCollapsed ? "Show the review panel" : "Hide the review panel"}
      aria-pressed={!panelCollapsed}
      title={panelCollapsed ? "Show the review panel" : "Hide the review panel"}
      onClick={togglePanel}
    >
      {panelCollapsed ? <PanelRightOpen className="size-4" /> : <PanelRightClose className="size-4" />}
    </Button>
  )

  const toolButtons = (
    <>
      {!isPdf && (
        <PlayerTool
          icon={UnfoldHorizontal}
          label={
            !section
              ? "Section"
              : section.endMs === null
                ? `From ${formatTenths(section.startMs)}`
                : formatRangeLabel({ startMs: section.startMs, endMs: section.endMs })
          }
          active={!!section}
          title={
            !section
              ? "Mark the start of a range at the playhead (S)"
              : section.endMs === null
                ? "Play or seek to the end, then press again"
                : "Clear the range"
          }
          onClick={toggleSection}
        />
      )}
      <PlayerTool
        icon={MessageSquare}
        label="Comment"
        active={composerOpen && !replyTo}
        title={isPdf ? "Comment on this page (C)" : "Comment at the playhead (C)"}
        onClick={startComment}
      />
      <PlayerTool
        icon={PenLine}
        label={drawing?.editing ? "Done" : hasDrawing ? "Edit drawing" : "Draw"}
        active={!!drawing?.editing}
        title="Draw on the frame (D)"
        onClick={toggleDraw}
      />
      <PlayerTool
        icon={Mic}
        label="Voice"
        title="Record a voice note at the playhead"
        onClick={() => {
          startComment()
          setRecordToken(Date.now())
        }}
      />
    </>
  )

  const offerRetarget = !!composerDraft && !isPdf && canRetarget(composerDraft, playheadMs, drawingFrameMs)
  // The note sits at the foot of the panel, where it never covers the picture. With no panel to sit in, it floats.
  const composerDocked = !panelCollapsed && !fullscreen && sidebarTab === "comments"

  const composer = (
    <ReviewComposer
      textareaRef={composerRef}
      title={replyTarget ? `Reply to ${commentAuthor(replyTarget).name}` : "Comment"}
      anchor={replyTarget || section?.endMs != null ? null : composerAnchor}
      mode={!replyTarget && section?.endMs == null && !hasDrawing ? (attachTimestamp ? "timecoded" : "general") : undefined}
      onModeChange={(mode) => changeNote({ general: mode === "general" })}
      onTextFocus={holdForNote}
      onAnchorClick={replyTarget || isPdf ? undefined : () => userSeek((hasDrawing ? drawing!.atMs : composerAtMs) / 1000)}
      retargetLabel={offerRetarget ? formatClock(playheadMs / 1000) : null}
      onRetarget={() => composerKey && session.retarget(composerKey, playheadNow())}
      onDiscard={hasContent(composerDraft) ? discardNote : undefined}
      draft={draft}
      onDraftChange={(body) => changeNote({ body })}
      placeholder={composerPlaceholder}
      maxLength={COMMENT_BODY_MAX}
      posting={posting}
      error={composerError}
      canSend={canSend}
      pendingFiles={pendingFiles}
      attachAccept={COMMENT_ATTACHMENT_ACCEPT}
      canAttachMore={pendingFiles.length < COMMENT_ATTACHMENT_MAX_COUNT}
      onAddFiles={addPendingFiles}
      onAddVoiceNote={addVoiceNote}
      autoRecordToken={replyTarget ? 0 : recordToken}
      onRemoveFile={(index) => setPendingFiles(pendingFiles.filter((_, i) => i !== index))}
      audience={replyTarget && !replyTarget.internal ? "client" : "internal"}
      chips={
        !replyTarget && (section?.endMs != null || hasDrawing || !isPdf || versions.length > 1) ? (
          <NoteChips
            versionNote={activeVersion && versions.length > 1 ? `Draft on v${activeVersion.versionNumber}` : null}
            lostFiles={composerDraft?.lostFiles}
            range={section?.endMs != null ? { startMs: section.startMs, endMs: section.endMs } : null}
            onAddRange={isPdf ? undefined : addRangeAtPlayhead}
            onClearRange={() => setSection(null)}
            shapeCount={hasDrawing ? drawing!.shapes.length : 0}
            onClearDrawing={() => setDrawing(null)}
          />
        ) : null
      }
      onSubmit={() => void submitComment()}
      onClose={closeComposer}
      className={
        replyTarget
          ? "w-full max-w-none border-border/70 shadow-none"
          : composerDocked
            ? "w-full max-w-none border-0 bg-transparent p-1 shadow-none"
            : undefined
      }
    />
  )

  // T2 (spec v2 §7.2): the server's own reopen time for the task — the reading its job fires on and the client's page
  // shows (null while T2 isn't in effect or nothing waits). The task checks guard a copy made stale by a move on this page;
  // the notice hides itself once the time has passed.
  const showPendingReopen =
    !!task && task.status === REVIEW_A5 && task.clientReview === "AWAITING" && isReopenPending(reopensAt, reopenNow)
  const notices = (
    <>
      {taskError && <FormAlert variant="error">{taskError}</FormAlert>}
      {assetError && <FormAlert variant="error">{assetError}</FormAlert>}
      {uploadError && <FormAlert variant="error">{uploadError}</FormAlert>}
      {actionError && <FormAlert variant="error">{actionError}</FormAlert>}
      {staleHead && (
        <FormAlert variant="error">
          {staleHead}{" "}
          <button type="button" onClick={reloadAfterNewHead} className="font-semibold underline underline-offset-2">
            Reload
          </button>
        </FormAlert>
      )}
      {task && (
        <ClientReviewBanner
          task={task}
          canUpload={isAssignee}
          compact
          onShowOpenFeedback={openFeedbackOffered ? showOpenFeedback : undefined}
        />
      )}
      {showPendingReopen && <PendingReopenNotice reopensAt={reopensAt} />}
      {receipt && !uploadingFileName && (
        <UploadReceipt
          fileName={receipt.fileName}
          totalBytes={receipt.totalBytes}
          pipelineStatus={reviewAsset?.pipelineStatus ?? null}
          versionNumber={reviewAsset?.versionNumber ?? null}
          onDismiss={() => setReceipt(null)}
        />
      )}
    </>
  )
  const hasNotices =
    !!taskError ||
    !!assetError ||
    !!uploadError ||
    !!actionError ||
    !!staleHead ||
    (!!task && task.clientReview != null && ["CHANGES", "APPROVED", "AWAITING"].includes(task.clientReview)) ||
    (!!receipt && !uploadingFileName) ||
    showPendingReopen

  const showPlayer =
    !taskLoading &&
    !assetLoading &&
    !!reviewAsset &&
    !uploadingFileName &&
    reviewAsset.pipelineStatus !== "UPLOADING" &&
    reviewAsset.pipelineStatus !== "UPLOADED" &&
    !(compareOn && compareSides) &&
    !(reviewAsset.pipelineStatus === "PROCESSING" && !pinnedVersionId) &&
    reviewAsset.pipelineStatus !== "FAILED"

  // A collapsed panel is remembered across tasks. Empty/uploading/failed tasks and PDFs have no video toolbar,
  // so keep a way back to Instructions/History in the header rather than trapping the next task with no panel.
  const needsHeaderPanelToggle = !(compareOn && compareSides) && (!showPlayer || isPdf)

  // What fills the stage when there's no cut to play (yet).
  const stageState =
    taskLoading || assetLoading ? (
      <div className="flex items-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" />
        Loading…
      </div>
    ) : !reviewAsset && !uploadingFileName ? (
      <EmptyState
        fill
        canUpload={isAssignee}
        // PLAN WP2.A [#4]: "Press Start first" while the assignee's Start is due; the E1 warning in its (?) only when
        // C1 is known to be on (Table A: a cut finished before Start → Overdue, the managers told).
        startDue={headerGuided.start}
        earlyUploadMovesToOverdue={reviewRules?.moveToReviewWhenReady === true}
        // D13: a removed assignee can't open the task any more, so only a new assignee can submit — the zone says so.
        hasAssignee={task?.assigneeId != null && !removedAssignee}
        assigneeName={assigneeMember ? memberDisplayName(assigneeMember) : task?.assigneeId ? "the assignee" : null}
        onPick={() => fileInputRef.current?.click()}
        onDropFile={(file) => void handleFileSelected(file)}
      />
    ) : uploadingFileName || reviewAsset?.pipelineStatus === "UPLOADING" || reviewAsset?.pipelineStatus === "UPLOADED" ? (
      <ProcessingState
        fileName={uploadingFileName ?? reviewAsset?.fileName ?? ""}
        label="Uploading…"
        progress={uploadProgress}
        // Only the client-side PUT phase (this tab is sending bytes) can be cancelled — once the pipeline reports
        // UPLOADING/UPLOADED on its own (another tab or device started it), there's no local upload to stop.
        onCancel={uploadingFileName ? handleCancelUpload : undefined}
        cancelling={cancellingUpload}
      />
    ) : compareOn && compareSides ? (
      <VersionCompare
        versions={compareVersions}
        leftId={compareSides.leftId}
        rightId={compareSides.rightId}
        onLeftChange={(id) => setCompareSides((s) => (s ? { ...s, leftId: id } : s))}
        onRightChange={(id) => setCompareSides((s) => (s ? { ...s, rightId: id } : s))}
        initialTimeSec={compareEntry?.timeSec ?? 0}
        seekRef={compareSeekRef}
        panelToggle={panelToggleButton}
        onClose={closeCompare}
        target={compareTarget}
        onTargetChange={changeCompareTarget}
        targetLockedReason={compareLockedReason}
        markers={compareMarkers}
        activeMarkerId={activeCommentId}
        onMarker={(marker) => compareSeekRef.current?.(marker.atMs / 1000)}
        range={composerOpen ? barRange : null}
        onRangeChange={changeRange}
        commenting={composerOpen}
        onMoment={(seconds) => {
          compareMomentRef.current = Math.round(seconds * 1000)
          setCompareMomentMs(compareMomentRef.current)
        }}
        onComment={startComment}
      />
    ) : reviewAsset?.pipelineStatus === "PROCESSING" && !pinnedVersionId ? (
      <ProcessingPanel
        fileName={reviewAsset.fileName}
        versionNumber={reviewAsset.versionNumber}
        previous={
          versions
            .filter((v) => v.pipelineStatus === "READY" && v.id !== reviewAsset.versionId)
            .sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null
        }
        onWatchPrevious={(id) => requestVersion(id)}
        onCompare={compareAvailable ? openCompare : undefined}
      />
    ) : reviewAsset?.pipelineStatus === "FAILED" ? (
      <FailedState
        fileName={reviewAsset.fileName}
        errorMessage={reviewAsset.errorMessage}
        canUpload={isAssignee}
        onRetry={() => fileInputRef.current?.click()}
      />
    ) : null

  const panelTabs: { key: PanelTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }[] = [
    { key: "comments", label: "Review", icon: MessageSquare, count: allOpenCount },
    // PLAN WP2.A: every version's open notes; its count once read (the list loads only while it shows).
    ...(openFeedbackOffered
      ? [
          {
            key: "openFeedback" as const,
            label: "Open feedback",
            icon: ListTodo,
            // With no output there are no review notes to wait for: the portal notes alone are the count. The count is
            // the list's own entries: every stored portal note once B2 sent them, else the task's own note as before.
            count:
              openFeedback.loaded || !reviewAssetId
                ? openFeedback.total + (portalNotes ? portalNotes.length : portalNote ? 1 : 0)
                : undefined,
          },
        ]
      : []),
    { key: "instructions", label: "Instructions", icon: FileText },
    // VX-R12 — the workflow, apart from the conversation.
    { key: "history", label: "History", icon: History },
    { key: "transcript", label: "Transcript", icon: Captions },
    // V61 — the editing project behind this cut, its footage and the handoff (Timeliner's "Project file").
    { key: "projectFile", label: "Project file", icon: FolderArchive },
  ]

  const panel = (
    <aside
      aria-label="Review panel"
      style={{ ["--panel-w" as string]: `${panelWidth}px` }}
      className={cn(
        "@container flex min-h-0 w-full shrink-0 flex-col bg-background max-lg:min-h-[480px] max-lg:border-t max-lg:border-border lg:w-(--panel-w)",
        reviewPanelCollapseClass(panelCollapsed)
      )}
    >
      <div className="flex items-center gap-1 border-b border-border px-2 py-2" role="tablist" aria-label="Task panel">
        {panelTabs.map((tab) => {
          const selected = sidebarTab === tab.key
          const Icon = tab.icon
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={tab.label}
              title={tab.label}
              onClick={() => setSidebarTab(tab.key)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors",
                selected ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              <Icon className={cn("size-4", selected && tab.key === "comments" && "text-primary-ink")} />
              {/* Every tab names itself once the panel is wide enough; the open one always does. */}
              <span className={cn(!selected && "hidden @[34rem]:inline")}>{tab.label}</span>
              {selected && tab.count != null && tab.count > 0 && (
                <span className="rounded-md bg-background px-1.5 text-[11px] font-semibold text-muted-foreground tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {sidebarTab === "instructions" ? (
        <div className="flex-1 overflow-y-auto">
          <ReviewInstructions key={task?.id} task={task} canEdit={isWorkspaceAdmin} onTaskSaved={setTask} />
        </div>
      ) : sidebarTab === "history" ? (
        <div className="flex-1 overflow-y-auto">
          {/* Spec §14 — the task's status history (changes and skipped automations) of this cut, then its uploads and
              decisions; one read. With no cut yet, the task's own history. */}
          {reviewAsset ? (
            <StatusHistorySection
              rows={historyTaskRows}
              loading={history.loading}
              error={history.error}
              onRetry={history.reload}
            />
          ) : (
            <TaskStatusHistorySection taskId={taskId} refreshKey={taskHistoryKey} />
          )}
          <div className="flex items-center gap-1.5 px-4 pt-4">
            <h3 className="text-sm font-semibold">Versions and review</h3>
            <HelpTip
              topic="Versions and review"
              content={[
                "Only what changed the work's state.",
                "Comments are in their own tab — writing one never moves the task.",
              ]}
            />
          </div>
          <ReviewHistory
            entries={history.entries}
            versions={versions}
            nameOf={historyNameOf}
            loading={history.loading}
            error={history.error}
            onRetry={history.reload}
          />
        </div>
      ) : sidebarTab === "projectFile" ? (
        <ProjectFilePanel taskId={taskId} taskTitle={task?.title ?? "task"} members={members} />
      ) : sidebarTab === "openFeedback" ? (
        <div className="flex-1 overflow-y-auto p-3">
          <OpenFeedbackList
            feedback={openFeedback}
            authorName={(c) => commentAuthor(c).name}
            onSelect={selectOpenNote}
            onOpenChat={openChatForClient}
            chatUnread={chatUnread}
            portalNote={portalNote}
            portalNotes={portalNotes}
          />
        </div>
      ) : sidebarTab === "transcript" ? (
        <Empty className="px-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Captions aria-hidden="true" />
            </EmptyMedia>
            <div className="flex items-center gap-1.5">
              <EmptyTitle>No transcript yet</EmptyTitle>
              <HelpTip
                topic="transcripts"
                content="Timecoded transcripts need a speech-to-text service, which isn't connected to this folder."
              />
            </div>
          </EmptyHeader>
        </Empty>
      ) : compareOn && compareSides ? (
        // R6 (V13): one comment area while comparing — the panel's own list, scoped Left / Right / Both.
        <div className="flex min-h-0 flex-1 flex-col">
          <CompareComments
            versions={compareVersions}
            leftId={compareSides.leftId}
            rightId={compareSides.rightId}
            authorName={(c) => commentAuthor(c).name}
            onSeek={(ms) => compareSeekRef.current?.(ms / 1000)}
            onPick={(comment) => setCompareTarget(comment.versionId === compareSides.leftId ? "left" : "right")}
            onOpen={openFromCompare}
            onLoaded={setCompareRows}
            refreshKey={feedbackRevision}
          />
          {composerOpen && (
            <div className="shrink-0 border-t border-border p-2">
              <p className="truncate px-1 pb-1 text-xs font-medium text-foreground">
                Commenting on V{noteVersion?.versionNumber} · {noteVersion?.fileName}
              </p>
              {pastCompareEnd && (
                <p className="px-1 pb-1 text-xs text-muted-foreground">
                  V{noteVersion?.versionNumber} ends before this moment. Move the playhead back, or comment on the other version.
                </p>
              )}
              {composer}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 border-b border-border px-2 py-2">
            <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="Filter comments">
              {(
                [
                  ["all", "All", null],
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
                    "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors",
                    commentFilter === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                  {count != null && count > 0 && <span className="text-muted-foreground tabular-nums">{count}</span>}
                </button>
              ))}
            </div>
            <div className="ml-auto flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Search comments"
                aria-pressed={searchOpen}
                title="Search"
                className={cn(searchOpen && "bg-muted")}
                onClick={() => {
                  if (searchOpen) setCommentSearch("")
                  setSearchOpen(!searchOpen)
                }}
              >
                <Search className="size-4" />
              </Button>
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Filter comments"
                      title="Filter"
                      className={cn(audience !== "all" && "bg-muted text-primary-ink")}
                    />
                  }
                >
                  <ListFilter className="size-4" />
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 gap-1 p-1.5">
                  <p className="px-2 pt-1 pb-0.5 text-xs font-semibold text-muted-foreground">Show comments from</p>
                  {(
                    [
                      ["all", "Everyone", "The team's and the client's"],
                      ["internal", "Team only", "Internal — the client never sees them"],
                      ["client", "Client", "From the client's review link"],
                    ] as const
                  ).map(([key, label, hint]) => (
                    // The option's hint waits behind its (?); the button stretches over the row, the (?) sits above it.
                    <div
                      key={key}
                      className={cn(
                        "relative flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-muted",
                        audience === key && "bg-muted"
                      )}
                    >
                      {key === "internal" ? (
                        <Lock className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : key === "client" ? (
                        <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <MessageSquare className="size-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <div className="flex min-w-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={audience === key}
                          onClick={() => setAudience(key)}
                          className="text-left text-sm outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
                        >
                          {label}
                        </button>
                        <HelpTip topic={label} content={hint} className="z-10" />
                      </div>
                      {audience === key && <Check className="ml-auto size-3.5 shrink-0 text-primary-ink" />}
                    </div>
                  ))}
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Sort comments" title="Sort" />}>
                  <ArrowUpDown className="size-4" />
                </PopoverTrigger>
                <PopoverContent align="end" className="w-48 gap-0.5 p-1.5">
                  <p className="px-2 pt-1 pb-0.5 text-xs font-semibold text-muted-foreground">Sort by</p>
                  {(
                    [
                      ["timecode", isPdf ? "Page" : "Timecode"],
                      ["newest", "Newest first"],
                      ["oldest", "Oldest first"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={commentSort === key}
                      onClick={() => setCommentSort(key)}
                      className={cn(
                        "flex items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted",
                        commentSort === key && "bg-muted"
                      )}
                    >
                      {label}
                      {commentSort === key && <Check className="size-3.5 text-primary-ink" />}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More" title="More" />}>
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem disabled={allThreads.length === 0} onClick={() => void copyCommentsAsText()}>
                    <Copy />
                    Copy comments as text
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={allThreads.length === 0} onClick={downloadCommentsCsv}>
                    <Download />
                    Download as CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          {searchOpen && (
            <div className="border-b border-border px-3 py-2">
              <input
                autoFocus
                value={commentSearch}
                onChange={(e) => setCommentSearch(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === "Escape") {
                    setCommentSearch("")
                    setSearchOpen(false)
                  }
                }}
                placeholder="Search comments or people"
                aria-label="Search comments"
                className="h-8 w-full rounded-md border border-border bg-background px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
              />
            </div>
          )}
          {filtersOn && (
            <ReviewFilterBar
              shown={visibleThreads.length}
              total={allThreads.length}
              // All / Open / Resolved show themselves above; these two are out of sight in a menu and a search box.
              chips={[
                ...(audience !== "all"
                  ? [{ label: audience === "client" ? "Client" : "Team only", onClear: () => setAudience("all") }]
                  : []),
                ...(query
                  ? [
                      {
                        label: `"${query}"`,
                        onClear: () => {
                          setCommentSearch("")
                          setSearchOpen(false)
                        },
                      },
                    ]
                  : []),
              ]}
              noteHidden={openNoteHidden}
              onShowNote={clearFilters}
              onClear={clearFilters}
            />
          )}

          <div ref={threadListRef} className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3">
            {commentError && audience !== "client" && <FormAlert variant="error">{commentError}</FormAlert>}
            {clientCommentsError && audience !== "internal" && <FormAlert variant="error">{clientCommentsError}</FormAlert>}
            {visibleThreads.length > 0 && nearestWithNotes && (
              <div className="flex shrink-0 items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">
                  {notesElsewhereCount} {notesElsewhereCount === 1 ? "comment" : "comments"} on other versions
                </span>
                <button
                  type="button"
                  onClick={() => requestVersion(nearestWithNotes.id === readyVersionId ? null : nearestWithNotes.id)}
                  className="shrink-0 font-medium text-foreground hover:underline"
                >
                  View {versionLabel(nearestWithNotes)}
                </button>
                {compareAvailable && (
                  <button type="button" onClick={openCompare} className="shrink-0 font-medium text-foreground hover:underline">
                    Compare
                  </button>
                )}
              </div>
            )}
            {noMatch ? (
              <p className="mt-8 text-center text-sm text-muted-foreground">
                {query
                  ? "No comments match your search."
                  : audience === "internal" && threads.length === 0
                    ? "No team notes on this version."
                    : commentFilter === "open"
                      ? "Nothing open — every note on this version is resolved."
                      : "No resolved notes yet."}
              </p>
            ) : visibleThreads.length === 0 ? (
              // WP3.D: the design system's Empty (title, one line, one action) instead of a hand-made block.
              <Empty className="mt-4 flex-none gap-3 p-4">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessageSquare aria-hidden="true" />
                  </EmptyMedia>
                  {reviewAsset && audience === "client" ? (
                    <div className="flex items-center gap-1.5">
                      <EmptyTitle>No client comments yet.</EmptyTitle>
                      <HelpTip
                        topic="client comments"
                        content="Client comments show up here once the client reviews the link you sent."
                      />
                    </div>
                  ) : (
                    <>
                      <EmptyTitle>
                        {reviewAsset && activeVersion && activeVersion.versionNumber > 1
                          ? `No comments on ${versionLabel(activeVersion)} yet`
                          : "No comments yet"}
                      </EmptyTitle>
                      <EmptyDescription>
                        {!reviewAsset
                          ? "Comments appear here once there's a version to review."
                          : activeVersion && activeVersion.versionNumber > 1
                            ? "It starts clean."
                            : isPdf
                              ? "Press Comment to leave the first note on this page."
                              : "Play the video and press Comment to leave the first note."}
                      </EmptyDescription>
                    </>
                  )}
                </EmptyHeader>
                {/* VX-E14: earlier feedback stays on the version it was about, one click away. */}
                {audience !== "client" && previousWithNotes && (
                  <EmptyContent>
                    <button
                      type="button"
                      onClick={() => requestVersion(previousWithNotes.id)}
                      className="text-xs font-medium text-foreground underline underline-offset-2"
                    >
                      {versionLabel(previousWithNotes)}&apos;s {previousWithNotes.commentCount}{" "}
                      {previousWithNotes.commentCount === 1 ? "comment" : "comments"} — view them
                    </button>
                  </EmptyContent>
                )}
              </Empty>
            ) : (
              visibleThreads.map(({ root, replies, client }) => {
                const rootAuthor = commentAuthor(root)
                const highlighted = activeCommentId === root.id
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
                    <div
                      data-thread-id={root.id}
                      onClick={(event) => openFromCard(event, root)}
                      className={cn(
                        "flex cursor-pointer flex-col gap-2 rounded-xl border bg-card p-3 transition-colors",
                        highlighted ? "border-primary/70 ring-1 ring-primary/30" : "border-border hover:border-foreground/20",
                        client && "border-l-2 border-l-amber-500/60"
                      )}
                    >
                      <CommentBubble
                        variant="bare"
                        comment={root}
                        authorName={rootAuthor.name}
                        authorAvatarUrl={rootAuthor.avatarUrl}
                        isClient={rootAuthor.isClient}
                        isOwn={root.authorId === currentUser?.id}
                        onSeek={() => openNote(root)}
                        onGoToPage={() => openNote(root)}
                        onReply={() => startReply(root.id)}
                        onShowDrawing={parseDrawing(root.annotation) ? () => openNote(root) : undefined}
                        actions={commentActions(root, replies.length > 0)}
                      />
                      {replies.length > 0 && (
                        <div className="ml-3 flex flex-col gap-2 border-l border-border pl-3">
                          {replies.map((reply) => {
                            const replyAuthor = commentAuthor(reply)
                            return (
                              <CommentBubble
                                key={reply.id}
                                variant="bare"
                                comment={reply}
                                authorName={replyAuthor.name}
                                authorAvatarUrl={replyAuthor.avatarUrl}
                                isClient={replyAuthor.isClient}
                                isOwn={reply.authorId === currentUser?.id}
                                onSeek={() => openNote(root)}
                                actions={commentActions(reply, false)}
                              />
                            )
                          })}
                        </div>
                      )}
                      {replyTo === root.id && composer}
                    </div>
                  </Fragment>
                )
              })
            )}
          </div>
          {showPlayer && composerDocked && composerOpen && !replyTarget && (
            <div className="shrink-0 border-t border-border p-2">{composer}</div>
          )}
        </>
      )}
    </aside>
  )

  const stage = (
    <div
      ref={stageColumnRef}
      className={cn("flex min-h-0 min-w-0 flex-none flex-col bg-background lg:flex-1", !overlay && "lg:min-h-[520px]")}
    >
      {hasNotices && <div className="flex shrink-0 flex-col gap-2 px-3 pt-3">{notices}</div>}
      <div
        className={cn(
          "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden max-lg:min-h-64",
          showPlayer && !isPdf ? "bg-black" : "bg-muted/30",
          (!showPlayer || isPdf) && "overflow-y-auto p-4"
        )}
      >
        {showPlayer ? (
          isPdf && activeVersionId ? (
            <div className="flex size-full min-h-0 flex-col">
              <PdfPageView
                versionId={activeVersionId}
                page={pdfPage}
                onPageChange={setPdfPage}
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
                    shapes={drawing?.editing && drawing.page === pdfPage ? drawing.shapes : (focusShapes ?? pdfPageShapes)}
                    editable={!!drawing?.editing && drawing.page === pdfPage}
                    tool={drawTool}
                    color={drawColor}
                    strokeWidth={DRAWING_STROKE_WIDTH}
                    onShapeAdd={(shape) => drawing && setDrawing({ ...drawing, ...addShape(drawing, shape) })}
                  />
                }
              />
            </div>
          ) : playbackError ? (
            <FormAlert variant="error">{playbackError}</FormAlert>
          ) : (
            <>
              <video ref={attachVideo} className="max-h-full max-w-full" onClick={togglePlay} playsInline />
              {overlayShapes && (
                <DrawingOverlay
                  videoRef={videoRef}
                  shapes={overlayShapes}
                  editable={!!drawing?.editing}
                  tool={drawTool}
                  color={drawColor}
                  strokeWidth={DRAWING_STROKE_WIDTH}
                  onShapeAdd={(shape) => drawing && setDrawing({ ...drawing, ...addShape(drawing, shape) })}
                />
              )}
            </>
          )
        ) : (
          stageState
        )}

        {showPlayer && viewingOlder && activeVersion && (
          <div className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full bg-background/90 px-3 py-1 text-xs shadow-md backdrop-blur">
            <span className="text-muted-foreground">Viewing {versionLabel(activeVersion)} and its feedback</span>
            <button type="button" onClick={() => requestVersion(null)} className="font-medium text-foreground hover:underline">
              Back to latest
            </button>
          </div>
        )}
        {showPlayer && drawing?.editing && (
          <DrawingToolbar
            className="absolute top-3 left-1/2 z-10 max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap justify-center rounded-2xl bg-background/95 px-2.5 py-1.5 shadow-lg backdrop-blur"
            tool={drawTool}
            onToolChange={setDrawTool}
            color={drawColor}
            onColorChange={setDrawColor}
            canUndo={drawing.shapes.length > 0}
            canRedo={drawing.redo.length > 0}
            onUndo={() => setDrawing({ ...drawing, ...undoShape(drawing) })}
            onRedo={() => setDrawing({ ...drawing, ...redoShape(drawing) })}
          >
            <span className="text-xs text-muted-foreground">
              {isPdf ? `Page ${drawing.page ?? pdfPage}` : formatClock(drawing.atMs / 1000)}
            </span>
            <Button size="xs" variant="ghost" onClick={cancelDrawing}>
              Cancel
            </Button>
            <Button size="xs" onClick={toggleDraw}>
              Done
            </Button>
          </DrawingToolbar>
        )}
        {showPlayer && !composerDocked && composerOpen && !replyTarget && (
          <div className="absolute bottom-3 left-3 z-20">{composer}</div>
        )}
      </div>
      {showPlayer && !isPdf && !playbackError && (
        <ReviewPlayerBar
          duration={duration}
          currentTime={currentTime}
          playing={playing}
          muted={muted}
          volume={volume}
          speed={speed}
          fullscreen={fullscreen}
          markers={markers}
          section={section}
          activeMarkerId={activeCommentId}
          range={barRange}
          playWindow={playWindow}
          onToggleLoop={session.toggleLoop}
          onCloseWindow={session.closeWindow}
          frameDurationMs={frameSeconds * 1000}
          fps={
            activeVersion?.fpsNumerator && activeVersion.fpsDenominator
              ? { numerator: activeVersion.fpsNumerator, denominator: activeVersion.fpsDenominator }
              : null
          }
          onRangeChange={changeRange}
          tools={toolButtons}
          extra={panelToggleButton}
          shortcutsOpen={shortcutsOpen}
          onShortcutsOpenChange={setShortcutsOpen}
          quality={{
            read: () => qualityLevels(videoRef.current),
            select: (index) => setQualityLevel(videoRef.current, index),
          }}
          onSeek={userSeek}
          onScrub={scrubTo}
          onTogglePlay={togglePlay}
          onRestart={() => userSeek(0)}
          onToggleMute={toggleMute}
          onVolume={setVolume}
          onSpeed={setSpeed}
          onToggleFullscreen={() => toggleFullscreen(stageColumnRef.current)}
          onMarker={pickMarker}
        />
      )}
      {showPlayer && isPdf && (
        <div className="flex shrink-0 items-center justify-center gap-1 border-t border-border px-3 py-2">{toolButtons}</div>
      )}
    </div>
  )

  return (
    <div className={cn("flex flex-col", overlay ? "h-full min-h-0" : "gap-3")}>
      {overlay && (
        <TaskViewHeader
          task={task}
          projectName={clientName}
          canRename={isWorkspaceAdmin}
          onClose={() => onClose?.()}
          onRenamed={(next) => setTask(next)}
          onOpenChat={onOpenChat}
          onVersionHistory={reviewAsset ? () => setSidebarTab("history") : undefined}
          // CO-15 / CO-16: the chip's turn from what this page already read — the server's send answer for this viewer
          // and the board's switches — so the header neither guesses "in review" nor reads the switches a second time.
          turnFacts={{
            callerCanSendToClient: reviewAsset ? reviewAsset.callerCanSendToClient : undefined,
            settings: reviewRules,
          }}
          thumbnail={thumbnail}
          version={versionControl}
          leftActions={uploadButton}
          status={
            <>
              {decisionButtons}
              {stageSelect}
            </>
          }
          rightActions={
            <>
              {needsHeaderPanelToggle && panelToggleButton}
              {downloadButton}
              {shareButton}
            </>
          }
        />
      )}
      {overlay && nextStepArea && (
        <div className="shrink-0 border-b border-border bg-background px-3 py-2">{nextStepArea}</div>
      )}

      {/* Page variant: where this is, what it is, which cut */}
      {!overlay && (
        <div className="flex flex-col gap-2">
          {/* Video review R1 (V11): opened from Storage (`?from=files`) it leads back to Storage and the folder. */}
          <ReviewPageBreadcrumb clientId={task?.clientId ?? null} clientName={clientName} workspaceId={task?.workspaceId ?? null} />

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {thumbnail}
              <div className="min-w-0">
                <h1 className="flex items-center gap-2 truncate font-heading text-2xl font-semibold text-foreground">
                  <span className="truncate">{taskLoading ? "Loading…" : task?.title ?? "Task not found"}</span>
                  {versionControl}
                </h1>
                {/* The exact status and whose move it is (D9), then where the task sits and who holds it — people as
                    chips, the viewer as "You". A person whose name hasn't loaded yet is left out, not guessed. */}
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
                  {/* CO-04: one status with its turn — a board manager's is the stage menu itself (the control the strip
                      points them to), everyone else's the chip. */}
                  {isWorkspaceAdmin
                    ? stageSelect
                    : status && <StatusChip status={status} turn={turn} className="shrink-0" />}
                  {task && <TaskOverdueBadge overdue={task.overdue} status={task.status} focusable />}
                  {[
                    placeText ? <span>{placeText}</span> : null,
                    removedAssignee ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        Assigned to
                        <PersonChip
                          name={removedAssignee.name}
                          removedFrom={removedAssignee.from}
                          isYou={!!currentUser && removedAssignee.userId === currentUser.id}
                        />
                        {!removedManager && (
                          <HelpTip
                            topic={REMOVED_MARKER[removedAssignee.from]}
                            content={removedPeopleHelp({ assignee: removedAssignee, manager: null }, { status, isArchived: task?.isArchived })}
                          />
                        )}
                      </span>
                    ) : assigneeMember ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        Assigned to
                        <PersonChip
                          name={memberDisplayName(assigneeMember)}
                          avatarUrl={assigneeMember.avatarUrl}
                          isYou={!!currentUser && assigneeMember.userId === currentUser.id}
                        />
                      </span>
                    ) : task && !task.assigneeId ? (
                      <span>Unassigned</span>
                    ) : null,
                    removedManager ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        Managed by
                        <PersonChip
                          name={removedManager.name}
                          removedFrom={removedManager.from}
                          isYou={!!currentUser && removedManager.userId === currentUser.id}
                        />
                        {/* One (?) for the line, after the last removed person. */}
                        <HelpTip
                          topic={REMOVED_MARKER[removedManager.from]}
                          content={removedPeopleHelp(
                            { assignee: removedAssignee, manager: removedManager },
                            { status, isArchived: task?.isArchived }
                          )}
                        />
                      </span>
                    ) : managerMember ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        Managed by
                        <PersonChip
                          name={memberDisplayName(managerMember)}
                          avatarUrl={managerMember.avatarUrl}
                          isYou={!!currentUser && managerMember.userId === currentUser.id}
                        />
                      </span>
                    ) : task && !task.managerId ? (
                      <span>No manager</span>
                    ) : null,
                  ]
                    .filter((part) => part !== null)
                    .map((part, i) => (
                      <Fragment key={i}>
                        {i > 0 && <span aria-hidden="true">·</span>}
                        {part}
                      </Fragment>
                    ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Spec v2 §10: Start / Submit for review — the overlay has them in TaskViewHeader. */}
              <TaskGuidedActions
                task={task}
                viewer={{ userId: currentUser?.id ?? null, isAdmin: isWorkspaceAdmin }}
                onChanged={setTask}
              />
              {decisionButtons}
              {uploadButton}
              {needsHeaderPanelToggle && panelToggleButton}
              {downloadButton}
              {shareButton}
            </div>
          </div>

          {nextStepArea}

          {showsPendingPayNote(task, { userId: currentUser?.id ?? null, isAdmin: isWorkspaceAdmin }) && (
            <p role="note" className="flex items-start gap-2 text-xs text-muted-foreground">
              <Info className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
              Overdue tasks aren&apos;t counted in pending pay until a manager moves them back into the flow.
            </p>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        // Only a video can be submitted here (uploadFileForTaskReview refuses anything else before a byte moves), so the
        // picker no longer offers PDFs for a first file. An asset that is already a PDF keeps its own filter (VX-E07).
        accept={isPdf ? "application/pdf" : "video/*"}
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
      />

      <div
        ref={splitRef}
        className={cn(
          "flex min-h-0 flex-col lg:flex-row",
          overlay ? "flex-1 overflow-y-auto lg:overflow-hidden" : "overflow-hidden rounded-2xl border border-border lg:h-[calc(100dvh-14rem)]"
        )}
      >
        {stage}
        {/* Drag to give the panel more or less room — remembered in this browser. Hidden with the panel (R6). */}
        {!panelCollapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the review panel"
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setResizing(true)
          }}
          onPointerMove={(e) => {
            if (!resizing || !splitRef.current) return
            const rect = splitRef.current.getBoundingClientRect()
            setPanelWidth(clampPanelWidth(rect.right - e.clientX))
          }}
          onPointerUp={() => {
            setResizing(false)
            rememberPanelWidth(panelWidth)
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
            e.preventDefault()
            e.stopPropagation()
            const next = clampPanelWidth(panelWidth + (e.key === "ArrowLeft" ? 20 : -20))
            setPanelWidth(next)
            rememberPanelWidth(next)
          }}
          className="group/resize relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-l border-border bg-background outline-none hover:bg-muted focus-visible:bg-muted lg:flex"
        >
          <GripVertical className="size-3 text-muted-foreground/60 group-hover/resize:text-muted-foreground" />
        </div>
        )}
        {/* Collapsed = hidden from lg up only: below lg the toggle does not exist, so the panel always shows there. */}
        {panel}
      </div>

      <ClientLinkDialog
        link={clientLink}
        summary={{
          version: clientLinkVersion,
          downloads: reviewRules ? downloadRuleInWords(reviewRules.clientDownloadPolicy, !!task?.clientDownloadGranted) : null,
          invites: clientLinkInvites,
          onInvite: () => {
            setClientLink(null)
            setInviteClientOpen(true)
          },
        }}
        onClose={() => setClientLink(null)}
        onShareChange={(share) => setClientLink((prev) => (prev ? { ...prev, share } : prev))}
      />

      {task && (
        <InviteClientDialog
          open={inviteClientOpen}
          onOpenChange={setInviteClientOpen}
          taskId={task.id}
          clientId={task.clientId}
          projectFolderId={task.projectFolderId}
        />
      )}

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
            {teamOpenCount === 0 && (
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
        <DialogContent
          className="sm:max-w-md"
          initialFocus={(openType) => (openType === "touch" ? true : approveCancelRef.current)}
        >
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>
                {sendingOlderCut
                  ? "Review the latest version first"
                  : clientLinkGone
                    ? "Send to the client again?"
                    : "Approve and send to client?"}
              </DialogTitle>
              {!sendingOlderCut && (
                <HelpTip
                  label="About sending to the client"
                  content="Client contacts invited to this task get a message with their link."
                />
              )}
            </div>
            <DialogDescription>
              {task?.title ?? "This task"}
              {sendVersionNumber != null ? ` · Version ${sendVersionNumber}` : ""}
            </DialogDescription>
          </DialogHeader>
          {sendingOlderCut ? (
            // R5: never send a cut the reviewer isn't looking at — the latest goes, so they look at it first.
            <p className="text-sm">
              You&apos;re looking at an older version. Approve &amp; send gives the client the latest one
              {sendVersionNumber != null ? ` (Version ${sendVersionNumber})` : ""}, so open it and check it before
              sending.
            </p>
          ) : (
            <div className="flex flex-col gap-2 text-sm">
              <p>
                {clientLinkGone
                  ? "The client's link expired or was revoked. This sends the version again on a new link."
                  : "The client will receive access to this version."}
              </p>
              {/* True by construction: a staff comment is stored internal and the client's review link never returns
                  one — only replies to their own comments reach them. */}
              <p className="text-muted-foreground">Internal comments remain private.</p>
            </div>
          )}
          <DialogFooter>
            <Button ref={approveCancelRef} variant="ghost" onClick={() => setConfirmDecision(null)}>
              Cancel
            </Button>
            {sendingOlderCut ? (
              <Button
                onClick={() => {
                  setConfirmDecision(null)
                  // The head itself — while a newer upload still processes, "latest" alone would show that instead.
                  const head = reviewAsset?.headVersionId ?? null
                  setViewVersionId(head && head !== readyVersionId ? head : null)
                }}
              >
                Show the latest version
              </Button>
            ) : (
              <Button
                className="gap-1.5"
                onClick={() => {
                  setConfirmDecision(null)
                  void approveAndSend()
                }}
              >
                <Check className="size-3.5" />
                Approve &amp; send
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PLAN WP2.A (PLAN-REVIEW #7) — Confirm fix done asks once: what it resolves, per live version, and that the task
          moves on. Its counts come from Open feedback (read while it is open). */}
      {task && (
        <ConfirmFixDialog
          open={confirmFixOpen && showConfirmFix}
          onOpenChange={setConfirmFixOpen}
          actionLabel="Confirm fix done"
          taskTitle={task.title}
          targetStatus={status ? (FIX_TARGET_LABEL[status] ?? null) : null}
          counts={confirmFixCounts}
          counting={openFeedback.loading || !openFeedback.loaded}
          incomplete={!openFeedback.complete}
          trashedResolvedToo
          newestVersionNumber={newestLiveVersionNumber}
          onUpload={canUpload ? pickUploadFile : undefined}
          onConfirm={confirmFix}
        />
      )}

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
  )
}

/* ─────────────────────────────────────────────
   Empty / processing / failed states
───────────────────────────────────────────── */
