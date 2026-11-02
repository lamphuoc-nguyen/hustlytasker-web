"use client"

/** One comment in a review thread, and the shape of a thread. Split out of video-review-view
 *  because a comment answers to itself: it knows how to render, edit, react and reply, and the
 *  page around it only supplies the callbacks. */
import { Check, Download, MessageCircle, Mic, MoreHorizontal, Pencil, PenLine, Trash2 } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { isVoiceNote } from "@/lib/review-comment-attachments"
import { ApiError, reviewAttachmentSrc } from "@/lib/api"
import type { ReviewCommentResponse } from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PERSON_CHIP_TONES } from "@/components/ui/person-chip"
import { SourceChip, TimecodeChip } from "@/components/dashboard/review/feedback-cue-chips"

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
const ICON_BUTTON =
  "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
const FOOTER_BUTTON =
  "inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"

// Backend messages are Vietnamese; map the codes the comment endpoints return.
const REVIEW_COMMENT_ERRORS: Record<number, string> = {
  1144: "You no longer have access to this review.",
  1152: "This version is still processing.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to make changes.",
  1293: "Only a top-level comment can be resolved.",
  1294: "Write something or attach an image.",
  1295: "That moment is outside the video.",
  1296: "The comment you're replying to is gone.",
  1297: "An image didn't finish uploading. Remove it and try again.",
  1298: "Images can be at most 10 MB.",
  1299: "Only JPEG, PNG, WebP and GIF images can be attached.",
  1300: "That image is already on another comment.",
  1301: "Only the person who wrote a comment can edit it.",
  1302: "Only the author or an Owner or Supervisor of this folder can delete this comment.",
  1303: "That reaction isn't a valid emoji.",
}

export function reviewCommentErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return "Too many attempts in the last hour. Try again later."
    return (err.code !== undefined && REVIEW_COMMENT_ERRORS[err.code]) || err.message
  }
  // fetch's own TypeError ("Failed to fetch") names nothing a reviewer can act on.
  if (err instanceof TypeError) return "Couldn't reach the server. Check your connection and try again."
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
  variant = "card",
  highlighted = false,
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
  /** "card" stands on its own; "bare" sits inside a thread's card (the page draws the card). */
  variant?: "card" | "bare"
  /** The note the playhead is on (or was just picked on the timeline). */
  highlighted?: boolean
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
  const bare = variant === "bare"

  return (
    <article
      data-comment-id={comment.id}
      aria-label={`Comment by ${authorName}`}
      className={cn(
        "group/comment flex flex-col gap-2 transition-colors",
        !bare && "rounded-xl border bg-card p-3",
        !bare && (highlighted ? "border-primary/70 ring-1 ring-primary/30" : "border-border hover:border-foreground/20")
      )}
    >
      <div className="flex items-start gap-2.5">
        <Avatar size="sm" className="mt-0.5">
          <AvatarImage src={authorAvatarUrl || undefined} alt={authorName} />
          <AvatarFallback>{getInitials(authorName)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className={cn("truncate text-sm font-semibold", resolved && "text-muted-foreground")}>{authorName}</span>
            {/* E3/E5: who wrote it, as words at 12 px — "You" in the NavLink tone, the source as icon + word. */}
            {isOwn && (
              <Badge variant="outline" data-slot="you-tag" className={cn("h-5.5", PERSON_CHIP_TONES.you.chip)}>
                You
              </Badge>
            )}
            {isClient && <SourceChip source="client" />}
            {/* VX-E05: the team's QC layer — stored as internal, never returned on the client's review link. */}
            {!isClient && comment.internal && <SourceChip source="internal" />}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span title={new Date(comment.createdAt).toLocaleString()}>{shortDate(comment.createdAt)}</span>
            {comment.timecodeMs !== null && (
              <TimecodeChip
                startMs={comment.timecodeMs}
                endMs={comment.durationMs ? comment.timecodeMs + comment.durationMs : null}
                onSelect={() => onSeek(comment.timecodeMs as number)}
              />
            )}
            {comment.pageNumber != null && (
              <TimecodeChip
                page={comment.pageNumber}
                onSelect={onGoToPage ? () => onGoToPage(comment.pageNumber as number) : undefined}
              />
            )}
            {onShowDrawing && (
              <button
                type="button"
                onClick={onShowDrawing}
                title="Show the drawing on the frame"
                className="inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 text-xs font-medium text-primary-ink hover:bg-primary/10"
              >
                <PenLine className="size-3" />
                Drawing
              </button>
            )}
            {comment.editedAt && <span>(edited)</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {onReply && (
            <button type="button" onClick={onReply} title="Reply" aria-label="Reply" className={ICON_BUTTON}>
              <MessageCircle className="size-3.5" />
            </button>
          )}
          {(actions.canEdit || actions.canDelete) && !actions.editing && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<button type="button" aria-label="Comment actions" className={ICON_BUTTON} />}>
                <MoreHorizontal className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                {actions.canEdit && (
                  <DropdownMenuItem onClick={actions.onStartEdit} disabled={actions.busy}>
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                )}
                {actions.canDelete && (
                  <DropdownMenuItem variant="destructive" onClick={actions.onAskDelete} disabled={actions.busy}>
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {actions.canResolve && (
            <button
              type="button"
              onClick={actions.onToggleResolved}
              disabled={actions.busy}
              title={resolved ? "Reopen" : "Mark as resolved"}
              aria-label={resolved ? "Reopen" : "Mark as resolved"}
              aria-pressed={resolved}
              className={cn(
                "ml-0.5 inline-flex size-7 items-center justify-center rounded-md border transition-colors disabled:opacity-50",
                resolved
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-400"
                  : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
              )}
            >
              <Check className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {actions.editing ? (
        <div className="flex flex-col gap-1.5">
          <textarea
            autoFocus
            value={actions.editDraft}
            maxLength={COMMENT_BODY_MAX}
            onChange={(e) => actions.onEditDraftChange(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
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
        <p className={cn("text-sm break-words whitespace-pre-wrap", resolved ? "text-muted-foreground" : "text-foreground")}>
          {comment.body || (
            <span className="italic opacity-70">
              {comment.attachments.length > 0 ? (comment.attachments.length === 1 ? "Image" : "Images") : "Drawing"}
            </span>
          )}
        </p>
      )}

      {comment.attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {comment.attachments.map((attachment) => {
            const src = reviewAttachmentSrc(attachment.url)
            if (isVoiceNote(attachment.mimeType)) {
              return (
                <span key={attachment.id} className="flex w-full max-w-72 items-center gap-2 rounded-lg border border-border bg-muted/40 px-2 py-1.5">
                  <Mic className="size-3.5 shrink-0 text-muted-foreground" />
                  <audio controls preload="none" src={src} className="h-8 min-w-0 flex-1" aria-label="Voice note" />
                  <a href={src} target="_blank" rel="noopener noreferrer" title="Download voice note" className="text-muted-foreground hover:text-foreground">
                    <Download className="size-3.5" />
                  </a>
                </span>
              )
            }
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

      <div
        aria-label={
          activeReactions.length > 0
            ? `Reactions: ${activeReactions.map((r) => `${r.emoji} ${r.count}`).join(", ")}`
            : "Add a reaction"
        }
        className={cn(
          "flex-wrap items-center gap-1 text-sm",
          activeReactions.length === 0 ? "hidden group-hover/comment:flex" : "flex"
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
              "inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px hover:bg-muted",
              reaction.reactedByMe ? "border-primary/40 bg-primary/10" : "border-border"
            )}
          >
            <span>{reaction.emoji}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{reaction.count}</span>
          </button>
        ))}
        {unusedQuickReactions.map((emoji) => (
          <button
            key={emoji}
            type="button"
            disabled={actions.busy}
            onClick={() => actions.onReact(emoji, false)}
            title={`React ${emoji}`}
            className="rounded-full px-1 opacity-0 transition-opacity group-hover/comment:opacity-60 hover:!opacity-100"
          >
            {emoji}
          </button>
        ))}
      </div>

      {actions.confirmingDelete && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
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
        </div>
      )}
    </article>
  )
}

/** "Sep 29" this year, "Sep 29, 2025" before it — the way the review panel dates a note. */
function shortDate(iso: string): string {
  const at = new Date(iso)
  const sameYear = at.getFullYear() === new Date().getFullYear()
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })
}

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
