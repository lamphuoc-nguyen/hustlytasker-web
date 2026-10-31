"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { MessageSquare, Send, SmilePlus } from "lucide-react"

import {
  getPortalComments,
  postPortalComment,
  togglePortalReaction,
} from "@/lib/api"
import { portalErrorMessage } from "@/lib/portal-errors"
import type { PortalCommentResponse, PortalTask } from "@/lib/api"
import { cn } from "@/lib/utils"
import { usePortal } from "@/lib/hooks/use-portal"
import { formatPortalDateTime } from "@/lib/portal-format"
import { decodePortalText } from "@/lib/portal-text"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import PortalConversation from "@/components/portal/portal-conversation"

const GENERAL = "__general__"

/** Kept short on purpose — a reaction row is a quick acknowledgement, not a keyboard. */
const QUICK_REACTIONS = ["👍", "🎉", "👀", "🙏"]

/**
 * The general conversation with the team (VX-D30), then one conversation per piece of work, picked on the left.
 *
 * Everything here is the client-visible feed only: the backend filters to
 * `visibility=CLIENT`, so the team's internal notes on the same task are not
 * merely hidden in the UI — they never reach the browser.
 */
export default function PortalCorrespondenceView() {
  const { tasks } = usePortal()
  // VX-D30: the general conversation with the team comes first and always exists — no work needs to be shared yet.
  const [activeId, setActiveId] = useState<string>(GENERAL)

  const selected = activeId === GENERAL ? null : (tasks.find((task) => task.id === activeId) ?? null)

  return (
    <div className="flex flex-col gap-6">
      <Header />
      {/* Wide screens: the page stops at the window (10.5rem = navbar 4 + main's padding 3 + the header 2 + the gap 1.5),
          so the list scrolls on its own and the open conversation never leaves the screen. */}
      <div className="grid gap-4 lg:h-[calc(100dvh-10.5rem)] lg:min-h-[28rem] lg:grid-cols-[18rem_1fr] lg:grid-rows-1">
        <ul className="flex h-fit max-h-64 flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card lg:max-h-full">
          <li>
            <button
              type="button"
              onClick={() => setActiveId(GENERAL)}
              className={cn(
                "flex w-full items-center gap-2 px-4 py-3 text-left text-sm transition-colors",
                activeId === GENERAL
                  ? "bg-primary/10 font-medium text-primary-ink"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <MessageSquare className="size-4 shrink-0" />
              General conversation
            </button>
          </li>
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => setActiveId(task.id)}
                className={cn(
                  "w-full px-4 py-3 text-left text-sm transition-colors",
                  task.id === activeId
                    ? "bg-primary/10 font-medium text-primary-ink"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span className="line-clamp-2">{task.title}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="h-[70dvh] min-w-0 lg:h-full">
          {selected ? <Thread key={selected.id} task={selected} /> : <PortalConversation />}
        </div>
      </div>
    </div>
  )
}

function Header() {
  return (
    <header className="flex items-center gap-1.5">
      <h1 className="font-heading text-2xl font-semibold text-foreground">Correspondence</h1>
      <HelpTip topic="Correspondence" content="Questions and notes, kept alongside the work they belong to." />
    </header>
  )
}

function Thread({ task }: { task: PortalTask }) {
  const { token, access } = usePortal()
  const [comments, setComments] = useState<PortalCommentResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const [reloadToken, setReloadToken] = useState(0)
  const reload = useCallback(() => setReloadToken((n) => n + 1), [])

  // `Thread` is keyed by task id upstream, so switching tasks remounts it and
  // `loading` is already true from its initial state — no reset needed here.
  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const { data } = await getPortalComments(token, task.id)
        if (cancelled) return
        setComments(data)
        setError(null)
      } catch (err) {
        if (cancelled) return
        setError(portalErrorMessage(err, "Couldn't load this conversation."))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [token, task.id, reloadToken])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [comments])

  async function handleSend() {
    setSending(true)
    try {
      const { data } = await postPortalComment(token, task.id, { body: draft })
      stickToBottom.current = true
      setComments((prev) => [...prev, data])
      setDraft("")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't send that message",
        description: portalErrorMessage(err, "Please try again."),
      })
    } finally {
      setSending(false)
    }
  }

  async function react(comment: PortalCommentResponse, emoji: string) {
    // Toggle locally first: the endpoint returns no body, so the alternative is
    // re-fetching the whole thread for a one-character change.
    setComments((prev) =>
      prev.map((c) => {
        if (c.id !== comment.id) return c
        const reactions = { ...c.reactions }
        const current = reactions[emoji] ?? 0
        if (current > 0) delete reactions[emoji]
        else reactions[emoji] = 1
        return { ...c, reactions }
      })
    )
    try {
      await togglePortalReaction(token, comment.id, emoji)
    } catch {
      // Put the truth back rather than leaving an optimistic lie on screen.
      reload()
    }
  }

  return (
    <section className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h2 className="truncate text-sm font-semibold text-foreground">{task.title}</h2>
      </header>

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
      >
        {loading ? (
          <>
            <Skeleton className="h-16 w-3/4" />
            <Skeleton className="h-16 w-2/3 self-end" />
          </>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : comments.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No messages yet. Start the conversation below.
          </p>
        ) : (
          comments.map((comment) => (
            <Message key={comment.id} comment={comment} onReact={access.canComment ? react : undefined} />
          ))
        )}
      </div>

      {!access.canComment ? (
        <p className="border-t border-border p-3 text-xs text-muted-foreground">
          Your link can read this conversation but not reply.
        </p>
      ) : (
      <div className="flex items-end gap-2 border-t border-border p-3">
        <textarea
          rows={2}
          maxLength={10000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && draft.trim()) {
              e.preventDefault()
              handleSend()
            }
          }}
          placeholder="Write a message..."
          className="min-w-0 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button
          size="icon"
          aria-label="Send message"
          disabled={sending || !draft.trim()}
          onClick={handleSend}
        >
          {sending ? <Spinner className="size-4" /> : <Send className="size-4" />}
        </Button>
      </div>
      )}
    </section>
  )
}

function Message({
  comment,
  onReact,
}: {
  comment: PortalCommentResponse
  /** Absent for a Viewer link: reactions show, but can't be added. */
  onReact?: (comment: PortalCommentResponse, emoji: string) => void
}) {
  const mine = comment.authorType === "CLIENT"
  const sentAt = formatPortalDateTime(comment.createdAt)
  const reactions = Object.entries(comment.reactions ?? {}).filter(([, count]) => count > 0)

  return (
    <div className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap",
          mine
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : "rounded-bl-sm bg-muted text-foreground"
        )}
      >
        {/* Comment bodies are stored HTML-escaped (PortalTextSanitizer). */}
        {decodePortalText(comment.body)}
      </div>

      <div className="flex items-center gap-1.5">
        <span className="text-xs text-muted-foreground">
          {mine ? "You" : "The team"}
          {sentAt && ` · ${sentAt}`}
          {comment.editedAt && " · edited"}
        </span>
        {reactions.map(([emoji, count]) => (
          <button
            key={emoji}
            type="button"
            disabled={!onReact}
            onClick={() => onReact?.(comment, emoji)}
            className="rounded-full border border-border bg-card px-1.5 py-0.5 text-[11px] transition-colors hover:bg-muted"
          >
            {emoji} {count}
          </button>
        ))}
        {onReact && <QuickReact comment={comment} onReact={onReact} />}
      </div>
    </div>
  )
}

function QuickReact({
  comment,
  onReact,
}: {
  comment: PortalCommentResponse
  onReact: (comment: PortalCommentResponse, emoji: string) => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <span className="relative">
      <button
        type="button"
        aria-label="Add a reaction"
        onClick={() => setOpen((v) => !v)}
        className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <SmilePlus className="size-3.5" />
      </button>
      {open && (
        <span className="absolute right-0 bottom-full z-10 mb-1 flex gap-0.5 rounded-full border border-border bg-popover p-1 shadow-md">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onReact(comment, emoji)
                setOpen(false)
              }}
              className="rounded-full px-1.5 py-0.5 text-sm transition-colors hover:bg-muted"
            >
              {emoji}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
