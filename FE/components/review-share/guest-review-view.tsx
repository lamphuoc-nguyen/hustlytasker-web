"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  Check,
  Clock,
  Columns2,
  Download,
  Lock,
  MessageSquare,
  PenLine,
  UnfoldHorizontal,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatClockMs } from "@/lib/format-timecode"
import { reopenNoticeText } from "@/lib/client-review-time"
import { useBoxSize } from "@/lib/hooks/use-box-size"
import { useNowAt } from "@/lib/hooks/use-now-at"
import { useReviewSession } from "@/lib/hooks/use-review-session"
import { useReviewShortcuts } from "@/lib/hooks/use-review-shortcuts"
import { useReviewTransport } from "@/lib/hooks/use-review-transport"
import { formatRangeLabel, formatTenths, frameMs, isPointRange, type TimeRange } from "@/lib/review-range"
import {
  anchorOf,
  draftDrawingShown,
  draftKey,
  focusedDrawing,
  frameTolerance,
  markIn,
  markOut,
  noteTargetOf,
  playWindowOn,
  type DraftDrawing,
  type DraftSection,
  type NoteDraft,
} from "@/lib/review-session"
import { buildThreads, filterThreads, type ThreadStatusFilter } from "@/lib/review-threads"
import { describeGuestError } from "@/components/review-share/guest-review-shared"
import { CommentsPanel, authorLabel } from "@/components/review-share/guest-comments-panel"
import {
  DecisionDialog,
  EmailUpdatesStrip,
  IdentityDialog,
} from "@/components/review-share/guest-review-dialogs"
import { qualityLevels, setQualityLevel, useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"
import {
  ApiError,
  SHARE_EXPIRED,
  SHARE_PASSWORD_REQUIRED,
  SHARE_UNAVAILABLE,
  getGuestComments,
  getGuestDownloadUrl,
  getGuestImageViewUrl,
  getGuestPlaybackTicket,
  getShareContent,
  getShareGate,
  readGuestIdentity,
  storeGuestIdentity,
  unlockShare,
} from "@/lib/api"
import type {
  GuestDecision,
  ReviewCommentResponse,
  ReviewState,
  ShareContentBrand,
  ShareContentResponse,
  ShareContentVersion,
  ShareGateStatus,
  StoredGuestIdentity,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { GuestCenteredSpinner, GuestFrame, GuestMessageCard } from "@/components/review-share/guest-frame"
import { aspectOf, fitOne } from "@/components/dashboard/review/compare-layout"
import DrawingOverlay from "@/components/dashboard/review/drawing-overlay"
import DrawingToolbar from "@/components/dashboard/review/drawing-toolbar"
import ReviewPlayerBar, {
  PlayerTool,
  REVIEW_SHORTCUTS,
  type TimelineMarker,
} from "@/components/dashboard/review/review-player-bar"
import {
  DRAWING_COLORS,
  DRAWING_STROKE_WIDTH,
  addShape,
  redoShape,
  undoShape,
  type DrawingTool,
} from "@/lib/review-drawing"

/** The link itself stopped working mid-session (e.g. the team uploaded a new cut, which revokes it). */
const LINK_LOST_CODES = new Set([SHARE_UNAVAILABLE, SHARE_EXPIRED, SHARE_PASSWORD_REQUIRED])

/** The black box a version plays in. */
const STAGE = "flex items-center justify-center overflow-hidden rounded-2xl bg-black"
/** The keys of a link with comments off: nothing that would write. */
const WATCHING_SHORTCUTS = REVIEW_SHORTCUTS.filter((shortcut) => !shortcut.writing)

// Backend messages are Vietnamese; this page is client-facing, so map every code it can hit.

const REVIEW_STATE_COPY: Record<ReviewState, { label: string; className: string }> = {
  DRAFT: { label: "Not ready for review", className: "bg-muted text-muted-foreground" },
  // Spec v2 §4/§12 — the client's own words for "waiting on you": "Ready for your review".
  AWAITING_REVIEW: { label: "Ready for your review", className: "bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  CHANGES_REQUESTED: {
    label: "Changes requested",
    className: "bg-amber-500/10 text-amber-800 dark:text-amber-400",
  },
  APPROVED: { label: "Approved", className: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400" },
}

// ─── Page: gate → board ───

export default function GuestReviewView({ slug }: { slug: string }) {
  const [gateToken, setGateToken] = useState(0)
  const [gate, setGate] = useState<{ token: number; status: ShareGateStatus | "ERROR" } | null>(null)

  useEffect(() => {
    let cancelled = false
    getShareGate(slug)
      .then(({ data }) => {
        if (!cancelled) setGate({ token: gateToken, status: data.status })
      })
      .catch(() => {
        if (!cancelled) setGate({ token: gateToken, status: "ERROR" })
      })
    return () => {
      cancelled = true
    }
  }, [slug, gateToken])

  const recheckGate = useCallback(() => setGateToken((t) => t + 1), [])
  const current = gate && gate.token === gateToken ? gate : null
  // VX-R03 — the agency owning this link, known only after the gate: the header and accent follow it.
  const [brand, setBrand] = useState<ShareContentBrand | null>(null)

  return (
    <GuestFrame brand={brand} fill={current?.status === "OK"}>
      {!current ? (
        <GuestCenteredSpinner />
      ) : current.status === "OK" ? (
        <ReviewBoard slug={slug} onLinkLost={recheckGate} onBrand={setBrand} />
      ) : current.status === "PASSWORD_REQUIRED" ? (
        <PasswordGate slug={slug} onUnlocked={recheckGate} />
      ) : current.status === "EXPIRED" ? (
        <GuestMessageCard
          icon={Clock}
          title="This link has expired"
          description="Ask your contact to send you a new review link."
        />
      ) : current.status === "UNAVAILABLE" ? (
        <GuestMessageCard
          title="This link isn't available"
          description="It may have been turned off, or replaced by a newer version. Ask your contact for a new link."
        />
      ) : (
        <GuestMessageCard
          icon={AlertTriangle}
          title="Couldn't open this link"
          description="Check your connection and try again."
          actionLabel="Try again"
          onAction={recheckGate}
        />
      )}
    </GuestFrame>
  )
}

function PasswordGate({ slug, onUnlocked }: { slug: string; onUnlocked: () => void }) {
  const [password, setPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!password || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await unlockShare(slug, password)
      onUnlocked()
    } catch (err) {
      setError(describeGuestError(err, "Couldn't unlock this link. Try again."))
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-1 items-center justify-center">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-8"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Lock className="size-5" />
          </span>
          <h1 className="text-lg font-semibold text-foreground">This review is password protected</h1>
          <p className="text-sm text-muted-foreground">Enter the password your contact gave you.</p>
        </div>
        <Input
          autoFocus
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          aria-label="Review link password"
          aria-invalid={error ? true : undefined}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={submitting || !password} className="gap-2">
          {submitting && <Spinner className="size-4" />}
          Open review
        </Button>
      </form>
    </div>
  )
}

// ─── Board ───

interface IdentityRequest {
  reason: string
  resume: () => Promise<void>
}

/** A version's comments, with the version they were read for: a slow answer can never sit under another cut. */
interface CommentsRead {
  versionId: string | null
  list: ReviewCommentResponse[]
}

function ReviewBoard({
  slug,
  onLinkLost,
  onBrand,
}: {
  slug: string
  onLinkLost: () => void
  onBrand: (brand: ShareContentBrand | null) => void
}) {
  const [contentToken, setContentToken] = useState(0)
  const [content, setContent] = useState<ShareContentResponse | null>(null)
  const [contentError, setContentError] = useState<string | null>(null)
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null)
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)
  const [commentsToken, setCommentsToken] = useState(0)
  const [commentsRead, setCommentsRead] = useState<CommentsRead>({ versionId: null, list: [] })
  const [commentsError, setCommentsError] = useState<{ versionId: string; message: string } | null>(null)

  // Only rendered after the gate fetch resolved on the client, so reading storage here can't mismatch SSR.
  const [identity, setIdentity] = useState<StoredGuestIdentity | null>(() => readGuestIdentity(slug))
  const [identityRequest, setIdentityRequest] = useState<IdentityRequest | null>(null)
  const [decisionOpen, setDecisionOpen] = useState<GuestDecision | null>(null)
  // A decision can start an email-update subscription, so the email strip re-reads after one.
  const [notificationsToken, setNotificationsToken] = useState(0)
  // T2 (spec v2 §7.2) — when the client's comments reach the team by themselves: the board's value on load, then the
  // time each new comment restarted. Null when T2 is off, nothing is waiting, or they already decided.
  const [reopensAt, setReopensAt] = useState<string | null>(null)
  // Read again when that time passes: the notice goes away, and Request changes needs a note again (the notes went).
  const reopenNow = useNowAt(reopensAt)
  const reopenText = reopenNoticeText(reopensAt, reopenNow)

  const stageColumnRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const threadListRef = useRef<HTMLDivElement>(null)
  const [drawColor, setDrawColor] = useState<string>(DRAWING_COLORS[0])
  const [drawTool, setDrawTool] = useState<DrawingTool>("pen")
  const [compareOn, setCompareOn] = useState(false)
  const [compareVersionId, setCompareVersionId] = useState<string | null>(null)
  // The open comment and everything being written (lib/review-session.ts), the drafts kept in this browser per link.
  const session = useReviewSession(`guest:${slug}`)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [commentFilter, setCommentFilter] = useState<ThreadStatusFilter>("all")

  /** Returns true when the error meant the link itself is gone — the gate takes over. */
  const handleLinkLost = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.code !== undefined && LINK_LOST_CODES.has(err.code)) {
        onLinkLost()
        return true
      }
      return false
    },
    [onLinkLost]
  )

  useEffect(() => {
    let cancelled = false
    getShareContent(slug)
      .then(({ data }) => {
        if (cancelled) return
        setContent(data)
        onBrand(data.brand ?? null)
        setReopensAt(data.reopensAt ?? null)
        setContentError(null)
      })
      .catch((err) => {
        if (cancelled || handleLinkLost(err)) return
        setContentError(describeGuestError(err, "Couldn't load this review."))
      })
    return () => {
      cancelled = true
    }
  }, [slug, contentToken, handleLinkLost, onBrand])

  const asset = content?.assets.find((a) => a.id === selectedAssetId) ?? content?.assets[0] ?? null
  const versions = useMemo(
    () => (asset ? [...asset.versions].sort((a, b) => (b.versionNumber ?? 0) - (a.versionNumber ?? 0)) : []),
    [asset]
  )
  const version =
    versions.find((v) => v.id === selectedVersionId) ??
    versions.find((v) => v.id === asset?.currentVersionId) ??
    versions[0] ??
    null
  const versionId = version?.id ?? null
  const ready = version?.pipelineStatus === "READY"
  const isVideo = version?.mediaKind === "VIDEO"

  useEffect(() => {
    if (!versionId) return
    let cancelled = false
    getGuestComments(slug, versionId)
      .then(({ data }) => {
        if (!cancelled) setCommentsRead({ versionId, list: data })
      })
      .catch((err) => {
        if (cancelled || handleLinkLost(err)) return
        setCommentsError({ versionId, message: describeGuestError(err, "Couldn't load comments.") })
      })
    return () => {
      cancelled = true
    }
    // commentsToken: read again after a decision, whose note is saved as a comment.
  }, [slug, versionId, commentsToken, handleLinkLost])

  const comments = commentsRead.versionId === versionId ? commentsRead.list : null
  const threads = useMemo(() => buildThreads(comments ?? []), [comments])

  const playWindow = playWindowOn(session.state, versionId)
  const {
    videoRef,
    attachVideo,
    streamKey,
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
    getResumeAt,
  } = useReviewTransport(versionId && ready && isVideo ? versionId : null, {
    playWindow,
    onLeaveWindow: session.closeWindow,
  })

  const loadTicket = useCallback(async () => {
    if (!versionId) throw new Error("This version isn't ready yet.")
    try {
      return (await getGuestPlaybackTicket(slug, versionId)).data
    } catch (err) {
      if (handleLinkLost(err)) throw new Error("This link isn't available anymore.")
      throw new Error(describeGuestError(err, "Couldn't load the video."))
    }
  }, [slug, versionId, handleLinkLost])
  const playbackError = useSignedHlsPlayback(videoRef, streamKey, loadTicket, getResumeAt)

  const playheadMs = Math.round(currentTime * 1000)
  /** The exact moment, for a write: the rendered clock only refreshes a few times a second. */
  const playheadNow = () => Math.round((videoRef.current?.currentTime ?? currentTime) * 1000)
  const frameDurationMs = frameMs(version?.fpsNumerator, version?.fpsDenominator)
  const toleranceMs = frameTolerance(frameDurationMs)

  // The comment box is always there. "Writing" is a note having the screen: its handles on the timeline, its drawing.
  const rootKey = versionId ? draftKey(versionId) : null
  const rootDraft = rootKey ? (session.state.drafts[rootKey] ?? null) : null
  const composerKey = session.state.composer ?? rootKey
  const composerDraft = composerKey ? (session.state.drafts[composerKey] ?? null) : null
  const writing = session.composerDraft !== null && session.composerDraft.parentId === null
  const section = writing || rootDraft?.section?.endMs === null ? (rootDraft?.section ?? null) : null
  const drawing = writing ? (rootDraft?.drawing ?? null) : null
  const canWrite = !!content?.allowComments
  const activeCommentId = session.state.focus?.commentId ?? null

  function changeNote(change: Partial<NoteDraft>) {
    if (composerKey) session.updateDraft(composerKey, change, playheadNow())
  }
  function changeRootNote(change: Partial<NoteDraft>) {
    if (rootKey) session.updateDraft(rootKey, change, playheadNow())
  }
  const setSection = (next: DraftSection | null) => changeRootNote({ section: next })
  const setDrawing = (next: DraftDrawing | null) => changeRootNote({ drawing: next })

  function togglePlay() {
    // Playing puts the pen down — the strokes stay with their frame and still go out with the next comment.
    if (videoRef.current?.paused && drawing?.editing) setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
    togglePlayback()
  }

  /** A note takes the moment: the video stops, and sending plays on if this is what stopped it. */
  function stopForNote() {
    const video = videoRef.current
    const wasPlaying = !!video && !video.paused
    pause()
    return wasPlaying
  }

  function startComment() {
    if (document.fullscreenElement) void document.exitFullscreen()
    if (versionId) session.openComposer(versionId, null, stopForNote())
    requestAnimationFrame(() => composerRef.current?.focus())
  }

  function startReply(commentId: string) {
    if (versionId) session.openComposer(versionId, commentId, stopForNote())
    requestAnimationFrame(() => composerRef.current?.focus())
  }

  // The note keeps everything; the screen goes back to watching.
  function closeComposer() {
    session.closeComposer()
    composerRef.current?.blur()
  }

  /** Throws the note away, with a way back. */
  function discardNote() {
    if (!composerKey || !composerDraft) return
    const key = composerKey
    const discarded = composerDraft
    session.removeDraft(key)
    toast.add({
      type: "success",
      title: "Note discarded",
      actionProps: { children: "Undo", onClick: () => session.restoreDraft(key, discarded) },
    })
  }

  /** Opening a comment, from wherever: stop, its moment, its drawing. Never plays on by itself. */
  function openNote(comment: ReviewCommentResponse) {
    const target = noteTargetOf(comment)
    pause()
    if (drawing?.editing) setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
    session.openNote(target)
    if (filterThreads([{ root: comment, replies: [] }], { status: commentFilter }).length === 0) setCommentFilter("all")
    const at = target.frameMs ?? target.atMs
    if (at !== null) seekTo(at / 1000)
  }

  /** A comment's avatar on the timeline opens it, and brings its card into view. */
  function pickMarker(marker: TimelineMarker) {
    const root = comments?.find((c) => c.id === marker.id)
    if (!root) return
    openNote(root)
    requestAnimationFrame(() =>
      threadListRef.current
        ?.querySelector(`[data-thread-id="${marker.id}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    )
  }

  function selectVersion(id: string | null) {
    session.closeComposer()
    setSelectedVersionId(id)
  }

  /** Section → in-point at the playhead; press again at the out-point; a third press clears it. */
  function toggleSection() {
    const now = playheadNow()
    if (!section) {
      setSection({ startMs: now, endMs: null })
    } else if (section.endMs === null) {
      if (now === section.startMs) return
      pause()
      setSection({ startMs: Math.min(now, section.startMs), endMs: Math.max(now, section.startMs) })
      startComment()
    } else {
      setSection(null)
    }
  }

  /** The composer's Range chip: a 5-second range from the playhead, its two handles ready to drag. */
  function addRangeAtPlayhead() {
    const endMs = duration > 0 ? Math.round(duration * 1000) : playheadMs + 5000
    const startMs = Math.max(0, Math.min(playheadMs, endMs - 5000))
    setSection({ startMs, endMs: Math.min(startMs + 5000, endMs) })
  }

  /** A note being written takes the moment; none yet, this starts one. */
  function holdForRange() {
    if (!writing) startComment()
    else if (stopForNote()) changeNote({ autoPaused: true })
  }

  /** The range dragged or nudged on the timeline: the note's range, with the frame it landed on in view. */
  function changeRange(next: TimeRange, previewMs: number) {
    setSection(isPointRange(next) ? null : { startMs: next.startMs, endMs: next.endMs })
    holdForRange()
    scrubTo(previewMs / 1000)
  }

  /** I: the range starts at the playhead. Once its end is known too, the note is ready to be written. */
  function markRangeStart() {
    const next = markIn(rootDraft?.section ?? null, playheadNow())
    setSection(next)
    if (next.endMs !== null) holdForRange()
  }

  /** O: the range ends at the playhead. */
  function markRangeEnd() {
    setSection(markOut(rootDraft?.section ?? null, playheadNow()))
    holdForRange()
  }

  /** Shift+I / Shift+O: an end of the range being marked, else of the one playing. */
  function goToRange(end: "startMs" | "endMs") {
    const range = section?.endMs != null ? { startMs: section.startMs, endMs: section.endMs } : playWindow
    if (range) userSeek(range[end] / 1000)
  }

  function stepFrames(frames: number) {
    pause()
    skip((frames * frameDurationMs) / 1000)
  }

  /** Draw → pen down on the paused frame; press again when done. A kept drawing reopens on its own frame. */
  function toggleDraw() {
    if (drawing?.editing) {
      setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
      return
    }
    startComment()
    const kept = rootDraft?.drawing ?? null
    if (kept) {
      seekTo(kept.atMs / 1000)
      setDrawing({ ...kept, base: kept.shapes, redo: [], editing: true })
    } else {
      setDrawing({ atMs: playheadNow(), shapes: [], redo: [], base: [], editing: true })
    }
  }

  /** Cancel throws away this round of drawing: back to what was kept before (nothing, for a new drawing). */
  function cancelDrawing() {
    if (!drawing) return
    setDrawing(drawing.base.length > 0 ? { ...drawing, shapes: drawing.base, redo: [], editing: false } : null)
  }

  // Frame.io's keys where a browser can do the same. J stays 5 seconds back: video doesn't play backwards reliably here.
  const openNoteHere = session.state.focus?.versionId === versionId ? session.state.focus : null
  useReviewShortcuts({
    keys: streamKey
      ? {
          " ": togglePlay,
          k: togglePlay,
          l: () => (videoRef.current?.paused ? togglePlay() : doubleSpeed()),
          j: () => skip(-5),
          arrowleft: () => stepFrames(-1),
          arrowright: () => stepFrames(1),
          "shift+arrowleft": () => stepFrames(-10),
          "shift+arrowright": () => stepFrames(10),
          "shift+i": () => goToRange("startMs"),
          "shift+o": () => goToRange("endMs"),
          m: toggleMute,
          f: () => toggleFullscreen(stageColumnRef.current),
          "0": () => userSeek(0),
          "?": () => setShortcutsOpen(true),
          ...(canWrite && {
            c: startComment,
            d: toggleDraw,
            p: toggleDraw,
            s: toggleSection,
            i: markRangeStart,
            o: markRangeEnd,
            ...(openNoteHere && { "shift+r": () => startReply(openNoteHere.commentId) }),
            ...(drawing?.editing && {
              "mod+z": () => setDrawing({ ...drawing, ...undoShape(drawing) }),
              "mod+shift+z": () => setDrawing({ ...drawing, ...redoShape(drawing) }),
            }),
          }),
        }
      : {},
    // One step back at a time: the pen, the note, the range playing, the open comment.
    onEscape: () => {
      if (drawing?.editing) cancelDrawing()
      else if (session.state.composer) closeComposer()
      else if (playWindow) session.closeWindow()
      else if (session.state.focus) session.clearFocus()
      else return false
      return true
    },
  })

  /** Runs `action` with a guest identity, asking for name + email first if this browser has none. */
  function withIdentity(reason: string, action: () => Promise<void>) {
    if (identity) {
      void action()
      return
    }
    setIdentityRequest({ reason, resume: action })
  }

  /** The stored guest session was rejected (expired / revoked) — forget it and ask again. */
  function reidentify(reason: string, action: () => Promise<void>) {
    storeGuestIdentity(slug, null)
    setIdentity(null)
    setIdentityRequest({ reason, resume: action })
  }

  async function download(target: ShareContentVersion) {
    try {
      const { data } = await getGuestDownloadUrl(slug, target.id)
      window.location.assign(data.url)
    } catch (err) {
      if (handleLinkLost(err)) return
      toast.add({ type: "error", title: "Couldn't download", description: describeGuestError(err, "Please try again.") })
    }
  }

  if (contentError && !content) {
    return (
      <GuestMessageCard
        icon={AlertTriangle}
        title="Couldn't load this review"
        description={contentError}
        actionLabel="Try again"
        onAction={() => setContentToken((t) => t + 1)}
      />
    )
  }
  if (!content) return <GuestCenteredSpinner />
  if (!asset || !version) {
    return (
      <GuestMessageCard
        title="Nothing to review yet"
        description="Your contact hasn't added anything to this link yet. Check back later."
      />
    )
  }

  const stateCopy = REVIEW_STATE_COPY[version.reviewState]
  // "After approval" is decided per version; the other rules are the same for every cut on the link.
  const downloadableNow = content.downloadRule !== "AFTER_APPROVAL" || version.reviewState === "APPROVED"
  // Compare needs a second playable cut — only a link that shows every version has one.
  const compareVersions = versions.filter(
    (v) => v.id !== version.id && v.pipelineStatus === "READY" && v.mediaKind === "VIDEO"
  )
  const compareId =
    compareVersions.find((v) => v.id === compareVersionId)?.id ?? compareVersions[0]?.id ?? null
  const comparing = compareOn && compareVersions.length > 0

  // What's on the picture is read from the note and the playhead, never switched on and off. A new note starts clean, so
  // an open comment's drawing steps aside for it.
  const focusShapes = writing
    ? null
    : focusedDrawing(session.state.focus, { versionId, playheadMs, frameMs: toleranceMs, paused: !playing })
  const overlayShapes = draftDrawingShown(drawing, { playheadMs, toleranceMs, paused: !playing })
    ? drawing!.shapes
    : focusShapes

  const markers: TimelineMarker[] = isVideo
    ? filterThreads(threads, { status: commentFilter })
        .filter(({ root }) => root.timecodeMs !== null)
        .map(({ root }) => {
          const name = authorLabel(root)
          return {
            id: root.id,
            atMs: root.timecodeMs as number,
            durationMs: root.durationMs ?? null,
            title: `${name}: ${root.body ?? (root.attachments.length > 0 ? "Image" : "Drawing")}`,
            authorName: name,
            avatarUrl: null,
            resolved: root.resolvedAt !== null,
            client: root.guestName !== null || !!root.mine,
          }
        })
    : []

  // The timeline's two handles: the range being marked, or both at the note's moment while one is being written.
  const composerAtMs = composerDraft ? anchorOf(composerDraft, playheadMs) : playheadMs
  const barRange: TimeRange | null = section
    ? section.endMs !== null
      ? { startMs: section.startMs, endMs: section.endMs }
      : { startMs: Math.min(section.startMs, playheadMs), endMs: Math.max(section.startMs, playheadMs) }
    : writing
      ? { startMs: composerAtMs, endMs: composerAtMs }
      : null

  const toolButtons = canWrite ? (
    <>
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
      <PlayerTool icon={MessageSquare} label="Comment" active={writing} title="Comment at the playhead (C)" onClick={startComment} />
      <PlayerTool
        icon={PenLine}
        label={drawing?.editing ? "Done" : drawing && drawing.shapes.length > 0 ? "Edit drawing" : "Draw"}
        active={!!drawing?.editing}
        title="Draw on the frame (D)"
        onClick={toggleDraw}
      />
    </>
  ) : undefined

  return (
    <div className="flex w-full flex-1 flex-col gap-4 lg:min-h-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {asset.projectName && <p className="truncate text-xs text-muted-foreground">{asset.projectName}</p>}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="min-w-0 truncate font-heading text-2xl font-semibold text-foreground">
              {asset.taskTitle || asset.name}
            </h1>
            {content.showAllVersions && versions.length > 1 ? (
              <select
                value={version.id}
                onChange={(e) => selectVersion(e.target.value)}
                aria-label="Version"
                className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    V{v.versionNumber ?? "?"}
                    {v.id === asset.currentVersionId ? " (latest)" : ""}
                  </option>
                ))}
              </select>
            ) : (
              // The decision is on this exact cut — say which, so nobody approves the wrong file.
              version.versionNumber !== null && (
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                  V{version.versionNumber}
                </span>
              )
            )}
            <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", stateCopy.className)}>
              {stateCopy.label}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* VX-R02 — the agency's download rule. Under "after approval" the button arrives when this exact cut is
              approved, so say that rather than leaving a gap where a button used to be. */}
          {content.allowDownload && ready && downloadableNow && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void download(version)}>
              <Download className="size-3.5" />
              Download
            </Button>
          )}
          {content.allowDownload && ready && !downloadableNow && (
            <span className="text-xs text-muted-foreground">Downloadable once you approve this version.</span>
          )}
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={!ready || version.reviewState === "CHANGES_REQUESTED"}
            onClick={() => setDecisionOpen("REQUEST_CHANGES")}
          >
            <X className="size-3.5" />
            Request changes
          </Button>
          <Button
            size="sm"
            className="gap-1.5"
            disabled={!ready || version.reviewState === "APPROVED"}
            onClick={() => setDecisionOpen("APPROVE")}
          >
            <Check className="size-3.5" />
            Approve
          </Button>
        </div>
      </div>

      {reopenText && <ReopenNotice text={reopenText} />}

      {/* A personal link's contact hears through the channels the agency set up for them, not this email-code strip. */}
      {identity && !identity.invited && identity.email && (
        <EmailUpdatesStrip
          key={`${asset.id}:${identity.token}:${notificationsToken}`}
          slug={slug}
          assetId={asset.id}
          identity={identity}
          onLinkLost={handleLinkLost}
        />
      )}

      <div className="flex flex-1 flex-col gap-4 lg:min-h-0 lg:flex-row">
        {content.assets.length > 1 && (
          <nav aria-label="Items in this review" className="flex shrink-0 flex-col gap-1 lg:w-56 lg:overflow-y-auto">
            {content.assets.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setSelectedAssetId(a.id)
                  selectVersion(null)
                }}
                className={cn(
                  "truncate rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                  a.id === asset.id ? "bg-primary/10 font-medium text-primary" : "text-foreground"
                )}
              >
                {a.name}
              </button>
            ))}
          </nav>
        )}

        <div
          ref={stageColumnRef}
          className={cn("flex min-w-0 flex-1 flex-col gap-3 lg:min-h-0", fullscreen && "h-dvh gap-0 bg-black")}
        >
          <div
            className={cn(
              fullscreen && "min-h-0",
              comparing ? "grid flex-1 grid-cols-2 gap-2 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]" : "flex flex-1 lg:min-h-0"
            )}
          >
            <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5 lg:min-h-0", fullscreen && "min-h-0")}>
              {comparing && <span className="text-xs font-medium text-muted-foreground">V{version.versionNumber ?? "?"}</span>}
              <MediaStage
                key={version.id}
                slug={slug}
                version={version}
                attachVideo={attachVideo}
                playbackError={playbackError}
                fill={fullscreen}
                onTogglePlay={togglePlay}
                onLinkLost={handleLinkLost}
              >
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
                {drawing?.editing && (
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
                    <span className="text-xs text-muted-foreground">{formatClockMs(drawing.atMs)}</span>
                    <Button size="xs" variant="ghost" onClick={cancelDrawing}>
                      Cancel
                    </Button>
                    <Button size="xs" onClick={toggleDraw}>
                      Done
                    </Button>
                  </DrawingToolbar>
                )}
              </MediaStage>
            </div>
            {comparing && (
              <CompareStage
                key={version.id}
                slug={slug}
                versions={compareVersions}
                value={compareId!}
                onChange={setCompareVersionId}
                mainRef={videoRef}
                onLinkLost={handleLinkLost}
              />
            )}
          </div>

          {isVideo && ready && (
            <div className={cn("shrink-0 rounded-2xl border border-border bg-card", fullscreen && "rounded-none border-0")}>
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
                frameDurationMs={frameDurationMs}
                fps={
                  version.fpsNumerator && version.fpsDenominator
                    ? { numerator: version.fpsNumerator, denominator: version.fpsDenominator }
                    : null
                }
                onRangeChange={canWrite ? changeRange : undefined}
                tools={toolButtons}
                extra={
                  compareVersions.length > 0 ? (
                    <PlayerTool
                      icon={Columns2}
                      label="Compare"
                      active={compareOn}
                      title="Play this version next to an earlier one"
                      onClick={() => setCompareOn(!compareOn)}
                    />
                  ) : undefined
                }
                shortcuts={canWrite ? undefined : WATCHING_SHORTCUTS}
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
            </div>
          )}
        </div>

        <CommentsPanel
          key={version.id}
          slug={slug}
          version={version}
          allowComments={content.allowComments}
          identity={identity}
          threads={threads}
          loaded={comments !== null}
          loadError={commentsError?.versionId === versionId ? commentsError.message : null}
          threadListRef={threadListRef}
          composerRef={composerRef}
          note={{
            key: composerKey,
            draft: composerDraft,
            playheadMs,
            toleranceMs,
            playheadNow,
            change: changeNote,
            removeReply: (commentId) => session.removeDraft(draftKey(version.id, commentId)),
            retarget: () => composerKey && session.retarget(composerKey, playheadNow()),
            discard: discardNote,
            close: closeComposer,
            hold: () => session.holdComposer(version.id, stopForNote()),
            goTo: (ms) => userSeek(ms / 1000),
            addRange: addRangeAtPlayhead,
            clearRange: () => setSection(null),
            clearDrawing: () => setDrawing(null),
          }}
          activeCommentId={activeCommentId}
          filter={commentFilter}
          onFilterChange={setCommentFilter}
          onOpenNote={openNote}
          onReply={startReply}
          onCommentsChange={(change) =>
            setCommentsRead((read) => (read.versionId === version.id ? { ...read, list: change(read.list) } : read))
          }
          onSent={(key, comment, autoPaused) => {
            session.removeDraft(key)
            const root = comment.parentId ? comments?.find((c) => c.id === comment.parentId) : comment
            if (root) session.openNote(noteTargetOf(root), true)
            if (autoPaused) void videoRef.current?.play()
          }}
          withIdentity={withIdentity}
          reidentify={reidentify}
          onForgetIdentity={() => {
            storeGuestIdentity(slug, null)
            setIdentity(null)
            // The next person at this browser mustn't find what the last one was writing.
            session.clearDrafts()
          }}
          onCommentPosted={(comment: ReviewCommentResponse) => {
            // A client's comment on the cut they were sent restarts the T2 wait; other comments leave it as it was.
            if (comment.reopensAt) setReopensAt(comment.reopensAt)
          }}
          onLinkLost={handleLinkLost}
        />
      </div>

      {identityRequest && (
        <IdentityDialog
          slug={slug}
          reason={identityRequest.reason}
          onClose={() => setIdentityRequest(null)}
          onIdentified={(next) => {
            const resume = identityRequest.resume
            setIdentity(next)
            setIdentityRequest(null)
            void resume()
          }}
          onLinkLost={handleLinkLost}
        />
      )}

      {decisionOpen && (
        <DecisionDialog
          slug={slug}
          version={version}
          decision={decisionOpen}
          notesPending={reopenText !== null}
          withIdentity={withIdentity}
          reidentify={reidentify}
          onClose={() => setDecisionOpen(null)}
          onDone={() => {
            setDecisionOpen(null)
            setContentToken((t) => t + 1)
            // A decision note is saved as a comment.
            setCommentsToken((t) => t + 1)
            setNotificationsToken((t) => t + 1)
          }}
          onLinkLost={handleLinkLost}
        />
      )}
    </div>
  )
}

/**
 * T2 — "Your notes will be sent to the team at 08:35 (your time). Press Request changes to send now.", in the viewer's
 * own time zone. The board renders it only while that time is ahead (reopenNoticeText), and drops it once the notes went
 * to the team on their own.
 */
function ReopenNotice({ text }: { text: string }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
    >
      <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span>{text}</span>
    </p>
  )
}

function MediaStage({
  slug,
  version,
  attachVideo,
  playbackError,
  fill,
  onTogglePlay,
  onLinkLost,
  children,
}: {
  slug: string
  version: ShareContentVersion
  attachVideo: (element: HTMLVideoElement | null) => void
  playbackError: string | null
  /** Full screen: the stage takes all the room there is. */
  fill: boolean
  onTogglePlay: () => void
  onLinkLost: (err: unknown) => boolean
  /** Drawn over the picture (a drawing overlay, its toolbar). */
  children?: React.ReactNode
}) {
  const ready = version.pipelineStatus === "READY"
  const isVideo = version.mediaKind === "VIDEO"
  const versionId = version.id

  const [image, setImage] = useState<{ url: string } | { error: string } | null>(null)
  useEffect(() => {
    if (!ready || isVideo) return
    let cancelled = false
    getGuestImageViewUrl(slug, versionId)
      .then(({ data }) => {
        if (!cancelled) setImage({ url: data.url })
      })
      .catch((err) => {
        if (cancelled || onLinkLost(err)) return
        setImage({ error: describeGuestError(err, "Couldn't load the image.") })
      })
    return () => {
      cancelled = true
    }
  }, [slug, versionId, ready, isVideo, onLinkLost])

  const frame = cn(STAGE, "min-h-[320px] flex-1 lg:min-h-0")

  if (!ready) {
    return (
      <div className={cn(frame, "flex-col gap-2 bg-muted/60 text-center")}>
        {version.pipelineStatus === "FAILED" ? (
          <>
            <AlertTriangle className="size-7 text-destructive" />
            <p className="text-sm text-muted-foreground">This version couldn&apos;t be processed.</p>
          </>
        ) : (
          <>
            <Spinner className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">This version is still processing. Check back shortly.</p>
          </>
        )}
      </div>
    )
  }

  if (isVideo) {
    return (
      <VideoStage version={version} attachVideo={attachVideo} error={playbackError} fill={fill} onTogglePlay={onTogglePlay}>
        {children}
      </VideoStage>
    )
  }

  return (
    <div className={frame}>
      {image && "url" in image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.url} alt={version.fileName ?? "Image"} className="max-h-full max-w-full object-contain" />
      ) : image && "error" in image ? (
        <p className="px-6 text-center text-sm text-white/80">{image.error}</p>
      ) : (
        <Spinner className="size-6 text-white/70" />
      )}
    </div>
  )
}

/**
 * The video in the room it has: the picture is sized for the box it sits in, never for its own pixels, so a portrait cut
 * can't grow past the window and push the controls and the comment box out of reach. From `lg` up that box is whatever
 * the page leaves; below it, the box takes the picture's shape, up to 60% of the screen. The drawing overlay measures
 * the <video>, and this keeps that element exactly the size of the picture.
 */
function VideoStage({
  version,
  attachVideo,
  error,
  fill,
  onTogglePlay,
  children,
}: {
  version: ShareContentVersion
  attachVideo: (element: HTMLVideoElement | null) => void
  error: string | null
  fill: boolean
  onTogglePlay: () => void
  children?: React.ReactNode
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const stage = useBoxSize(stageRef)
  // The decoded picture, once there is one. It knows about a phone's rotation, which the stored size doesn't.
  const [picture, setPicture] = useState<{ width: number; height: number } | null>(null)
  const aspect = aspectOf(picture?.width ?? version.width, picture?.height ?? version.height)
  const fit = fitOne(stage.width, stage.height, aspect)

  return (
    <div
      ref={stageRef}
      data-testid="video-stage"
      className={cn(
        STAGE,
        "relative",
        fill
          ? "min-h-0 flex-1 rounded-none"
          : "aspect-(--media-aspect) max-h-[60dvh] w-full lg:aspect-auto lg:max-h-none lg:min-h-0 lg:flex-1"
      )}
      style={{ "--media-aspect": aspect } as React.CSSProperties}
    >
      {error ? (
        <p className="px-6 text-center text-sm text-white/80">{error}</p>
      ) : (
        <video
          ref={attachVideo}
          playsInline
          style={{ width: fit.width, height: fit.height }}
          onClick={onTogglePlay}
          onLoadedMetadata={(e) => {
            const { videoWidth: width, videoHeight: height } = e.currentTarget
            if (width > 0 && height > 0) setPicture({ width, height })
          }}
        />
      )}
      {!error && children}
    </div>
  )
}

/**
 * The second player of Compare: another cut of the same item, muted, following the main player's play / pause / seek
 * so both show the same moment.
 */
function CompareStage({
  slug,
  versions,
  value,
  onChange,
  mainRef,
  onLinkLost,
}: {
  slug: string
  versions: ShareContentVersion[]
  value: string
  onChange: (versionId: string) => void
  mainRef: React.RefObject<HTMLVideoElement | null>
  onLinkLost: (err: unknown) => boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const loadTicket = useCallback(async () => {
    try {
      return (await getGuestPlaybackTicket(slug, value)).data
    } catch (err) {
      if (onLinkLost(err)) throw new Error("This link isn't available anymore.")
      throw new Error(describeGuestError(err, "Couldn't load the video."))
    }
  }, [slug, value, onLinkLost])
  const error = useSignedHlsPlayback(ref, value, loadTicket)

  useEffect(() => {
    const main = mainRef.current
    if (!main) return
    const sync = () => {
      const other = ref.current
      if (other && Math.abs(other.currentTime - main.currentTime) > 0.2) other.currentTime = main.currentTime
    }
    const play = () => {
      sync()
      void ref.current?.play().catch(() => {})
    }
    const pause = () => {
      ref.current?.pause()
      sync()
    }
    main.addEventListener("play", play)
    main.addEventListener("pause", pause)
    main.addEventListener("seeked", sync)
    return () => {
      main.removeEventListener("play", play)
      main.removeEventListener("pause", pause)
      main.removeEventListener("seeked", sync)
    }
  }, [mainRef, value])

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:min-h-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Version to compare"
        className="h-6 w-fit rounded-md border border-border bg-background px-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {versions.map((v) => (
          <option key={v.id} value={v.id}>
            V{v.versionNumber ?? "?"}
          </option>
        ))}
      </select>
      <div className={cn(STAGE, "min-h-[320px] flex-1 lg:min-h-0")}>
        {error ? (
          <p className="px-6 text-center text-sm text-white/80">{error}</p>
        ) : (
          <video ref={ref} muted playsInline className="max-h-full max-w-full" />
        )}
      </div>
    </div>
  )
}

// ─── Comments ───
