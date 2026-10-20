"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import { Send } from "lucide-react"

import { getPortalConversation, postPortalConversation } from "@/lib/api"
import { portalErrorMessage } from "@/lib/portal-errors"
import type { PortalConversationMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { usePortal } from "@/lib/hooks/use-portal"
import { formatPortalDateTime } from "@/lib/portal-format"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"

/** How often the open conversation checks for the team's replies (there is no push channel). */
const POLL_MS = 15_000

/**
 * VX-D30 — the client's side of the brand's conversation with the team: not tied to one piece of work. The team sees
 * the same messages in Discussions ("Guests can see"). A view-only link reads but can't write.
 */
export default function PortalConversation() {
  const { token, access } = usePortal()
  const [messages, setMessages] = useState<PortalConversationMessage[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const refresh = useEffectEvent(async () => {
    if (document.hidden) return
    try {
      const { data } = await getPortalConversation(token)
      setMessages((prev) => {
        // Keep older pages already loaded; the newest page replaces the tail.
        if (!prev) return data.messages
        const newest = new Set(data.messages.map((m) => m.id))
        return [...prev.filter((m) => !newest.has(m.id)), ...data.messages].sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt)
        )
      })
      setHasMore((h) => (messages === null ? data.hasMore : h))
      setError(null)
    } catch (err) {
      if (messages === null) setError(portalErrorMessage(err, "Couldn't load the conversation."))
    }
  })

  // Same wrapper as the task lists: the fetch's setState lands after the await, not synchronously in the effect.
  useEffect(() => {
    async function run() {
      await refresh()
    }
    void run()
    const timer = setInterval(() => void refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [token])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  async function loadOlder() {
    const oldest = messages?.[0]?.createdAt
    if (!oldest) return
    setLoadingOlder(true)
    try {
      const { data } = await getPortalConversation(token, oldest)
      stickToBottom.current = false
      setMessages((prev) => {
        const known = new Set((prev ?? []).map((m) => m.id))
        return [...data.messages.filter((m) => !known.has(m.id)), ...(prev ?? [])]
      })
      setHasMore(data.hasMore)
    } catch {
      // The button stays; trying again is the recovery.
    } finally {
      setLoadingOlder(false)
    }
  }

  async function send() {
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    try {
      const { data } = await postPortalConversation(token, body)
      stickToBottom.current = true
      setMessages((prev) => [...(prev ?? []), data])
      setDraft("")
    } catch (err) {
      setError(portalErrorMessage(err, "Couldn't send — your message is still here."))
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="flex min-h-[26rem] flex-col overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex items-center gap-1.5 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-foreground">General conversation</h2>
        <HelpTip topic="General conversation" content="Anything not about one piece of work — the team reads it here." />
      </header>

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="flex max-h-[28rem] min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
      >
        {messages === null ? (
          error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : (
            <>
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="ml-auto h-10 w-1/2" />
            </>
          )
        ) : messages.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No messages yet. Start the conversation below.</p>
        ) : (
          <>
            {hasMore && (
              <Button variant="ghost" size="sm" className="self-center" disabled={loadingOlder} onClick={() => void loadOlder()}>
                {loadingOlder && <Spinner className="size-3.5" />}
                Load older messages
              </Button>
            )}
            {messages.map((m) => {
              const sentAt = formatPortalDateTime(m.createdAt)
              return (
                <div key={m.id} className={cn("flex flex-col gap-1", m.fromClient ? "items-end" : "items-start")}>
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap",
                      m.fromClient
                        ? "rounded-br-sm bg-primary text-primary-foreground"
                        : "rounded-bl-sm bg-muted text-foreground"
                    )}
                  >
                    {m.body}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {m.fromClient ? m.authorName || "You" : `${m.authorName} · the team`}
                    {sentAt && ` · ${sentAt}`}
                  </span>
                </div>
              )
            })}
          </>
        )}
      </div>

      {access.canComment ? (
        <div className="flex flex-col gap-1 border-t border-border p-3">
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              maxLength={4000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send()
                }
              }}
              placeholder="Write to the team..."
              className="min-w-0 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button size="icon" aria-label="Send message" disabled={sending || !draft.trim()} onClick={() => void send()}>
              {sending ? <Spinner className="size-4" /> : <Send className="size-4" />}
            </Button>
          </div>
          {error && messages !== null && <p className="text-xs text-destructive">{error}</p>}
        </div>
      ) : (
        <p className="border-t border-border p-3 text-xs text-muted-foreground">
          Your link can read this conversation but not reply.
        </p>
      )}
    </section>
  )
}
