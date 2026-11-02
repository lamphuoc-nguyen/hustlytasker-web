"use client"

/** The guest review page's comment column: the threads, one comment bubble and its
 *  attachments. Everything it can do arrives as a prop — the board owns the data. */
import { useRef, useState } from "react"
import {
  Check,
  Image as ImageIcon,
  MessageSquare,
  PenLine,
  Pencil,
  Reply,
  RotateCcw,
  Trash2,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { formatClock, formatClockMs } from "@/lib/format-timecode"
import { drawingTooLarge, parseDrawing, toAnnotation } from "@/lib/review-drawing"
import { clampRangeToVersion } from "@/lib/review-range"
import { anchorOf, canRetarget, hasContent, type NoteDraft } from "@/lib/review-session"
import { isImeKey } from "@/lib/ime"
import { filterThreads, type CommentThread, type ThreadStatusFilter } from "@/lib/review-threads"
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
import { QUICK_REACTIONS, describeGuestError } from "@/components/review-share/guest-review-shared"
import ReviewComposer, { NoteChips } from "@/components/dashboard/review/review-composer"
import ReviewFilterBar from "@/components/dashboard/review/review-filter-bar"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Bubble, BubbleContent, BubbleReactions } from "@/components/ui/bubble"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Message, MessageAvatar, MessageContent, MessageFooter } from "@/components/ui/message"
import { Marker, MarkerContent } from "@/components/ui/marker"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

/** Guests never see staff names — anything not written by a guest is "the team". */
export function authorLabel(comment: ReviewCommentResponse): string {
  if (comment.mine) return "You"
  return comment.guestName ?? "Team"
}

/** The note in the composer, as the board holds it, and what can be done to it. */
export interface GuestNote {
  key: string | null
  draft: NoteDraft | null
  playheadMs: number
  toleranceMs: number
  /** The exact moment, for a write. */
  playheadNow: () => number
  change: (change: Partial<NoteDraft>) => void
  /** A thread went away: so did any reply still being written to it. */
  removeReply: (commentId: string) => void
  retarget: () => void
  discard: () => void
  close: () => void
  /** The text box took the cursor: the moment holds still. */
  hold: () => void
  goTo: (ms: number) => void
  addRange: () => void
  clearRange: () => void
  clearDrawing: () => void
}

export function CommentsPanel({
  slug,
  version,
  allowComments,
  identity,
  threads,
  loaded,
  loadError,
  threadListRef,
  composerRef,
  note,
  activeCommentId,
  filter,
  onFilterChange,
  onOpenNote,
  onReply,
  onCommentsChange,
  onSent,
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
  threads: CommentThread[]
  /** This version's comments have been read. */
  loaded: boolean
  loadError: string | null
  threadListRef?: React.RefObject<HTMLDivElement | null>
  composerRef?: React.RefObject<HTMLTextAreaElement | null>
  note: GuestNote
  activeCommentId: string | null
  /** Kept by the board: the timeline's markers go by it too. */
  filter: ThreadStatusFilter
  onFilterChange: (filter: ThreadStatusFilter) => void
  onOpenNote: (comment: ReviewCommentResponse) => void
  onReply: (commentId: string) => void
  onCommentsChange: (change: (comments: ReviewCommentResponse[]) => ReviewCommentResponse[]) => void
  /** Saved: the note is done, and if writing it is what stopped the video, it plays on. */
  onSent: (key: string, comment: ReviewCommentResponse, autoPaused: boolean) => void
  withIdentity: (reason: string, action: () => Promise<void>) => void
  reidentify: (reason: string, action: () => Promise<void>) => void
  onForgetIdentity: () => void
  /** A comment of this guest's was saved — the board re-reads when their notes reach the team (T2 `reopensAt`). */
  onCommentPosted?: (comment: ReviewCommentResponse) => void
  onLinkLost: (err: unknown) => boolean
}) {
  const [posting, setPosting] = useState(false)
  const [postError, setPostError] = useState<string | null>(null)
  // What already reached storage: sending again after a failure uploads only the rest.
  const uploadedRef = useRef(new Map<File, ReviewCommentAttachmentInput>())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const isVideo = version.mediaKind === "VIDEO"
  const canComment = allowComments && version.pipelineStatus === "READY"

  const openCount = threads.filter((t) => !t.root.resolvedAt).length
  const shownThreads = filterThreads(threads, { status: filter })
  const openNoteHidden = !!activeCommentId && !shownThreads.some((t) => t.root.id === activeCommentId)

  const draft = note.draft
  const body = draft?.body ?? ""
  const pendingFiles = draft?.files ?? NO_FILES
  const parentId = draft?.parentId ?? null
  const replyTo = parentId ? (threads.find((t) => t.root.id === parentId)?.root ?? null) : null
  const isRoot = parentId === null
  const section = isRoot && isVideo ? (draft?.section ?? null) : null
  const drawing = isRoot && isVideo ? (draft?.drawing ?? null) : null
  // The range never ends past this version: the player's media length can run a few ms past the stored one, and the
  // server refuses a range that does (1295) — the same clamp as the staff page. Clamped to nothing, it is a point.
  const clampedSection =
    section?.endMs != null ? clampRangeToVersion({ startMs: section.startMs, endMs: section.endMs }, version.durationMs) : null
  const ranged = clampedSection?.range ?? null
  const sectionPointMs = clampedSection && !clampedSection.range ? clampedSection.pointMs : null
  const hasDrawing = !!drawing && drawing.shapes.length > 0
  const canSend = canComment && !posting && (!!body.trim() || pendingFiles.length > 0 || hasDrawing)
  const atMs = hasDrawing ? drawing.atMs : draft ? anchorOf(draft, note.playheadMs) : note.playheadMs
  const pointed = isRoot && isVideo && !ranged && sectionPointMs == null

  function submit() {
    if (!draft || !note.key || !canSend) return
    if (hasDrawing && drawingTooLarge(drawing.shapes)) {
      setPostError("That drawing is too detailed to save — undo a few shapes.")
      return
    }
    const key = note.key
    const text = body.trim()
    const files = pendingFiles
    // A top-level comment points at a section's range, else the drawing's frame, else (if pinned) its moment.
    const payload = {
      versionId: draft.versionId,
      body: text || undefined,
      parentId: parentId ?? undefined,
      timecodeMs: !isRoot || !isVideo
        ? undefined
        : ranged
          ? ranged.startMs
          : sectionPointMs != null
            ? sectionPointMs
            : hasDrawing
              ? drawing.atMs
              : draft.general
                ? undefined
                : anchorOf(draft, note.playheadNow()),
      durationMs: ranged ? ranged.endMs - ranged.startMs : undefined,
      // A range's moment is its start; the drawing keeps its own frame, which can be anywhere inside it.
      annotation: hasDrawing ? toAnnotation(drawing.shapes, ranged ? drawing.atMs : undefined) : undefined,
    }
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
        onCommentsChange((prev) => [...prev, data])
        uploadedRef.current.clear()
        onSent(key, data, draft.autoPaused)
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
    note.change({ files: next, lostFiles: 0 })
    setPostError(problem)
  }

  function updateComment(commentId: string, change: (comment: ReviewCommentResponse) => ReviewCommentResponse) {
    onCommentsChange((prev) => prev.map((c) => (c.id === commentId ? change(c) : c)))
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
        if (data.resolvedAt) {
          toast.add({
            type: "success",
            title: "Marked as resolved",
            actionProps: { children: "Undo", onClick: () => toggleResolved(data) },
          })
        }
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
    return {
      busy: busyId === comment.id,
      canResolve: allowComments && comment.parentId === null && (comment.mine || comment.guestName !== null),
      onToggleResolved: () => toggleResolved(comment),
      onShowDrawing: isVideo && parseDrawing(comment.annotation) ? () => onOpenNote(comment) : undefined,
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
        const edited = editDraft.trim()
        if (!edited) return
        void runAction(
          comment.id,
          async () => {
            const { data } = await editGuestComment(slug, comment.id, edited)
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
            onCommentsChange((prev) => prev.filter((c) => c.id !== comment.id && c.parentId !== comment.id))
            setConfirmDeleteId(null)
            note.removeReply(comment.id)
          },
          "Couldn't delete your comment"
        ),
      onReact: (emoji, reactedByMe) => react(comment, emoji, reactedByMe),
    }
  }

  /** A click anywhere on a thread opens its comment. Its buttons keep their own jobs, and selecting text stays selecting. */
  function openFromThread(event: React.MouseEvent, comment: ReviewCommentResponse) {
    if ((event.target as Element).closest("button, a, input, textarea, audio")) return
    if (window.getSelection()?.toString()) return
    onOpenNote(comment)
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
              onClick={() => onFilterChange(key)}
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
      {filter !== "all" && (
        <ReviewFilterBar
          shown={shownThreads.length}
          total={threads.length}
          noteHidden={openNoteHidden}
          onShowNote={() => onFilterChange("all")}
          onClear={() => onFilterChange("all")}
        />
      )}

      <div ref={threadListRef} className="flex flex-1 flex-col gap-2 overflow-y-auto px-3 py-3">
        {loadError ? (
          <p className="text-sm text-destructive">{loadError}</p>
        ) : !loaded ? (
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
            <div
              key={root.id}
              data-thread-id={root.id}
              onClick={(event) => openFromThread(event, root)}
              className={cn(
                "flex cursor-pointer flex-col gap-2 rounded-xl p-1.5 transition-colors hover:bg-muted/40",
                activeCommentId === root.id && "bg-primary/5 ring-1 ring-primary/30"
              )}
            >
              <GuestCommentBubble
                comment={root}
                onOpen={isVideo ? () => onOpenNote(root) : undefined}
                onReply={canComment ? () => onReply(root.id) : undefined}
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

      <div className="flex shrink-0 flex-col gap-1 border-t border-border p-2">
        {!allowComments ? (
          <p className="px-1 py-1 text-xs text-muted-foreground">Comments are turned off for this link.</p>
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
            <ReviewComposer
              textareaRef={composerRef}
              autoFocus={false}
              title={replyTo ? `Reply to ${authorLabel(replyTo)}` : "Comment"}
              anchor={pointed ? formatClock(atMs / 1000) : null}
              mode={pointed && !hasDrawing ? (draft?.general ? "general" : "timecoded") : undefined}
              onModeChange={(mode) => note.change({ general: mode === "general" })}
              onTextFocus={note.hold}
              onAnchorClick={pointed ? () => note.goTo(atMs) : undefined}
              retargetLabel={
                draft && isVideo && canRetarget(draft, note.playheadMs, note.toleranceMs)
                  ? formatClockMs(note.playheadMs)
                  : null
              }
              onRetarget={note.retarget}
              onDiscard={hasContent(draft) ? note.discard : undefined}
              draft={body}
              onDraftChange={(next) => note.change({ body: next })}
              placeholder={
                replyTo
                  ? "Write a reply..."
                  : ranged
                    ? `Add a comment on ${formatClockMs(ranged.startMs)} – ${formatClockMs(ranged.endMs)}...`
                    : hasDrawing
                      ? `Add a note to your drawing at ${formatClockMs(drawing.atMs)}...`
                      : isVideo && !draft?.general
                        ? `Add a comment at ${formatClockMs(atMs)}...`
                        : "Leave a comment..."
              }
              maxLength={5000}
              posting={posting}
              disabled={!canComment}
              error={postError}
              canSend={canSend}
              pendingFiles={pendingFiles}
              attachAccept={COMMENT_ATTACHMENT_ACCEPT}
              canAttachMore={canComment && pendingFiles.length < COMMENT_ATTACHMENT_MAX_COUNT}
              onAddFiles={addPendingFiles}
              onRemoveFile={(index) => note.change({ files: pendingFiles.filter((_, i) => i !== index) })}
              chips={
                isRoot && isVideo && canComment ? (
                  <NoteChips
                    lostFiles={draft?.lostFiles}
                    range={section?.endMs != null ? { startMs: section.startMs, endMs: section.endMs } : null}
                    onAddRange={note.addRange}
                    onClearRange={note.clearRange}
                    shapeCount={hasDrawing ? drawing.shapes.length : 0}
                    onClearDrawing={note.clearDrawing}
                  />
                ) : null
              }
              onSubmit={submit}
              onClose={replyTo ? note.close : undefined}
              className="w-full max-w-none border-0 bg-transparent p-1 shadow-none"
            />
          </>
        )}
      </div>
    </aside>
  )
}

const NO_FILES: File[] = []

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
  onOpen,
  onReply,
  actions,
}: {
  comment: ReviewCommentResponse
  onOpen?: () => void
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
                onClick={onOpen}
                className={cn("bg-primary/10 text-primary-ink", onOpen && "cursor-pointer hover:bg-primary/15")}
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
              onKeyDown={(e) => {
                if (e.key !== "Escape" || isImeKey(e)) return
                e.stopPropagation()
                actions.onCancelEdit()
              }}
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
