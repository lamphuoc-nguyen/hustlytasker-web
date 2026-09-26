"use client"

/** One comment in a review thread, and the shape of a thread. Split out of video-review-view
 *  because a comment answers to itself: it knows how to render, edit, react and reply, and the
 *  page around it only supplies the callbacks. */
import { Fragment } from "react"
import { Check, Pencil, PenLine, Reply, RotateCcw, Trash2 } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { formatClock } from "@/lib/format-timecode"
import { ApiError, reviewAttachmentSrc } from "@/lib/api"
import type { ReviewCommentResponse } from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Bubble, BubbleContent, BubbleReactions } from "@/components/ui/bubble"
import { Message, MessageAvatar, MessageContent, MessageFooter } from "@/components/ui/message"
import { Marker, MarkerContent } from "@/components/ui/marker"

export interface CommentThread {
  root: ReviewCommentResponse
  replies: ReviewCommentResponse[]
}

export function buildThreads(comments: ReviewCommentResponse[]): CommentThread[] {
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

const QUICK_REACTIONS = ["👍", "🎉", "❤️", "👀"]
export const COMMENT_BODY_MAX = 5000
const FOOTER_BUTTON =
  "inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"

// Backend messages are Vietnamese; map the codes the comment endpoints return.
const REVIEW_COMMENT_ERRORS: Record<number, string> = {
  1144: "You no longer have access to this review.",
  1152: "This version is still processing.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Billing to make changes.",
  1293: "Only a top-level comment can be resolved.",
  1294: "Write something or attach an image.",
  1295: "That moment is outside the video.",
  1296: "The comment you're replying to is gone.",
  1297: "An image didn't finish uploading. Remove it and try again.",
  1298: "Images can be at most 10 MB.",
  1299: "Only JPEG, PNG, WebP and GIF images can be attached.",
  1300: "That image is already on another comment.",
  1301: "Only the person who wrote a comment can edit it.",
  1302: "Only the author or a workspace admin can delete this comment.",
  1303: "That reaction isn't a valid emoji.",
}

export function reviewCommentErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return "Too many attempts in the last hour. Try again later."
    return (err.code !== undefined && REVIEW_COMMENT_ERRORS[err.code]) || err.message
  }
  return err instanceof Error ? err.message : fallback
}

/** Everything a comment can do, prepared by the page for one comment. */
export interface CommentActions {
  busy: boolean
  canEdit: boolean
  canDelete: boolean
  /** Top-level comments only. */
  canResolve: boolean
  hasReplies: boolean
  editing: boolean
  editDraft: string
  confirmingDelete: boolean
  onEditDraftChange: (value: string) => void
  onStartEdit: () => void
  onSubmitEdit: () => void
  onCancelEdit: () => void
  onAskDelete: () => void
  onCancelDelete: () => void
  onDelete: () => void
  onToggleResolved: () => void
  onReact: (emoji: string, reactedByMe: boolean) => void
}

export function CommentBubble({
  comment,
  authorName,
  authorAvatarUrl,
  isClient = false,
  isOwn,
  onSeek,
  onGoToPage,
  onReply,
  onShowDrawing,
  actions,
}: {
  comment: ReviewCommentResponse
  authorName: string
  authorAvatarUrl?: string | null
  /** Written on the client's review link, not by a team member. */
  isClient?: boolean
  isOwn: boolean
  onSeek: (ms: number) => void
  /** VX-E07 — a PDF comment's page badge opens that page. */
  onGoToPage?: (page: number) => void
  onReply?: () => void
  /** Present when the comment carries a drawing this page can show on the frame. */
  onShowDrawing?: () => void
  actions: CommentActions
}) {
  const resolved = comment.resolvedAt !== null
  const activeReactions = comment.reactions.filter((r) => r.count > 0)
  const unusedQuickReactions = QUICK_REACTIONS.filter((emoji) => !activeReactions.some((r) => r.emoji === emoji))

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
          {isClient && (
            <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
              Client
            </span>
          )}
          {/* VX-E05: the team's QC layer — stored as internal, never returned on the client's review link. */}
          {!isClient && comment.internal && (
            <span
              className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
              title="Team only — the client never sees internal comments"
            >
              Internal
            </span>
          )}
          {resolved && (
            <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
              Resolved
            </span>
          )}
          {comment.pageNumber != null && (
            <Marker>
              <MarkerContent
                asChild
                onClick={() => onGoToPage?.(comment.pageNumber as number)}
                className="cursor-pointer bg-primary/10 text-primary hover:bg-primary/15"
              >
                Page {comment.pageNumber}
              </MarkerContent>
            </Marker>
          )}
          {comment.timecodeMs !== null && (
            <Marker>
              <MarkerContent
                asChild
                onClick={() => onSeek(comment.timecodeMs as number)}
                className="cursor-pointer bg-primary/10 text-primary hover:bg-primary/15"
              >
                {formatClock(comment.timecodeMs / 1000)}
                {comment.durationMs ? ` – ${formatClock((comment.timecodeMs + comment.durationMs) / 1000)}` : ""}
              </MarkerContent>
            </Marker>
          )}
          {onShowDrawing && (
            <button
              type="button"
              onClick={onShowDrawing}
              title="Show the drawing on the frame"
              className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary hover:bg-primary/15"
            >
              <PenLine className="size-3" />
              Drawing
            </button>
          )}
        </div>

        {actions.editing ? (
          <div className="flex w-64 flex-col gap-1.5">
            <textarea
              autoFocus
              value={actions.editDraft}
              maxLength={COMMENT_BODY_MAX}
              onChange={(e) => actions.onEditDraftChange(e.target.value)}
              rows={3}
              disabled={actions.busy}
              aria-label="Edit comment"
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
          <Bubble variant={isOwn ? "default" : "muted"}>
            <BubbleContent>
              {comment.body || (
                <span className="italic opacity-70">
                  {comment.attachments.length > 0 ? (comment.attachments.length === 1 ? "Image" : "Images") : "Drawing"}
                </span>
              )}
            </BubbleContent>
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
                  disabled={actions.busy}
                  aria-pressed={reaction.reactedByMe}
                  title={reaction.reactedByMe ? "Remove your reaction" : `React ${reaction.emoji}`}
                  onClick={() => actions.onReact(reaction.emoji, reaction.reactedByMe)}
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded-full px-1 hover:opacity-70",
                    reaction.reactedByMe && "bg-primary/15"
                  )}
                >
                  <span>{reaction.emoji}</span>
                  <span className="text-[11px] text-muted-foreground">{reaction.count}</span>
                </button>
              ))}
              {unusedQuickReactions.map((emoji) => (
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
          </Bubble>
        )}

        {comment.attachments.length > 0 && (
          <div className={cn("flex flex-wrap gap-1.5 px-1", isOwn && "justify-end")}>
            {comment.attachments.map((attachment) => {
              const src = reviewAttachmentSrc(attachment.url)
              return (
                <a
                  key={attachment.id}
                  href={src}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={attachment.fileName}
                  className="block overflow-hidden rounded-md border border-border"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- an authenticated API redirect to a short-lived storage link; next/image can't fetch it */}
                  <img src={src} alt={attachment.fileName} loading="lazy" className="h-20 max-w-32 object-cover" />
                </a>
              )
            })}
          </div>
        )}

        <MessageFooter className="flex flex-wrap items-center gap-2">
          <span>{formatDateLabel(comment.createdAt)}</span>
          {comment.editedAt && <span>(edited)</span>}
          {actions.confirmingDelete ? (
            <>
              <span className="text-destructive">
                {actions.hasReplies ? "Delete it and its replies?" : "Delete this comment?"}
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
                <button type="button" onClick={actions.onToggleResolved} disabled={actions.busy} className={FOOTER_BUTTON}>
                  {resolved ? <RotateCcw className="size-3" /> : <Check className="size-3" />}
                  {resolved ? "Reopen" : "Resolve"}
                </button>
              )}
              {actions.canEdit && !actions.editing && (
                <button type="button" onClick={actions.onStartEdit} disabled={actions.busy} className={FOOTER_BUTTON}>
                  <Pencil className="size-3" />
                  Edit
                </button>
              )}
              {actions.canDelete && (
                <button
                  type="button"
                  onClick={actions.onAskDelete}
                  disabled={actions.busy}
                  className={cn(FOOTER_BUTTON, "hover:text-destructive")}
                >
                  <Trash2 className="size-3" />
                  Delete
                </button>
              )}
            </>
          )}
        </MessageFooter>
      </MessageContent>
    </Message>
  )
}

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
