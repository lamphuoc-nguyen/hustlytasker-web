"use client"

/** The guest review page's comment column: the threads, one comment bubble and its
 *  attachments. Everything it can do arrives as a prop — the board owns the data. */
import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import {
  Check,
  Image as ImageIcon,
  ImagePlus,
  MessageSquare,
  PenLine,
  Pencil,
  Reply,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { formatClockMs } from "@/lib/format-timecode"
import { isImeKey } from "@/lib/ime"
import { drawingTooLarge, parseDrawing, toAnnotation } from "@/lib/review-drawing"
import { clampRangeToVersion } from "@/lib/review-range"
import type { DrawingShape } from "@/lib/review-drawing"
import {
  COMMENT_ATTACHMENT_ACCEPT,
  COMMENT_ATTACHMENT_MAX_COUNT,
  COMMENT_NOT_SENT,
  commentAttachmentProblem,
  isVoiceNote,
  uploadGuestCommentAttachment,
  uploadMissing,
} from "@/lib/review-comment-attachments"
import {
  ApiError,
  GUEST_IDENTITY_REQUIRED,
  addGuestReaction,
  createGuestComment,
  deleteGuestComment,
  editGuestComment,
  getGuestComments,
  guestAttachmentSrc,
  removeGuestReaction,
  setGuestThreadResolved,
} from "@/lib/api"
import type {
  ReviewCommentAttachment,
  ReviewCommentAttachmentInput,
  ReviewCommentResponse,
  ShareContentVersion,
} from "@/lib/api"
import type { StoredGuestIdentity } from "@/lib/api/guest-review"
import {
  COMPOSER_ID,
  QUICK_REACTIONS,
  describeGuestError,
  type PendingDrawing,
  type Section,
} from "@/components/review-share/guest-review-shared"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Bubble, BubbleContent, BubbleReactions } from "@/components/ui/bubble"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Message, MessageAvatar, MessageContent, MessageFooter } from "@/components/ui/message"
import { Marker, MarkerContent } from "@/components/ui/marker"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

interface Thread {
  root: ReviewCommentResponse
  replies: ReviewCommentResponse[]
}

function buildThreads(comments: ReviewCommentResponse[]): Thread[] {
  return comments
    .filter((c) => c.parentId === null)
    .map((root) => ({ root, replies: comments.filter((c) => c.parentId === root.id) }))
    .sort((a, b) => {
      const ta = a.root.timecodeMs ?? Number.POSITIVE_INFINITY
      const tb = b.root.timecodeMs ?? Number.POSITIVE_INFINITY
      return ta === tb ? a.root.createdAt.localeCompare(b.root.createdAt) : ta - tb
    })
}

/** Guests never see staff names — anything not written by a guest is "the team". */
function authorLabel(comment: ReviewCommentResponse): string {
  if (comment.mine) return "You"
  return comment.guestName ?? "Team"
}

export function CommentsPanel({
  slug,
  version,
  allowComments,
  identity,
  reloadToken = 0,
  currentTimeMs,
  onSeek,
  onComposerFocus,
  section,
  drawing,
  onExtrasPosted,
  onShowDrawing,
  withIdentity,
  reidentify,
  onForgetIdentity,
  onCommentPosted,
  onLinkLost,
}: {
  slug: string
  version: ShareContentVersion
  allowComments: boolean
  identity: StoredGuestIdentity | null
  /** Changes when the comments may have moved on the server (a decision's note): read them again. */
  reloadToken?: number
  currentTimeMs: number
  onSeek: (ms: number) => void
  /** The comment box took the cursor: the moment has to hold still while it's written. */
  onComposerFocus?: () => void
  /** The next top-level comment's range and drawing, made with the tools under the player. */
  section: Section | null
  drawing: PendingDrawing | null
  onExtrasPosted: () => void
  onShowDrawing: (commentId: string, atMs: number | null, shapes: DrawingShape[]) => void
  withIdentity: (reason: string, action: () => Promise<void>) => void
  reidentify: (reason: string, action: () => Promise<void>) => void
  onForgetIdentity: () => void
  /** A comment of this guest's was saved — the board re-reads when their notes reach the team (T2 `reopensAt`). */
  onCommentPosted?: (comment: ReviewCommentResponse) => void
  onLinkLost: (err: unknown) => boolean
}) {
  const [comments, setComments] = useState<ReviewCommentResponse[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [pinToTime, setPinToTime] = useState(true)
  const [replyTo, setReplyTo] = useState<ReviewCommentResponse | null>(null)
  const [posting, setPosting] = useState(false)
  const [postError, setPostError] = useState<string | null>(null)
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const attachmentInputRef = useRef<HTMLInputElement>(null)
  // What already reached storage: sending again after a failure uploads only the rest.
  const uploadedRef = useRef(new Map<File, ReviewCommentAttachmentInput>())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | "open" | "resolved">("all")

  const versionId = version.id
  const isVideo = version.mediaKind === "VIDEO"
  const canComment = allowComments && version.pipelineStatus === "READY"

  useEffect(() => {
    let cancelled = false
    getGuestComments(slug, versionId)
      .then(({ data }) => {
        if (!cancelled) setComments(data)
      })
      .catch((err) => {
        if (cancelled || onLinkLost(err)) return
        setLoadError(describeGuestError(err, "Couldn't load comments."))
      })
    return () => {
      cancelled = true
    }
  }, [slug, versionId, reloadToken, onLinkLost])

  const threads = useMemo(() => buildThreads(comments ?? []), [comments])
  const openCount = threads.filter((t) => !t.root.resolvedAt).length
  const shownThreads = threads.filter((t) =>
    filter === "all" ? true : filter === "open" ? !t.root.resolvedAt : !!t.root.resolvedAt
  )
  const isRoot = !replyTo
  // The range never ends past this version: the player's media length can run a few ms past the stored one, and the
  // server refuses a range that does (1295) — the same clamp as the staff page. Clamped to nothing, it is a point.
  const clampedSection =
    isRoot && isVideo && section?.endMs != null
      ? clampRangeToVersion({ startMs: section.startMs, endMs: section.endMs }, version.durationMs)
      : null
  const ranged = clampedSection?.range ?? null
  const sectionPointMs = clampedSection && !clampedSection.range ? clampedSection.pointMs : null
  const hasDrawing = isRoot && isVideo && !!drawing && drawing.shapes.length > 0

  function submit() {
    const body = draft.trim()
    if ((!body && pendingFiles.length === 0 && !hasDrawing) || posting) return
    if (hasDrawing && drawingTooLarge(drawing!.shapes)) {
      setPostError("That drawing is too detailed to save — undo a few shapes.")
      return
    }
    const files = pendingFiles
    // A top-level comment points at a section's range, else the drawing's frame, else (if pinned) the playhead.
    const payload = {
      versionId,
      body: body || undefined,
      parentId: replyTo?.id,
      timecodeMs: !isRoot || !isVideo
        ? undefined
        : ranged
          ? ranged.startMs
          : sectionPointMs != null
            ? sectionPointMs
            : hasDrawing
            ? drawing!.atMs
            : pinToTime
              ? currentTimeMs
              : undefined,
      durationMs: ranged ? ranged.endMs - ranged.startMs : undefined,
      annotation: hasDrawing ? toAnnotation(drawing!.shapes) : undefined,
    }
    const usedExtras = !!ranged || sectionPointMs != null || hasDrawing
    const reason = "Add your name so the team knows who left this comment."
    const send = async () => {
      setPosting(true)
      setPostError(null)
      try {
        // Uploading needs the guest session, which is why this only runs once a name is on file.
        const attachments = await uploadMissing(files, uploadedRef.current, (file) => uploadGuestCommentAttachment(slug, file))
        const { data } = await createGuestComment(slug, {
          ...payload,
          attachments: attachments.length > 0 ? attachments : undefined,
        })
        setComments((prev) => [...(prev ?? []), data])
        setDraft("")
        setReplyTo(null)
        setPendingFiles([])
        uploadedRef.current.clear()
        if (usedExtras) onExtrasPosted()
        onCommentPosted?.(data)
      } catch (err) {
        if (err instanceof ApiError && err.code === GUEST_IDENTITY_REQUIRED) {
          reidentify(reason, send)
        } else if (!onLinkLost(err)) {
          // fetch's TypeError ("Failed to fetch") names nothing a client can act on; our own upload errors do.
          setPostError(
            err instanceof TypeError
              ? COMMENT_NOT_SENT
              : !(err instanceof ApiError) && err instanceof Error
                ? err.message
                : describeGuestError(err, "Couldn't post your comment.")
          )
        }
      } finally {
        setPosting(false)
      }
    }
    withIdentity(reason, send)
  }

  function addPendingFiles(fileList: FileList | null) {
    if (!fileList) return
    const next = [...pendingFiles]
    let problem: string | null = null
    for (const file of Array.from(fileList)) {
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
    setPostError(problem)
    if (attachmentInputRef.current) attachmentInputRef.current.value = ""
  }

  function updateComment(commentId: string, change: (comment: ReviewCommentResponse) => ReviewCommentResponse) {
    setComments((prev) => prev?.map((c) => (c.id === commentId ? change(c) : c)) ?? prev)
  }

  async function runAction(commentId: string, run: () => Promise<void>, failureTitle: string) {
    setBusyId(commentId)
    try {
      await run()
    } catch (err) {
      if (onLinkLost(err)) return
      toast.add({ type: "error", title: failureTitle, description: describeGuestError(err, "Please try again.") })
    } finally {
      setBusyId(null)
    }
  }

  function react(comment: ReviewCommentResponse, emoji: string, reactedByMe: boolean) {
    const reason = "Add your name to react to comments."
    const send = async () => {
      setBusyId(comment.id)
      try {
        const { data } = reactedByMe
          ? await removeGuestReaction(slug, comment.id, emoji)
          : await addGuestReaction(slug, comment.id, emoji)
        updateComment(comment.id, (c) => ({ ...c, reactions: data }))
      } catch (err) {
        if (err instanceof ApiError && err.code === GUEST_IDENTITY_REQUIRED) {
          reidentify(reason, send)
        } else if (!onLinkLost(err)) {
          toast.add({
            type: "error",
            title: "Couldn't update your reaction",
            description: describeGuestError(err, "Please try again."),
          })
        }
      } finally {
        setBusyId(null)
      }
    }
    withIdentity(reason, send)
  }

  /** The client's side closes (or reopens) its own threads; the team's stay theirs. */
  function toggleResolved(comment: ReviewCommentResponse) {
    const reason = "Add your name so the team knows who marked this done."
    const send = async () => {
      setBusyId(comment.id)
      try {
        const { data } = await setGuestThreadResolved(slug, comment.id, !comment.resolvedAt)
        updateComment(comment.id, () => data)
      } catch (err) {
        if (err instanceof ApiError && err.code === GUEST_IDENTITY_REQUIRED) {
          reidentify(reason, send)
        } else if (!onLinkLost(err)) {
          toast.add({
            type: "error",
            title: "Couldn't update this comment",
            description: describeGuestError(err, "Please try again."),
          })
        }
      } finally {
        setBusyId(null)
      }
    }
    withIdentity(reason, send)
  }

  function actionsFor(comment: ReviewCommentResponse, hasReplies: boolean): GuestCommentActions {
    const drawingShown = isVideo ? parseDrawing(comment.annotation) : null
    return {
      busy: busyId === comment.id,
      canResolve: allowComments && comment.parentId === null && (comment.mine || comment.guestName !== null),
      onToggleResolved: () => toggleResolved(comment),
      onShowDrawing: drawingShown
        ? () => onShowDrawing(comment.id, comment.timecodeMs, drawingShown.items)
        : undefined,
      // Reacting, editing and deleting all count as commenting, which the link may turn off.
      canReact: allowComments,
      canModify: allowComments && Boolean(comment.mine),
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
        void runAction(
          comment.id,
          async () => {
            const { data } = await editGuestComment(slug, comment.id, body)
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
        void runAction(
          comment.id,
          async () => {
            await deleteGuestComment(slug, comment.id)
            setComments((prev) => prev?.filter((c) => c.id !== comment.id && c.parentId !== comment.id) ?? prev)
            setConfirmDeleteId(null)
            if (replyTo?.id === comment.id) setReplyTo(null)
          },
          "Couldn't delete your comment"
        ),
      onReact: (emoji, reactedByMe) => react(comment, emoji, reactedByMe),
    }
  }

  return (
    <aside className="flex max-h-[70dvh] shrink-0 flex-col rounded-2xl border border-border bg-card lg:max-h-none lg:min-h-0 lg:w-[360px]">
      <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <MessageSquare className="size-4" />
          Comments
        </h2>
        <div className="flex gap-1" role="group" aria-label="Show comments">
          {(
            [
              ["all", "All", threads.length],
              ["open", "Open", openCount],
              ["resolved", "Resolved", threads.length - openCount],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                "rounded-md px-2 py-1 text-xs font-medium transition-colors",
                filter === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label} <span className="tabular-nums">{count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {loadError ? (
          <p className="text-sm text-destructive">{loadError}</p>
        ) : !comments ? (
          <div className="flex justify-center py-8">
            <Spinner className="size-5 text-muted-foreground" />
          </div>
        ) : threads.length > 0 && shownThreads.length === 0 ? (
          <p className="mt-8 text-center text-sm text-muted-foreground">
            {filter === "open" ? "Nothing open — every comment is resolved." : "Nothing resolved yet."}
          </p>
        ) : threads.length === 0 ? (
          // WP3.D: the design system's Empty (title and one line), as on the staff review panel.
          <Empty className="mt-4 flex-none gap-3 p-4">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MessageSquare aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{canComment ? "No comments yet" : "No comments on this version."}</EmptyTitle>
              {canComment && isVideo && <EmptyDescription>Pause on a moment and leave a note.</EmptyDescription>}
            </EmptyHeader>
          </Empty>
        ) : (
          shownThreads.map(({ root, replies }) => (
            <div key={root.id} className="flex flex-col gap-2">
              <GuestCommentBubble
                comment={root}
                onSeek={isVideo ? onSeek : undefined}
                onReply={canComment ? () => setReplyTo(root) : undefined}
                actions={actionsFor(root, replies.length > 0)}
              />
              {replies.length > 0 && (
                <div className="ml-9 flex flex-col gap-2 border-l border-border pl-3">
                  {replies.map((reply) => (
                    <GuestCommentBubble key={reply.id} comment={reply} actions={actionsFor(reply, false)} />
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border p-3">
        {!allowComments ? (
          <p className="px-1 text-xs text-muted-foreground">Comments are turned off for this link.</p>
        ) : (
          <>
            {identity && (
              <p className="px-1 text-xs text-muted-foreground">
                Commenting as <span className="font-medium text-foreground">{identity.name}</span> ·{" "}
                <button type="button" onClick={onForgetIdentity} className="hover:text-foreground hover:underline">
                  Not you?
                </button>
              </p>
            )}
            {replyTo && (
              <div className="flex items-center justify-between rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
                <span className="truncate">
                  Replying to <span className="font-medium text-foreground">{authorLabel(replyTo)}</span>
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
              <textarea
                id={COMPOSER_ID}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onFocus={onComposerFocus}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !isImeKey(e)) {
                    e.preventDefault()
                    submit()
                  }
                }}
                disabled={!canComment}
                maxLength={5000}
                placeholder={
                  replyTo
                    ? "Write a reply..."
                    : ranged
                      ? `Add a comment on ${formatClockMs(ranged.startMs)} – ${formatClockMs(ranged.endMs)}...`
                      : hasDrawing
                        ? `Add a note to your drawing at ${formatClockMs(drawing!.atMs)}...`
                        : isVideo && pinToTime
                          ? `Add a comment at ${formatClockMs(currentTimeMs)}...`
                          : "Leave a comment..."
                }
                rows={2}
                className="min-h-9 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
              />
              <div className="mb-1 flex shrink-0 flex-col gap-1">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => attachmentInputRef.current?.click()}
                  disabled={!canComment || posting || pendingFiles.length >= COMMENT_ATTACHMENT_MAX_COUNT}
                  aria-label="Attach images"
                  title="Attach images"
                >
                  <ImagePlus className="size-3.5" />
                </Button>
                <Button
                  size="icon-sm"
                  onClick={submit}
                  disabled={(!draft.trim() && pendingFiles.length === 0 && !hasDrawing) || posting || !canComment}
                  aria-label="Send comment"
                >
                  {posting ? <Spinner className="size-3.5" /> : <Send className="size-3.5" />}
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
            {postError && <p className="px-1 text-xs text-destructive">{postError}</p>}
            {isVideo && !replyTo && canComment && !ranged && sectionPointMs == null && !hasDrawing && (
              <label className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground select-none">
                <input
                  type="checkbox"
                  checked={pinToTime}
                  onChange={(e) => setPinToTime(e.target.checked)}
                  className="size-3.5 accent-primary"
                />
                Pin to {formatClockMs(currentTimeMs)}
              </label>
            )}
          </>
        )}
      </div>
    </aside>
  )
}

interface GuestCommentActions {
  busy: boolean
  /** Resolve / reopen — top-level threads from the client's side. */
  canResolve: boolean
  onToggleResolved: () => void
  /** Present when the comment carries a drawing to show on the frame. */
  onShowDrawing?: () => void
  canReact: boolean
  /** Edit and delete — only this guest's own comments. */
  canModify: boolean
  hasReplies: boolean
  editing: boolean
  editDraft: string
  confirmingDelete: boolean
  onEditDraftChange: (value: string) => void
  onStartEdit: () => void
  onCancelEdit: () => void
  onSubmitEdit: () => void
  onAskDelete: () => void
  onCancelDelete: () => void
  onDelete: () => void
  onReact: (emoji: string, reactedByMe: boolean) => void
}

const FOOTER_BUTTON =
  "inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"

function GuestCommentBubble({
  comment,
  onSeek,
  onReply,
  actions,
}: {
  comment: ReviewCommentResponse
  onSeek?: (ms: number) => void
  onReply?: () => void
  actions: GuestCommentActions
}) {
  const name = authorLabel(comment)
  const fromTeam = !comment.guestName && !comment.mine
  const activeReactions = comment.reactions.filter((r) => r.count > 0)
  const unusedQuickReactions = QUICK_REACTIONS.filter((emoji) => !activeReactions.some((r) => r.emoji === emoji))

  return (
    <Message align={comment.mine ? "end" : "start"}>
      <MessageAvatar>
        <Avatar size="sm">
          <AvatarFallback className={cn(fromTeam && "bg-primary/10 text-primary-ink")}>{getInitials(name)}</AvatarFallback>
        </Avatar>
      </MessageAvatar>
      <MessageContent>
        <div className="flex items-center gap-1.5 px-1">
          <span className="text-xs font-medium text-foreground">{name}</span>
          <span className="text-xs text-muted-foreground">{fromTeam ? "Team" : "Client feedback"}</span>
          {comment.resolvedAt && (
            <span className="rounded bg-emerald-500/10 px-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-400">
              Resolved
            </span>
          )}
          {comment.timecodeMs !== null && (
            <Marker>
              <MarkerContent
                asChild
                onClick={onSeek ? () => onSeek(comment.timecodeMs as number) : undefined}
                className={cn("bg-primary/10 text-primary-ink", onSeek && "cursor-pointer hover:bg-primary/15")}
              >
                {comment.durationMs
                  ? `${formatClockMs(comment.timecodeMs)} – ${formatClockMs(comment.timecodeMs + comment.durationMs)}`
                  : formatClockMs(comment.timecodeMs)}
              </MarkerContent>
            </Marker>
          )}
        </div>

        {actions.editing ? (
          <div className="flex w-64 flex-col gap-1.5">
            <textarea
              autoFocus
              value={actions.editDraft}
              maxLength={5000}
              onChange={(e) => actions.onEditDraftChange(e.target.value)}
              rows={3}
              disabled={actions.busy}
              aria-label="Edit your comment"
              className="min-h-9 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <div className="flex justify-end gap-1.5">
              <Button variant="ghost" size="xs" onClick={actions.onCancelEdit} disabled={actions.busy}>
                Cancel
              </Button>
              <Button size="xs" onClick={actions.onSubmitEdit} disabled={actions.busy || !actions.editDraft.trim()}>
                Save
              </Button>
            </div>
          </div>
        ) : (
          <Bubble variant={comment.mine ? "default" : "muted"}>
            <BubbleContent>
              {comment.body || (
                <span className="italic opacity-70">{comment.attachments.length === 1 ? "Image" : "Images"}</span>
              )}
            </BubbleContent>
            {(actions.canReact || activeReactions.length > 0) && (
              <BubbleReactions
                aria-label={
                  activeReactions.length > 0
                    ? `Reactions: ${activeReactions.map((r) => `${r.emoji} ${r.count}`).join(", ")}`
                    : "Add a reaction"
                }
                className={cn(
                  "gap-1",
                  activeReactions.length === 0 && "opacity-0 transition-opacity group-hover/message:opacity-100"
                )}
              >
                {activeReactions.map((reaction) => (
                  <button
                    key={reaction.emoji}
                    type="button"
                    disabled={!actions.canReact || actions.busy}
                    aria-pressed={reaction.reactedByMe}
                    onClick={() => actions.onReact(reaction.emoji, reaction.reactedByMe)}
                    className={cn(
                      "inline-flex items-center gap-0.5 rounded-full px-1 hover:opacity-70 disabled:hover:opacity-100",
                      reaction.reactedByMe && "bg-primary/15"
                    )}
                  >
                    <span>{reaction.emoji}</span>
                    <span className="text-[11px] text-muted-foreground">{reaction.count}</span>
                  </button>
                ))}
                {actions.canReact &&
                  unusedQuickReactions.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      disabled={actions.busy}
                      onClick={() => actions.onReact(emoji, false)}
                      title={`React ${emoji}`}
                      className={cn(
                        activeReactions.length > 0 &&
                          "opacity-0 transition-opacity group-hover/message:opacity-60 hover:!opacity-100"
                      )}
                    >
                      {emoji}
                    </button>
                  ))}
              </BubbleReactions>
            )}
          </Bubble>
        )}

        {comment.attachments.length > 0 && (
          <div className={cn("flex flex-wrap gap-1.5 px-1", comment.mine && "justify-end")}>
            {comment.attachments.map((attachment) => (
              <GuestAttachmentThumb key={attachment.id} attachment={attachment} />
            ))}
          </div>
        )}

        <MessageFooter className="flex flex-wrap items-center gap-2">
          <span>{formatDateLabel(comment.createdAt)}</span>
          {comment.editedAt && <span>(edited)</span>}
          {actions.confirmingDelete ? (
            <>
              <span className="text-destructive">
                {actions.hasReplies ? "Delete it and its replies?" : "Delete your comment?"}
              </span>
              <button
                type="button"
                onClick={actions.onDelete}
                disabled={actions.busy}
                className={cn(FOOTER_BUTTON, "text-destructive hover:text-destructive")}
              >
                Delete
              </button>
              <button type="button" onClick={actions.onCancelDelete} disabled={actions.busy} className={FOOTER_BUTTON}>
                Cancel
              </button>
            </>
          ) : (
            <>
              {onReply && (
                <button type="button" onClick={onReply} className={FOOTER_BUTTON}>
                  <Reply className="size-3" />
                  Reply
                </button>
              )}
              {actions.canResolve && (
                <button
                  type="button"
                  onClick={actions.onToggleResolved}
                  disabled={actions.busy}
                  className={FOOTER_BUTTON}
                >
                  {comment.resolvedAt ? <RotateCcw className="size-3" /> : <Check className="size-3" />}
                  {comment.resolvedAt ? "Reopen" : "Resolve"}
                </button>
              )}
              {actions.onShowDrawing && (
                <button type="button" onClick={actions.onShowDrawing} className={FOOTER_BUTTON}>
                  <PenLine className="size-3" />
                  Drawing
                </button>
              )}
              {actions.canModify && !actions.editing && (
                <>
                  <button type="button" onClick={actions.onStartEdit} disabled={actions.busy} className={FOOTER_BUTTON}>
                    <Pencil className="size-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={actions.onAskDelete}
                    disabled={actions.busy}
                    className={cn(FOOTER_BUTTON, "hover:text-destructive")}
                  >
                    <Trash2 className="size-3" />
                    Delete
                  </button>
                </>
              )}
            </>
          )}
        </MessageFooter>
      </MessageContent>
    </Message>
  )
}

/**
 * The image endpoint only reads the link's unlock token from a header, which an `<img>` can't send — so on a
 * password-protected link the image fails to load and this falls back to the file name.
 */
function GuestAttachmentThumb({ attachment }: { attachment: ReviewCommentAttachment }) {
  const [broken, setBroken] = useState(false)
  const src = guestAttachmentSrc(attachment.url)

  if (isVoiceNote(attachment.mimeType)) {
    return <audio controls preload="none" src={src} className="h-8 w-60 max-w-full" aria-label="Voice note" />
  }

  if (broken) {
    return (
      <span
        title={attachment.fileName}
        className="inline-flex max-w-40 items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-1 text-xs text-muted-foreground"
      >
        <ImageIcon className="size-3 shrink-0" />
        <span className="truncate">{attachment.fileName}</span>
      </span>
    )
  }
  return (
    <a
      href={src}
      target="_blank"
      rel="noopener noreferrer"
      title={attachment.fileName}
      className="block overflow-hidden rounded-md border border-border"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- an API redirect to a short-lived storage link; next/image can't fetch it */}
      <img
        src={src}
        alt={attachment.fileName}
        loading="lazy"
        onError={() => setBroken(true)}
        className="h-20 max-w-32 object-cover"
      />
    </a>
  )
}
