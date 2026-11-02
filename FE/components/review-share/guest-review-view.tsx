"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  Check,
  Clock,
  Columns2,
  PenLine,
  Scan,
  Download,
  Lock,
  MessageSquare,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatClockMs } from "@/lib/format-timecode"
import { reopenNoticeText } from "@/lib/client-review-time"
import { useBoxSize } from "@/lib/hooks/use-box-size"
import { useNowAt } from "@/lib/hooks/use-now-at"
import {
  COMPOSER_ID,
  describeGuestError,
  type PendingDrawing,
  type Section,
} from "@/components/review-share/guest-review-shared"
import { CommentsPanel } from "@/components/review-share/guest-comments-panel"
import {
  DecisionDialog,
  EmailUpdatesStrip,
  IdentityDialog,
} from "@/components/review-share/guest-review-dialogs"
import { useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"
import {
} from "@/lib/review-comment-attachments"
import {
  ApiError,
  SHARE_EXPIRED,
  SHARE_PASSWORD_REQUIRED,
  SHARE_UNAVAILABLE,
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
import {
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { GuestCenteredSpinner, GuestFrame, GuestMessageCard } from "@/components/review-share/guest-frame"
import { aspectOf, fitOne } from "@/components/dashboard/review/compare-layout"
import DrawingOverlay from "@/components/dashboard/review/drawing-overlay"
import DrawingToolbar from "@/components/dashboard/review/drawing-toolbar"
import ToolButton from "@/components/dashboard/review/tool-button"
import {
  DRAWING_COLORS,
  DRAWING_STROKE_WIDTH,
  addShape,
  redoShape,
  undoShape,
  type DrawingShape,
  type DrawingTool,
} from "@/lib/review-drawing"

/** The link itself stopped working mid-session (e.g. the team uploaded a new cut, which revokes it). */
const LINK_LOST_CODES = new Set([SHARE_UNAVAILABLE, SHARE_EXPIRED, SHARE_PASSWORD_REQUIRED])

/** The black box a version plays in. */
const STAGE = "flex items-center justify-center overflow-hidden rounded-2xl bg-black"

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

  const videoRef = useRef<HTMLVideoElement>(null)
  const [currentTimeMs, setCurrentTimeMs] = useState(0)
  const [section, setSection] = useState<Section | null>(null)
  const [drawing, setDrawing] = useState<PendingDrawing | null>(null)
  const [drawColor, setDrawColor] = useState<string>(DRAWING_COLORS[0])
  const [drawTool, setDrawTool] = useState<DrawingTool>("pen")
  // A posted comment's drawing being looked at.
  const [shownDrawing, setShownDrawing] = useState<{ commentId: string; shapes: DrawingShape[] } | null>(null)
  const [compareOn, setCompareOn] = useState(false)
  const [compareVersionId, setCompareVersionId] = useState<string | null>(null)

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

  // Another cut on screen: a half-made section or drawing belonged to the previous one (adjusted during render).
  const versionKey = version?.id ?? null
  const [toolsVersion, setToolsVersion] = useState(versionKey)
  if (toolsVersion !== versionKey) {
    setToolsVersion(versionKey)
    setSection(null)
    setDrawing(null)
    setShownDrawing(null)
  }

  const playheadMs = () => Math.round((videoRef.current?.currentTime ?? 0) * 1000)

  function seek(ms: number) {
    if (videoRef.current) videoRef.current.currentTime = ms / 1000
  }

  /** Section → in-point at the playhead; press again at the out-point; a third press clears it. */
  function toggleSection() {
    const now = playheadMs()
    if (!section) {
      setSection({ startMs: now, endMs: null })
    } else if (section.endMs === null) {
      if (now === section.startMs) return
      setSection({ startMs: Math.min(now, section.startMs), endMs: Math.max(now, section.startMs) })
    } else {
      setSection(null)
    }
  }

  /** Draw → pen down on the paused frame; press again when done. A kept drawing reopens on its own frame. */
  function toggleDraw() {
    if (drawing?.editing) {
      setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
      return
    }
    videoRef.current?.pause()
    setShownDrawing(null)
    if (drawing) {
      seek(drawing.atMs)
      setDrawing({ ...drawing, editing: true })
    } else {
      setDrawing({ atMs: playheadMs(), shapes: [], redo: [], editing: true })
    }
  }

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

  const ready = version.pipelineStatus === "READY"
  const stateCopy = REVIEW_STATE_COPY[version.reviewState]
  // "After approval" is decided per version; the other rules are the same for every cut on the link.
  const downloadableNow = content.downloadRule !== "AFTER_APPROVAL" || version.reviewState === "APPROVED"
  // Compare needs a second playable cut — only a link that shows every version has one.
  const compareVersions = versions.filter(
    (v) => v.id !== version.id && v.pipelineStatus === "READY" && v.mediaKind === "VIDEO"
  )
  const compareId =
    compareVersions.find((v) => v.id === compareVersionId)?.id ?? compareVersions[0]?.id ?? null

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
                onChange={(e) => setSelectedVersionId(e.target.value)}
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
                  setSelectedVersionId(null)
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

        <div className="flex min-w-0 flex-1 flex-col gap-3 lg:min-h-0">
          <div
            className={
              compareOn && compareVersions.length > 0
                ? "grid flex-1 grid-cols-2 gap-2 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]"
                : "flex flex-1 lg:min-h-0"
            }
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:min-h-0">
              {compareOn && compareVersions.length > 0 && (
                <span className="text-xs font-medium text-muted-foreground">V{version.versionNumber ?? "?"}</span>
              )}
              <MediaStage
                key={version.id}
                slug={slug}
                version={version}
                videoRef={videoRef}
                onTimeUpdate={setCurrentTimeMs}
                onPlay={() => {
                  // Playing on finishes the drawing (kept for the comment) and hides a posted one.
                  if (drawing?.editing) setDrawing(drawing.shapes.length > 0 ? { ...drawing, editing: false } : null)
                  setShownDrawing(null)
                }}
                onLinkLost={handleLinkLost}
              >
                {(drawing?.editing || shownDrawing) && (
                  <DrawingOverlay
                    videoRef={videoRef}
                    shapes={drawing?.editing ? drawing.shapes : (shownDrawing?.shapes ?? [])}
                    editable={!!drawing?.editing}
                    tool={drawTool}
                    color={drawColor}
                    strokeWidth={DRAWING_STROKE_WIDTH}
                    onShapeAdd={(shape) => drawing && setDrawing({ ...drawing, ...addShape(drawing, shape) })}
                  />
                )}
              </MediaStage>
            </div>
            {compareOn && compareVersions.length > 0 && (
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

          {version.mediaKind === "VIDEO" && ready && (
            <div className="flex flex-wrap items-center gap-2">
              <ToolButton
                icon={MessageSquare}
                label="Comment"
                disabled={!content.allowComments}
                onClick={() => {
                  videoRef.current?.pause()
                  document.getElementById(COMPOSER_ID)?.focus()
                }}
              />
              {content.allowComments && (
                <>
                  <ToolButton
                    icon={Scan}
                    label={
                      !section
                        ? "Section"
                        : section.endMs === null
                          ? `From ${formatClockMs(section.startMs)} — set end`
                          : `${formatClockMs(section.startMs)} – ${formatClockMs(section.endMs)}`
                    }
                    active={!!section}
                    title={
                      !section
                        ? "Comment on a stretch of the video: mark where it starts"
                        : section.endMs === null
                          ? "Play or seek to where it ends, then press again"
                          : "Clear the section"
                    }
                    onClick={toggleSection}
                  />
                  <ToolButton
                    icon={PenLine}
                    label={drawing?.editing ? "Done drawing" : drawing ? "Edit drawing" : "Draw"}
                    active={!!drawing?.editing}
                    title="Draw on the paused frame — it's saved with your next comment"
                    onClick={toggleDraw}
                  />
                </>
              )}
              {compareVersions.length > 0 && (
                <ToolButton
                  icon={Columns2}
                  label="Compare"
                  active={compareOn}
                  title="Play this version next to an earlier one"
                  onClick={() => setCompareOn(!compareOn)}
                />
              )}
              {drawing?.editing && (
                <DrawingToolbar
                  className="ml-1 flex-wrap"
                  tool={drawTool}
                  onToolChange={setDrawTool}
                  color={drawColor}
                  onColorChange={setDrawColor}
                  canUndo={drawing.shapes.length > 0}
                  canRedo={drawing.redo.length > 0}
                  onUndo={() => setDrawing({ ...drawing, ...undoShape(drawing) })}
                  onRedo={() => setDrawing({ ...drawing, ...redoShape(drawing) })}
                >
                  <Button variant="ghost" size="sm" onClick={() => setDrawing(null)}>
                    Discard
                  </Button>
                </DrawingToolbar>
              )}
            </div>
          )}
        </div>

        <CommentsPanel
          key={version.id}
          slug={slug}
          version={version}
          allowComments={content.allowComments}
          identity={identity}
          reloadToken={commentsToken}
          currentTimeMs={currentTimeMs}
          onSeek={seek}
          onComposerFocus={() => videoRef.current?.pause()}
          section={section}
          drawing={drawing}
          onExtrasPosted={() => {
            setSection(null)
            setDrawing(null)
          }}
          onShowDrawing={(commentId, atMs, shapes) => {
            videoRef.current?.pause()
            if (atMs !== null) seek(atMs)
            // Same as pressing "Done drawing": an empty drawing is dropped, a real one is kept for the comment.
            setDrawing((d) => (d?.editing ? (d.shapes.length > 0 ? { ...d, editing: false } : null) : d))
            setShownDrawing({ commentId, shapes })
          }}
          withIdentity={withIdentity}
          reidentify={reidentify}
          onForgetIdentity={() => {
            storeGuestIdentity(slug, null)
            setIdentity(null)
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
  videoRef,
  onTimeUpdate,
  onPlay,
  onLinkLost,
  children,
}: {
  slug: string
  version: ShareContentVersion
  videoRef: React.RefObject<HTMLVideoElement | null>
  onTimeUpdate: (ms: number) => void
  onPlay?: () => void
  onLinkLost: (err: unknown) => boolean
  /** Drawn over the picture (a drawing overlay). */
  children?: React.ReactNode
}) {
  const ready = version.pipelineStatus === "READY"
  const isVideo = version.mediaKind === "VIDEO"
  const versionId = version.id

  const loadTicket = useCallback(async () => {
    try {
      return (await getGuestPlaybackTicket(slug, versionId)).data
    } catch (err) {
      if (onLinkLost(err)) throw new Error("This link isn't available anymore.")
      throw new Error(describeGuestError(err, "Couldn't load the video."))
    }
  }, [slug, versionId, onLinkLost])
  const playbackError = useSignedHlsPlayback(videoRef, ready && isVideo ? versionId : null, loadTicket)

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
      <VideoStage version={version} videoRef={videoRef} error={playbackError} onTimeUpdate={onTimeUpdate} onPlay={onPlay}>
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
  videoRef,
  error,
  onTimeUpdate,
  onPlay,
  children,
}: {
  version: ShareContentVersion
  videoRef: React.RefObject<HTMLVideoElement | null>
  error: string | null
  onTimeUpdate: (ms: number) => void
  onPlay?: () => void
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
      className={cn(STAGE, "relative aspect-(--media-aspect) max-h-[60dvh] w-full lg:aspect-auto lg:max-h-none lg:min-h-0 lg:flex-1")}
      style={{ "--media-aspect": aspect } as React.CSSProperties}
    >
      {error ? (
        <p className="px-6 text-center text-sm text-white/80">{error}</p>
      ) : (
        <video
          ref={videoRef}
          controls
          playsInline
          style={{ width: fit.width, height: fit.height }}
          onLoadedMetadata={(e) => {
            const { videoWidth: width, videoHeight: height } = e.currentTarget
            if (width > 0 && height > 0) setPicture({ width, height })
          }}
          onPlay={onPlay}
          onTimeUpdate={(e) => onTimeUpdate(Math.round(e.currentTarget.currentTime * 1000))}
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
