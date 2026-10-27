"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Pencil, Reply, RotateCcw, Trash2, UserPlus } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { decodePortalText } from "@/lib/portal-text"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import {
  ApiError,
  assignTaskComment,
  createTaskComment,
  deleteTaskComment,
  editTaskComment,
  getMentionTargets,
  getTaskActivityFeed,
  markTaskCommentsRead,
  reopenTaskComment,
  resolveTaskComment,
  toggleCommentReaction,
} from "@/lib/api"
import type {
  CommentVisibility,
  MentionTargetResponse,
  StaffCommentResponse,
  TaskFeedItemResponse,
} from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { FormAlert } from "@/components/ui/form-alert"
import { Bubble, BubbleContent, BubbleReactions } from "@/components/ui/bubble"
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@/components/ui/message"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const QUICK_REACTIONS = ["👍", "🎉", "❤️", "👀"]

const VISIBILITY_ITEMS: { value: CommentVisibility; label: string }[] = [
  { value: "INTERNAL", label: "Internal only" },
  { value: "CLIENT", label: "Client-visible" },
]

function ChatIllustration() {
  return (
    <svg
      width="180"
      height="120"
      viewBox="0 0 180 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="size-auto"
    >
      {/* Left bubble */}
      <rect
        x="20"
        y="20"
        width="80"
        height="44"
        rx="12"
        className="fill-muted dark:fill-muted/60 stroke-border"
        strokeWidth="1.5"
      />
      {/* Left bubble tail */}
      <path
        d="M36 64 L32 76 L48 64"
        className="fill-muted dark:fill-muted/60 stroke-border"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Left bubble text lines */}
      <rect x="32" y="32" width="48" height="4" rx="2" className="fill-muted-foreground/20" />
      <rect x="32" y="42" width="36" height="4" rx="2" className="fill-muted-foreground/15" />
      {/* Left bubble avatar dot */}
      <circle cx="32" cy="52" r="3" className="fill-muted-foreground/12" />

      {/* Right bubble */}
      <rect
        x="80"
        y="50"
        width="80"
        height="40"
        rx="12"
        className="fill-primary/10 dark:fill-primary/15 stroke-primary/30"
        strokeWidth="1.5"
      />
      {/* Right bubble tail */}
      <path
        d="M144 90 L148 100 L132 90"
        className="fill-primary/10 dark:fill-primary/15 stroke-primary/30"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Right bubble text lines */}
      <rect x="92" y="62" width="52" height="4" rx="2" className="fill-primary/20" />
      <rect x="92" y="72" width="32" height="4" rx="2" className="fill-primary/15" />

      {/* Decorative dots */}
      <circle cx="14" cy="46" r="2" className="fill-muted-foreground/10" />
      <circle cx="168" cy="66" r="2" className="fill-primary/15" />
      <circle cx="110" cy="16" r="2.5" className="fill-muted-foreground/10" />
    </svg>
  )
}

interface CommentThread {
  root: StaffCommentResponse
  replies: StaffCommentResponse[]
}

function buildThreads(comments: StaffCommentResponse[]): CommentThread[] {
  const roots = comments.filter((c) => c.parentId === null)
  return roots
    .map((root) => ({
      root,
      replies: comments
        .filter((c) => c.parentId === root.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    }))
    .sort((a, b) => a.root.createdAt.localeCompare(b.root.createdAt))
}

function authorName(
  comment: StaffCommentResponse,
  members: WorkspaceMemberRow[],
  currentUserId?: string
): string {
  if (comment.authorUserId) {
    if (comment.authorUserId === currentUserId) return "You"
    const member = members.find((m) => m.userId === comment.authorUserId)
    return member ? memberDisplayName(member) : "Unknown"
  }
  if (comment.clientId !== null) return `Client #${comment.clientId}`
  return "Unknown"
}

/** Detects a trailing `@partial` token up to the cursor, for the @mention suggestion popup. */
function trailingMentionQuery(value: string, cursor: number): string | null {
  const uptoCursor = value.slice(0, cursor)
  const match = uptoCursor.match(/(?:^|\s)@([\w.-]*)$/)
  return match ? match[1] : null
}

interface CommentRowProps {
  comment: StaffCommentResponse
  authorLabel: string
  avatarLabel: string
  avatarUrl?: string | null
  isOwn: boolean
  canDelete: boolean
  members: WorkspaceMemberRow[]
  editing: boolean
  editDraft: string
  onReply: () => void
  onStartEdit: () => void
  onEditDraftChange: (value: string) => void
  onSubmitEdit: () => void
  onCancelEdit: () => void
  onDelete: () => void
  onReact: (emoji: string) => void
  onAssign: (assigneeUserId: string | null) => void
  onResolve: () => void
  onReopen: () => void
}

function CommentRow({
  comment,
  authorLabel,
  avatarLabel,
  avatarUrl,
  isOwn,
  canDelete,
  members,
  editing,
  editDraft,
  onReply,
  onStartEdit,
  onEditDraftChange,
  onSubmitEdit,
  onCancelEdit,
  onDelete,
  onReact,
  onAssign,
  onResolve,
  onReopen,
}: CommentRowProps) {
  const assignee = members.find((m) => m.userId === comment.actionAssignedToId)
  const resolved = Boolean(comment.actionResolvedAt)
  const activeReactions = Object.entries(comment.reactions).filter(([, count]) => count > 0)

  return (
    <Message align={isOwn ? "end" : "start"}>
      <MessageAvatar>
        <Avatar size="sm">
          <AvatarImage src={avatarUrl ?? undefined} alt={avatarLabel} />
          <AvatarFallback>{getInitials(avatarLabel)}</AvatarFallback>
        </Avatar>
      </MessageAvatar>
      <MessageContent>
        <MessageHeader className="gap-1.5">
          <span className="text-xs font-medium text-foreground">{authorLabel}</span>
          <Badge variant="outline" size="sm">
            {comment.visibility === "INTERNAL" ? "Internal" : "Client"}
          </Badge>
        </MessageHeader>

        {editing ? (
          <div className="flex w-64 flex-col gap-1.5">
            <textarea
              value={editDraft}
              onChange={(e) => onEditDraftChange(e.target.value)}
              rows={2}
              className="min-h-9 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <div className="flex justify-end gap-1.5">
              <Button variant="ghost" size="xs" onClick={onCancelEdit}>
                Cancel
              </Button>
              <Button size="xs" onClick={onSubmitEdit} disabled={!editDraft.trim()}>
                Save
              </Button>
            </div>
          </div>
        ) : (
          <Bubble variant={isOwn ? "default" : "muted"}>
            <BubbleContent>{decodePortalText(comment.body)}</BubbleContent>
            <BubbleReactions
              aria-label={
                activeReactions.length > 0
                  ? `Reactions: ${activeReactions.map(([emoji, count]) => `${emoji} ${count}`).join(", ")}`
                  : "Add a reaction"
              }
              className={cn(
                "gap-1",
                activeReactions.length === 0 && "opacity-0 transition-opacity group-hover/message:opacity-100"
              )}
            >
              {activeReactions.map(([emoji, count]) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onReact(emoji)}
                  className="inline-flex items-center gap-0.5 hover:opacity-70"
                >
                  <span>{emoji}</span>
                  <span className="text-[11px] text-muted-foreground">{count}</span>
                </button>
              ))}
              {QUICK_REACTIONS.filter((emoji) => !comment.reactions[emoji]).map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onReact(emoji)}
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

        {(comment.actionAssignedToId || comment.actionAssignedAt) && (
          <div
            className={cn(
              "mx-3 flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs",
              resolved
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
            )}
          >
            <span className="flex-1">
              Assigned to <span className="font-medium">{assignee ? memberDisplayName(assignee) : "someone"}</span>
              {resolved && " · Resolved"}
            </span>
            <button
              type="button"
              onClick={resolved ? onReopen : onResolve}
              className="inline-flex items-center gap-1 font-medium hover:underline"
            >
              {resolved ? (
                <>
                  <RotateCcw className="size-3" />
                  Reopen
                </>
              ) : (
                <>
                  <Check className="size-3" />
                  Resolve
                </>
              )}
            </button>
          </div>
        )}

        <MessageFooter className="gap-2">
          <span>{formatDateLabel(comment.createdAt)}</span>
          {comment.editedAt && <span>(edited)</span>}

          <button
            type="button"
            onClick={onReply}
            className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <Reply className="size-3" />
            Reply
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
                />
              }
            >
              <UserPlus className="size-3" />
              Assign
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              {members.map((m) => (
                <DropdownMenuItem key={m.userId} onClick={() => onAssign(m.userId)}>
                  {memberDisplayName(m)}
                </DropdownMenuItem>
              ))}
              {comment.actionAssignedToId && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onAssign(null)}>Unassign</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {isOwn && (
            <button
              type="button"
              onClick={onStartEdit}
              className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <Pencil className="size-3" />
              Edit
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-destructive"
            >
              <Trash2 className="size-3" />
              Delete
            </button>
          )}
        </MessageFooter>
      </MessageContent>
    </Message>
  )
}

interface TaskCommentsProps {
  taskId: string
  members: WorkspaceMemberRow[]
  isWorkspaceAdmin: boolean
  /** The docked chat window's fit: no "Comments & activity" label (its header names the task), tighter padding and a
   *  one-line composer. */
  compact?: boolean
}

export default function TaskComments({ taskId, members, isWorkspaceAdmin, compact = false }: TaskCommentsProps) {
  const { user: currentUser } = useCurrentUser()

  const [comments, setComments] = useState<StaffCommentResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [draft, setDraft] = useState("")
  // Team-only unless switched: a message reaches the client only when someone picks "Client-visible" on purpose. The
  // choice then stays for the next message.
  const [visibility, setVisibility] = useState<CommentVisibility>("INTERNAL")
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState("")

  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [mentionResults, setMentionResults] = useState<MentionTargetResponse[]>([])
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // A chat opens on its latest message and follows new ones down.
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTo({ top: list.scrollHeight })
  }, [comments.length, loading])

  async function loadFeed() {
    setLoading(true)
    setError(null)
    try {
      const res = await getTaskActivityFeed(taskId)
      setComments(
        res.data
          .filter((item): item is TaskFeedItemResponse & { comment: StaffCommentResponse } =>
            item.type === "COMMENT" && item.comment !== null
          )
          .map((item) => item.comment)
      )
      markTaskCommentsRead(taskId).catch(() => {
        // Non-fatal — the unread badge just won't clear this time.
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load comments.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    async function run() {
      await loadFeed()
    }
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId])

  useEffect(() => {
    if (mentionQuery === null) return
    let cancelled = false
    const timer = setTimeout(() => {
      getMentionTargets(taskId, mentionQuery)
        .then((res) => {
          if (!cancelled) setMentionResults(res.data)
        })
        .catch(() => {
          if (!cancelled) setMentionResults([])
        })
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [mentionQuery, taskId])

  function handleDraftChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value
    setDraft(value)
    setMentionQuery(trailingMentionQuery(value, e.target.selectionStart ?? value.length))
  }

  function selectMention(target: MentionTargetResponse) {
    const textarea = textareaRef.current
    const cursor = textarea?.selectionStart ?? draft.length
    const uptoCursor = draft.slice(0, cursor)
    const match = uptoCursor.match(/(?:^|\s)@([\w.-]*)$/)
    if (!match) return
    const start = cursor - match[1].length - 1
    const inserted = `@${target.username} `
    const next = `${draft.slice(0, start)}${inserted}${draft.slice(cursor)}`
    setDraft(next)
    setMentionQuery(null)
    requestAnimationFrame(() => {
      const pos = start + inserted.length
      textarea?.focus()
      textarea?.setSelectionRange(pos, pos)
    })
  }

  async function submitComment() {
    const body = draft.trim()
    if (!body) return
    setSubmitting(true)
    setError(null)
    try {
      await createTaskComment(taskId, { body, visibility, parentId: replyTo ?? undefined })
      setDraft("")
      setReplyTo(null)
      setMentionQuery(null)
      await loadFeed()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to post comment.")
    } finally {
      setSubmitting(false)
    }
  }

  function startEdit(comment: StaffCommentResponse) {
    setEditingId(comment.id)
    // The API stores bodies HTML-escaped and escapes again on save: edit the text as typed, or "&" becomes "&amp;amp;".
    setEditDraft(decodePortalText(comment.body))
  }

  async function submitEdit() {
    if (!editingId) return
    const body = editDraft.trim()
    if (!body) return
    try {
      await editTaskComment(editingId, { body })
      setEditingId(null)
      await loadFeed()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to edit comment.")
    }
  }

  async function handleDelete(commentId: string) {
    try {
      await deleteTaskComment(commentId)
      await loadFeed()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete comment.")
    }
  }

  async function handleReact(commentId: string, emoji: string) {
    try {
      await toggleCommentReaction(commentId, { emoji })
      await loadFeed()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to react.")
    }
  }

  async function handleAssign(commentId: string, assigneeUserId: string | null) {
    try {
      await assignTaskComment(commentId, { assigneeUserId })
      await loadFeed()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to assign.")
    }
  }

  async function handleResolve(commentId: string) {
    try {
      await resolveTaskComment(commentId)
      await loadFeed()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to resolve.")
    }
  }

  async function handleReopen(commentId: string) {
    try {
      await reopenTaskComment(commentId)
      await loadFeed()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reopen.")
    }
  }

  const threads = buildThreads(comments)
  const replyTarget = replyTo ? comments.find((c) => c.id === replyTo) : null

  function renderRow(comment: StaffCommentResponse) {
    const isOwn = comment.authorUserId === currentUser?.id
    const avatarMember = members.find((m) => m.userId === comment.authorUserId)
    // Avatar initials use the real name even for "You" — a label meant for the header text, not the avatar.
    const avatarName = isOwn
      ? currentUser?.displayName || currentUser?.username || "You"
      : authorName(comment, members, currentUser?.id)
    return (
      <CommentRow
        key={comment.id}
        comment={comment}
        authorLabel={authorName(comment, members, currentUser?.id)}
        avatarLabel={avatarName}
        avatarUrl={avatarMember?.avatarUrl ?? (isOwn ? currentUser?.avatarUrl : undefined)}
        isOwn={isOwn}
        canDelete={isOwn || isWorkspaceAdmin}
        members={members}
        editing={editingId === comment.id}
        editDraft={editDraft}
        onReply={() => setReplyTo(comment.id)}
        onStartEdit={() => startEdit(comment)}
        onEditDraftChange={setEditDraft}
        onSubmitEdit={submitEdit}
        onCancelEdit={() => setEditingId(null)}
        onDelete={() => handleDelete(comment.id)}
        onReact={(emoji) => handleReact(comment.id, emoji)}
        onAssign={(assigneeUserId) => handleAssign(comment.id, assigneeUserId)}
        onResolve={() => handleResolve(comment.id)}
        onReopen={() => handleReopen(comment.id)}
      />
    )
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-col", compact ? "gap-2.5 p-3" : "gap-3 p-3.5")}>
      {!compact && (
        <h3 className="shrink-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Comments &amp; activity
        </h3>
      )}

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {loading ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Loading…</p>
      ) : threads.length === 0 ? (
        <Empty className={cn("flex-1", compact && "border-0 p-4")}>
          <EmptyHeader>
            {/* The docked window is small — the words are enough there. */}
            {!compact && (
              <EmptyMedia>
                <ChatIllustration />
              </EmptyMedia>
            )}
            <EmptyTitle>No messages yet</EmptyTitle>
            <EmptyDescription>
              Start the conversation on this task. Messages will show up here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          {threads.map(({ root, replies }) => (
            <div key={root.id} className="group/message flex flex-col gap-3">
              {renderRow(root)}
              {replies.length > 0 && (
                <div className="ml-9 flex flex-col gap-3 border-l border-border pl-3">
                  {replies.map(renderRow)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-auto flex shrink-0 flex-col gap-2 border-t border-border pt-3">
        {replyTarget && (
          <div className="flex items-center justify-between rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
            <span className="truncate">
              Replying to{" "}
              <span className="font-medium text-foreground">
                {authorName(replyTarget, members, currentUser?.id)}
              </span>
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

        <div className="relative">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={handleDraftChange}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                submitComment()
              }
            }}
            placeholder={replyTarget ? "Write a reply... (@ to mention)" : "Write a message... (@ to mention)"}
            rows={compact ? 1 : 2}
            className="min-h-9 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          {mentionQuery !== null && mentionResults.length > 0 && (
            <div className="absolute bottom-full left-0 z-10 mb-1 w-56 rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
              {mentionResults.map((target) => (
                <button
                  key={target.userId}
                  type="button"
                  onClick={() => selectMention(target)}
                  className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                >
                  {target.displayName || target.username}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <Select
            items={VISIBILITY_ITEMS}
            value={visibility}
            onValueChange={(v) => v && setVisibility(v as CommentVisibility)}
          >
            <SelectTrigger className={cn("!h-7 rounded-lg border-border px-2.5", compact ? "w-36 text-xs" : "w-40")}>
              <SelectValue placeholder="Visibility..." />
            </SelectTrigger>
            <SelectContent>
              {VISIBILITY_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            size="sm"
            onClick={submitComment}
            disabled={submitting || !draft.trim()}
          >
            Send
          </Button>
        </div>
      </div>
    </div>
  )
}
