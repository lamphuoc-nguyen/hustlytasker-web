"use client"

import { Fragment, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  AtSign,
  Bold,
  Code,
  Eye,
  FolderKanban,
  Hash,
  Italic,
  Lock,
  MessagesSquare,
  Paperclip,
  SendHorizontal,
  Smile,
  Trash2,
  X,
} from "lucide-react"

import {
  ApiError,
  deleteDiscussionMessage,
  getDiscussionThread,
  markDiscussionRead,
  postDiscussionMessage,
} from "@/lib/api"
import type { DiscussionMessage, DiscussionThread, TaskListItemResponse } from "@/lib/api"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { discussionDraftKey } from "@/lib/discussion-drafts"

/** How often an open channel asks for new messages (there is no push channel). */
const POLL_MS = 8_000
const MAX_LENGTH = 4000
const MAX_REFS = 10
const EMOJI = ["👍", "🙏", "🎉", "✅", "👀", "🔥", "❤️", "😂", "🤔", "⚠️", "🚀", "💬"]

export type SyncState = "loading" | "synced" | "syncing" | "offline"

interface Draft {
  body: string
  mentionIds: string[]
  taskIds: string[]
  projectIds: number[]
}
const EMPTY_DRAFT: Draft = { body: "", mentionIds: [], taskIds: [], projectIds: [] }

/** Leaving a channel keeps what was typed, per channel and per browser (cleared on sign-out). */
const draftKey = discussionDraftKey

function readDraft(channelKey: string): Draft {
  try {
    const raw = localStorage.getItem(draftKey(channelKey))
    if (!raw) return EMPTY_DRAFT
    const d = JSON.parse(raw) as Partial<Draft>
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
    return {
      body: typeof d.body === "string" ? d.body : "",
      mentionIds: strings(d.mentionIds),
      taskIds: strings(d.taskIds),
      projectIds: Array.isArray(d.projectIds) ? d.projectIds.filter((x): x is number => typeof x === "number") : [],
    }
  } catch {
    return EMPTY_DRAFT
  }
}

function writeDraft(channelKey: string, draft: Draft) {
  try {
    const empty = !draft.body && !draft.mentionIds.length && !draft.taskIds.length && !draft.projectIds.length
    if (empty) localStorage.removeItem(draftKey(channelKey))
    else localStorage.setItem(draftKey(channelKey), JSON.stringify(draft))
  } catch {
    // Storage off (private window) — the draft just doesn't survive leaving.
  }
}

/** What the caret is typing right now: "@Te" asks for a teammate, "#GPT" for a brand, project or task. */
export interface SuggestionTrigger {
  kind: "@" | "#"
  query: string
  /** Index of the "@" / "#" in the text. */
  start: number
}

/**
 * The "@..." / "#..." being typed at the caret, or null. The mark has to open the text or follow whitespace (so an email
 * or "C#" never triggers); the query may hold spaces — people and projects have two-word names — up to a short length.
 */
export function findSuggestionTrigger(text: string, caret: number): SuggestionTrigger | null {
  const match = /(^|\s)([@#])([^\n@#]{0,40})$/.exec(text.slice(0, caret))
  if (!match || /^\s/.test(match[3])) return null
  return { kind: match[2] as "@" | "#", query: match[3], start: match.index + match[1].length }
}

export function initials(name: string) {
  return name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase()
}

function dayLabel(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return "Today"
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday"
  return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })
}

export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** A message's text as React nodes — never HTML: **bold**, _italic_, `code`, and @Name for the people it mentions. */
export function renderBody(body: string, mentionNames: string[]) {
  const names = mentionNames.filter(Boolean).sort((a, b) => b.length - a.length).map(escapeRegExp)
  const pattern = new RegExp(
    `(\\*\\*[^*\\n]+\\*\\*|_[^_\\n]+_|\`[^\`\\n]+\`${names.length > 0 ? `|@(?:${names.join("|")})` : ""})`,
    "g"
  )
  return body.split(pattern).map((part, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith("`")) {
      return (
        <code key={i} className="rounded bg-muted px-1 font-mono text-[12px]">
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith("@")) {
      return (
        <span key={i} className="font-medium text-primary-ink">
          {part}
        </span>
      )
    }
    return <em key={i}>{part.slice(1, -1)}</em>
  })
}

/** Who wrote a message, as a line shows it. */
export function authorName(m: DiscussionMessage) {
  if (m.mine) return "You"
  return m.author?.name ?? m.clientAuthor ?? "Former teammate"
}

/** A message's reference chips: tasks open in place (or their page), brands/projects link to the project page. */
export function MessageRefs({ message, onOpenTask }: { message: DiscussionMessage; onOpenTask: (id: string) => void }) {
  if (message.tasks.length === 0 && message.projects.length === 0) return null
  const chip = "flex max-w-full items-center gap-1 rounded-md border border-border bg-muted/50 px-1.5 py-0.5 text-xs hover:border-ring"
  const gone = "rounded-md border border-dashed border-border px-1.5 py-0.5 text-xs text-muted-foreground"
  return (
    <div className="flex flex-wrap gap-1">
      {message.projects.map((p) =>
        p.available ? (
          <Link key={`p${p.id}`} href={`/dashboard/projects/${p.id}`} className={chip}>
            <FolderKanban className="size-3 shrink-0 text-muted-foreground" />
            <span className="truncate">{p.name}</span>
          </Link>
        ) : (
          <span key={`p${p.id}`} className={gone}>
            Project no longer available
          </span>
        )
      )}
      {message.tasks.map((t) =>
        t.available ? (
          <button key={t.id} type="button" onClick={() => onOpenTask(t.id)} className={chip}>
            <Hash className="size-3 shrink-0 text-muted-foreground" />
            <span className="truncate">{t.title}</span>
          </button>
        ) : (
          <span key={t.id} className={gone}>
            Task no longer in this project
          </span>
        )
      )}
    </div>
  )
}

/** What '#' can reference: brands and projects of the agency, and (in a project's channels) its tasks. */
export interface ReferenceOptions {
  projects: { id: number; name: string; detail: string }[]
  tasks: TaskListItemResponse[]
}

/** Brands, then their projects/campaigns, from the client tree — the '#' list's brand and project groups. */
export function projectReferences(roots: ClientNode[]): ReferenceOptions["projects"] {
  return [
    ...roots.map((r) => ({ id: r.id, name: r.name, detail: "Brands" })),
    ...roots.flatMap((r) => r.children.map((c) => ({ id: c.id, name: `${c.name} · ${r.name}`, detail: "Projects" }))),
  ]
}

/**
 * One channel (VX-D29/D30): its messages, older pages on demand, polling while open, and the composer. Team-side only
 * — the portal has its own view of a client conversation. What's typed survives leaving, per channel.
 */
export default function ChannelThread({
  profileId,
  channelKey,
  members,
  currentUserId,
  references,
  onOpenTask,
  onRead,
  onLoaded,
  onSync,
  emptyTitle = "No messages yet",
  emptyHint,
}: {
  profileId: string
  channelKey: string
  members: WorkspaceMemberRow[]
  currentUserId: string | null
  references: ReferenceOptions
  onOpenTask: (taskId: string) => void
  /** Everything shown is read — unread badges can clear. */
  onRead?: () => void
  /** The channel as the server named it (title, who can see it). */
  onLoaded?: (thread: DiscussionThread) => void
  onSync?: (state: SyncState) => void
  emptyTitle?: string
  emptyHint: string
}) {
  const [messages, setMessages] = useState<DiscussionMessage[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sync, setSync] = useState<SyncState>("loading")
  const [guestsCanSee, setGuestsCanSee] = useState(false)
  const [isDirect, setIsDirect] = useState(false)
  const [draft, setDraft] = useState<Draft>(() => readDraft(channelKey))
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  // The "@"/"#" list under the caret, and the row the arrow keys are on.
  const [trigger, setTrigger] = useState<SuggestionTrigger | null>(null)
  const [activeSuggestion, setActiveSuggestion] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const stickToBottom = useRef(true)

  const reportSync = useEffectEvent((state: SyncState) => onSync?.(state))
  useEffect(() => reportSync(sync), [sync])

  const teammates = useMemo(() => members.filter((m) => m.userId !== currentUserId), [members, currentUserId])
  const memberName = useCallback(
    (id: string) => {
      const m = members.find((x) => x.userId === id)
      return m ? memberDisplayName(m) : null
    },
    [members]
  )

  useEffect(() => writeDraft(channelKey, draft), [channelKey, draft])

  const merge = useCallback((incoming: DiscussionMessage[]) => {
    if (incoming.length === 0) return
    setMessages((prev) => {
      const known = new Set(prev.map((m) => m.id))
      const fresh = incoming.filter((m) => !known.has(m.id))
      return fresh.length === 0 ? prev : [...prev, ...fresh]
    })
  }, [])

  const markRead = useEffectEvent(() => {
    markDiscussionRead(profileId, channelKey)
      .then(() => onRead?.())
      .catch(() => {})
  })
  const loaded = useEffectEvent((thread: DiscussionThread) => onLoaded?.(thread))

  // First page, then mark read.
  useEffect(() => {
    let cancelled = false
    getDiscussionThread(profileId, channelKey)
      .then(({ data }) => {
        if (cancelled) return
        setMessages(data.messages)
        setHasMore(data.hasMore)
        setGuestsCanSee(data.channel.guestsCanSee)
        setIsDirect(data.channel.kind === "DIRECT")
        setSync("synced")
        loaded(data)
        markRead()
      })
      .catch((err) => {
        if (cancelled) return
        setSync("offline")
        if (err instanceof ApiError && err.status === 404) setSendError("This conversation isn't available.")
      })
    return () => {
      cancelled = true
    }
  }, [profileId, channelKey])

  // Polling for what arrived since the newest message shown.
  const poll = useEffectEvent(async () => {
    if (document.hidden || sync === "loading") return
    const newest = messages.at(-1)?.createdAt
    setSync((s) => (s === "offline" ? s : "syncing"))
    try {
      const { data } = await getDiscussionThread(profileId, channelKey, newest ? { after: newest } : {})
      // `after` is inclusive, so the newest message shown comes back every time — only genuinely new ones count.
      const known = new Set(messages.map((m) => m.id))
      const fresh = data.messages.filter((m) => !known.has(m.id))
      merge(fresh)
      setSync("synced")
      if (fresh.some((m) => !m.mine)) markRead()
    } catch {
      setSync("offline")
    }
  })
  // Same pause-while-hidden behaviour as usePolling, written out here because `poll` is a
  // useEffectEvent and React only lets those be called from an Effect in their own component.
  // A thread left open in a background tab was the app's most frequent request, one every 8s.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
    }
    const start = () => {
      if (timer === null) timer = setInterval(() => void poll(), POLL_MS)
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void poll()
        start()
      } else {
        stop()
      }
    }
    if (document.visibilityState === "visible") start()
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  // Follow new messages when the reader is already at the bottom.
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  async function loadOlder() {
    const oldest = messages[0]?.createdAt
    if (!oldest) return
    setLoadingOlder(true)
    const el = scrollRef.current
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0
    try {
      const { data } = await getDiscussionThread(profileId, channelKey, { before: oldest })
      stickToBottom.current = false
      setMessages((prev) => {
        const known = new Set(prev.map((m) => m.id))
        return [...data.messages.filter((m) => !known.has(m.id)), ...prev]
      })
      setHasMore(data.hasMore)
      // Keep the reader's place once the older page is in.
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - fromBottom
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't load older messages",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setLoadingOlder(false)
    }
  }

  // ---- composer ----

  function insertAtCaret(text: string, wrap?: string) {
    const el = inputRef.current
    const start = el?.selectionStart ?? draft.body.length
    const end = el?.selectionEnd ?? draft.body.length
    const selected = draft.body.slice(start, end)
    const inserted = wrap ? `${wrap}${selected || text}${wrap}` : text
    const body = (draft.body.slice(0, start) + inserted + draft.body.slice(end)).slice(0, MAX_LENGTH)
    setDraft({ ...draft, body })
    requestAnimationFrame(() => {
      el?.focus()
      const caret = start + inserted.length
      el?.setSelectionRange(caret, caret)
    })
  }

  function mention(userId: string) {
    const name = memberName(userId)
    if (!name) return
    const el = inputRef.current
    const at = el?.selectionStart ?? draft.body.length
    const needsSpace = at > 0 && !/\s$/.test(draft.body.slice(0, at))
    const text = `${needsSpace ? " " : ""}@${name} `
    const body = (draft.body.slice(0, at) + text + draft.body.slice(at)).slice(0, MAX_LENGTH)
    setDraft({
      ...draft,
      body,
      mentionIds: draft.mentionIds.includes(userId) ? draft.mentionIds : [...draft.mentionIds, userId],
    })
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + text.length, at + text.length)
    })
  }

  function withReference(base: Draft, value: string): Draft {
    if (base.taskIds.length + base.projectIds.length >= MAX_REFS) return base
    if (value.startsWith("p:")) {
      const id = Number(value.slice(2))
      return base.projectIds.includes(id) ? base : { ...base, projectIds: [...base.projectIds, id] }
    }
    return base.taskIds.includes(value) ? base : { ...base, taskIds: [...base.taskIds, value] }
  }

  function reference(value: string) {
    setDraft(withReference(draft, value))
  }

  /** Takes the typed "@Te" / "#GPT" and turns it into what the buttons would have made: a mention, or a reference chip. */
  function pickSuggestion(id: string) {
    const el = inputRef.current
    if (!trigger) return
    const end = el?.selectionStart ?? draft.body.length
    const before = draft.body.slice(0, trigger.start)
    const after = draft.body.slice(end)
    setTrigger(null)
    if (trigger.kind === "@") {
      const name = memberName(id)
      if (!name) return
      const text = `@${name} `
      setDraft({
        ...draft,
        body: (before + text + after).slice(0, MAX_LENGTH),
        mentionIds: draft.mentionIds.includes(id) ? draft.mentionIds : [...draft.mentionIds, id],
      })
      requestAnimationFrame(() => {
        el?.focus()
        el?.setSelectionRange(before.length + text.length, before.length + text.length)
      })
      return
    }
    // A reference is a chip, not text: the "#..." that asked for it goes.
    setDraft({ ...withReference(draft, id), body: before + after })
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(before.length, before.length)
    })
  }

  async function send() {
    const body = draft.body.trim()
    if (!body || sending) return
    // Only the people still named in the text are mentioned — deleting "@An" un-mentions An.
    const mentionIds = draft.mentionIds.filter((id) => {
      const name = memberName(id)
      return name != null && body.includes(`@${name}`)
    })
    setSending(true)
    setSendError(null)
    try {
      const { data } = await postDiscussionMessage(profileId, channelKey, {
        body,
        mentionIds,
        taskIds: draft.taskIds,
        projectIds: draft.projectIds,
      })
      stickToBottom.current = true
      merge([data])
      setDraft(EMPTY_DRAFT)
      onRead?.()
    } catch (err) {
      setSendError(err instanceof ApiError ? err.message : "Couldn't send — your message is still here.")
    } finally {
      setSending(false)
    }
  }

  async function remove(message: DiscussionMessage) {
    try {
      await deleteDiscussionMessage(profileId, channelKey, message.id)
      setMessages((prev) => prev.filter((m) => m.id !== message.id))
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the message",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  const projectName = (id: number) => references.projects.find((p) => p.id === id)?.name ?? "Project"
  const taskTitle = (id: string) => references.tasks.find((t) => t.id === id)?.title ?? "Task"
  const referenceItems = [
    ...references.projects
      .filter((p) => !draft.projectIds.includes(p.id))
      .map((p) => ({ id: `p:${p.id}`, label: p.name, group: p.detail })),
    ...references.tasks
      .filter((t) => !draft.taskIds.includes(t.id))
      .map((t) => ({ id: t.id, label: t.title, group: "Tasks" })),
  ]
  // The same people and the same references the two buttons offer — typing never reaches further than they do.
  const suggestions = trigger
    ? (trigger.kind === "@"
        ? teammates.map((m) => ({ id: m.userId, label: memberDisplayName(m), group: undefined as string | undefined }))
        : referenceItems
      )
        .filter((i) => i.label.toLowerCase().includes(trigger.query.trim().toLowerCase()))
        .slice(0, 8)
    : []
  const activeIndex = Math.min(activeSuggestion, suggestions.length - 1)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3"
      >
        {sync === "loading" ? (
          <p className="m-auto flex items-center gap-1.5 text-sm text-muted-foreground">
            <Spinner className="size-3.5" /> Loading…
          </p>
        ) : messages.length === 0 ? (
          <div className="m-auto flex max-w-xs flex-col items-center gap-1.5 text-center">
            <MessagesSquare className="size-7 text-muted-foreground" aria-hidden />
            <p className="text-base font-semibold">{emptyTitle}</p>
            <p className="text-xs text-muted-foreground">{emptyHint}</p>
          </div>
        ) : (
          <>
            {hasMore && (
              <Button
                variant="ghost"
                size="xs"
                className="self-center"
                disabled={loadingOlder}
                onClick={() => void loadOlder()}
              >
                {loadingOlder && <Spinner className="size-3" />}
                Load older messages
              </Button>
            )}
            {messages.map((m, i) => {
              const prev = messages[i - 1]
              const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString()
              const sameAuthor =
                prev != null &&
                (prev.author?.userId ?? prev.clientAuthor) === (m.author?.userId ?? m.clientAuthor)
              const grouped =
                !newDay &&
                sameAuthor &&
                new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000
              const name = authorName(m)
              const fromClient = m.author == null && m.clientAuthor != null
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <p className="text-center text-xs font-medium text-muted-foreground">{dayLabel(m.createdAt)}</p>
                  )}
                  <article className={cn("group flex gap-2.5", grouped && "-mt-2")}>
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                        fromClient ? "bg-primary/15 text-primary-ink" : "bg-muted",
                        grouped && "invisible"
                      )}
                    >
                      {initials(m.author?.name ?? m.clientAuthor ?? "?")}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      {!grouped && (
                        <p className="flex flex-wrap items-baseline gap-1.5 text-xs">
                          <span className="font-semibold">{name}</span>
                          {fromClient && (
                            <span className="rounded bg-primary/10 px-1 text-xs font-medium text-primary-ink">Client</span>
                          )}
                          <time dateTime={m.createdAt} className="text-muted-foreground">
                            {timeLabel(m.createdAt)}
                          </time>
                        </p>
                      )}
                      <p className="text-sm break-words whitespace-pre-wrap">
                        {renderBody(m.body, m.mentions.map((p) => p.name))}
                      </p>
                      <MessageRefs message={m} onOpenTask={onOpenTask} />
                    </div>
                    {m.mine && (
                      <button
                        type="button"
                        aria-label="Delete message"
                        onClick={() => void remove(m)}
                        className="self-start rounded p-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </article>
                </Fragment>
              )
            })}
          </>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border p-3">
        {(draft.projectIds.length > 0 || draft.taskIds.length > 0) && (
          <div className="flex flex-wrap gap-1">
            {draft.projectIds.map((id) => (
              <DraftChip
                key={`p${id}`}
                icon={<FolderKanban className="size-3 shrink-0" />}
                label={projectName(id)}
                onRemove={() => setDraft({ ...draft, projectIds: draft.projectIds.filter((x) => x !== id) })}
              />
            ))}
            {draft.taskIds.map((id) => (
              <DraftChip
                key={id}
                icon={<Hash className="size-3 shrink-0" />}
                label={taskTitle(id)}
                onRemove={() => setDraft({ ...draft, taskIds: draft.taskIds.filter((x) => x !== id) })}
              />
            ))}
          </div>
        )}
        <div className="relative rounded-lg border border-border bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          {suggestions.length > 0 && (
            <ul
              id="composer-suggestions"
              role="listbox"
              aria-label={trigger?.kind === "@" ? "Teammates" : "Brands, projects and tasks"}
              className="absolute right-0 bottom-full left-0 z-10 mb-1 flex max-h-52 flex-col overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
            >
              {suggestions.map((item, index) => (
                <li
                  key={item.id}
                  id={`composer-suggestion-${index}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  // Mouse-down, not click: the textarea must keep its caret while the choice is made.
                  onMouseDown={(e) => {
                    e.preventDefault()
                    pickSuggestion(item.id)
                  }}
                  className={cn(
                    "flex cursor-pointer items-baseline gap-2 truncate rounded px-2 py-1.5 text-sm",
                    index === activeIndex ? "bg-muted" : "hover:bg-muted"
                  )}
                >
                  <span className="truncate">{item.label}</span>
                  {item.group && <span className="shrink-0 text-xs text-muted-foreground">{item.group}</span>}
                </li>
              ))}
            </ul>
          )}
          <textarea
            ref={inputRef}
            rows={2}
            maxLength={MAX_LENGTH}
            value={draft.body}
            aria-autocomplete="list"
            aria-controls={suggestions.length > 0 ? "composer-suggestions" : undefined}
            aria-activedescendant={suggestions.length > 0 ? `composer-suggestion-${activeIndex}` : undefined}
            onChange={(e) => {
              setDraft({ ...draft, body: e.target.value })
              setTrigger(findSuggestionTrigger(e.target.value, e.target.selectionStart))
              setActiveSuggestion(0)
              if (sendError) setSendError(null)
            }}
            onBlur={() => setTrigger(null)}
            onKeyDown={(e) => {
              const composing = e.nativeEvent.isComposing
              if (suggestions.length > 0 && !composing) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault()
                  const step = e.key === "ArrowDown" ? 1 : -1
                  setActiveSuggestion((activeIndex + step + suggestions.length) % suggestions.length)
                  return
                }
                if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
                  // Choosing from the list must not also send the message.
                  e.preventDefault()
                  pickSuggestion(suggestions[activeIndex].id)
                  return
                }
                if (e.key === "Escape") {
                  e.preventDefault()
                  setTrigger(null)
                  return
                }
              }
              if (e.key === "Enter" && !e.shiftKey && !composing) {
                e.preventDefault()
                void send()
              }
            }}
            placeholder={guestsCanSee ? "Write to the client and team..." : "Write a message..."}
            aria-label="Message"
            className="block max-h-40 w-full resize-none bg-transparent px-3 pt-2 text-sm outline-none placeholder:text-muted-foreground"
          />
          <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
            <ToolIcon label="Bold" onClick={() => insertAtCaret("bold", "**")}>
              <Bold />
            </ToolIcon>
            <ToolIcon label="Italic" onClick={() => insertAtCaret("italic", "_")}>
              <Italic />
            </ToolIcon>
            <ToolIcon label="Code" onClick={() => insertAtCaret("code", "`")}>
              <Code />
            </ToolIcon>
            <Popover>
              <PopoverTrigger render={<Button variant="ghost" size="icon-xs" aria-label="Emoji" title="Emoji" />}>
                <Smile />
              </PopoverTrigger>
              <PopoverContent side="top" align="start" className="w-auto p-1.5">
                <div className="grid grid-cols-6 gap-0.5">
                  {EMOJI.map((e) => (
                    <button
                      key={e}
                      type="button"
                      className="rounded p-1 text-lg hover:bg-muted"
                      onClick={() => insertAtCaret(e)}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
            <PickerPopover
              label="Mention a teammate"
              icon={<AtSign />}
              empty="No teammates to mention"
              items={teammates.map((m) => ({ id: m.userId, label: memberDisplayName(m) }))}
              onPick={mention}
            />
            <PickerPopover
              label="Reference a brand, project or task"
              icon={<Hash />}
              empty="Nothing to reference"
              items={referenceItems}
              onPick={reference}
            />
            <ToolIcon label="Attachments aren't supported in discussions yet" disabled>
              <Paperclip />
            </ToolIcon>
            <span
              className={cn(
                "ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs",
                guestsCanSee ? "bg-amber-500/15 text-amber-800 dark:text-amber-300" : "bg-muted text-muted-foreground"
              )}
              title={
                guestsCanSee
                  ? "The client reads this conversation on their portal"
                  : isDirect
                    ? "Only the two of you"
                    : "Clients and guests never see this channel"
              }
            >
              {guestsCanSee ? <Eye className="size-3" /> : <Lock className="size-3" />}
              {guestsCanSee ? "Guests can see" : isDirect ? "Private" : "Team only"}
            </span>
            <Button
              size="icon-sm"
              aria-label="Send message"
              disabled={sending || !draft.body.trim()}
              onClick={() => void send()}
            >
              {sending ? <Spinner className="size-3.5" /> : <SendHorizontal className="size-3.5" />}
            </Button>
          </div>
        </div>
        {sendError ? (
          <p className="text-xs text-destructive">{sendError}</p>
        ) : (
          <p className="hidden text-xs text-muted-foreground sm:block">
            Enter to send · Shift+Enter for a new line · @ a person · # a brand, project or task
          </p>
        )}
      </div>
    </div>
  )
}

function DraftChip({ icon, label, onRemove }: { icon: React.ReactNode; label: string; onRemove: () => void }) {
  return (
    <span className="flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs">
      {icon}
      <span className="truncate">{label}</span>
      <button type="button" aria-label={`Remove ${label}`} onClick={onRemove}>
        <X className="size-3" />
      </button>
    </span>
  )
}

function ToolIcon({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick?: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title={label}
      disabled={disabled}
      // Keep the textarea's selection when a format button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

/** A small searchable list above the composer — teammates for @; brands, projects and tasks for #. */
function PickerPopover({
  label,
  icon,
  empty,
  items,
  onPick,
}: {
  label: string
  icon: React.ReactNode
  empty: string
  items: { id: string; label: string; group?: string }[]
  onPick: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const shown = items.filter((i) => !needle || i.label.toLowerCase().includes(needle)).slice(0, 60)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
    >
      <PopoverTrigger render={<Button variant="ghost" size="icon-xs" aria-label={label} title={label} />}>
        {icon}
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-72 gap-1.5 p-1.5">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search…"
          className="h-8 rounded-md border border-border bg-background px-2 text-sm outline-none"
        />
        <ul className="flex max-h-60 flex-col overflow-y-auto">
          {shown.length === 0 ? (
            <li className="px-2 py-1.5 text-xs text-muted-foreground">{items.length === 0 ? empty : "No matches"}</li>
          ) : (
            shown.map((i, idx) => (
              <li key={i.id}>
                {i.group && i.group !== shown[idx - 1]?.group && (
                  <p className="px-2 pt-1.5 pb-0.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {i.group}
                  </p>
                )}
                <button
                  type="button"
                  className="w-full truncate rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    onPick(i.id)
                    setOpen(false)
                    setQuery("")
                  }}
                >
                  {i.label}
                </button>
              </li>
            ))
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
