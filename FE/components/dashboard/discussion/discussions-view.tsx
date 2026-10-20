"use client"

import { useEffect, useEffectEvent, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, AtSign, Activity, Eye, Folder, Globe, Lock, MessageCircle, Search, Users } from "lucide-react"

import {
  ApiError,
  getDiscussionActivity,
  getDiscussionChannels,
  getDiscussionMentions,
  getTasks,
  searchDiscussions,
} from "@/lib/api"
import type { DiscussionChannel, DiscussionChannelKind, DiscussionFeed, TaskListItemResponse } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { cn } from "@/lib/utils"
import { EmptyDiscussionsIllustration } from "@/components/dashboard/empty-discussions-illustration"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import ChannelThread, {
  MessageRefs,
  authorName,
  projectReferences,
  renderBody,
  timeLabel,
} from "@/components/dashboard/discussion/channel-thread"

/** How often the channel list refreshes its unread counts (the notification bell's pace). */
const CHANNELS_POLL_MS = 30_000

type Selection =
  | { type: "threads" }
  | { type: "activity" }
  | { type: "search"; q: string }
  | { type: "channel"; key: string }

const KIND_LABELS: Record<DiscussionChannelKind, string> = {
  PROJECT: "Project · Team only",
  CLIENT: "Client conversation",
  DIRECT: "Direct message",
  GLOBAL: "Everyone on the team",
}

/** The agency-wide team channel. */
const GLOBAL_KEY = "global"

/** What each feed holds — in the help tip next to its title. Threads and search also cover what their empty states said. */
const FEED_DESCRIPTIONS: Record<"threads" | "activity" | "search", string | string[]> = {
  threads: "When a teammate @mentions you, it shows up here. There are no reply threads yet — mentions are what land here.",
  activity: "The newest messages across every conversation you can see.",
  search: ["Messages containing this text, newest first.", "Search looks at message text."],
}
/**
 * The conversation header's tip names the feed itself, so it never shares a name with the Threads/Activity row's (?) in
 * the left column ("About Threads") while both are on screen.
 */
const FEED_TIP_LABELS: Record<"threads" | "activity" | "search", string> = {
  threads: "About the Threads feed",
  activity: "About the Activity feed",
  search: "About search results",
}

function selectionFrom(channel: string | null, view: string | null, q: string): Selection | null {
  if (channel) return { type: "channel", key: channel }
  if (view === "threads") return { type: "threads" }
  if (view === "activity") return { type: "activity" }
  if (view === "search" && q.trim().length >= 2) return { type: "search", q: q.trim() }
  return null
}

function hrefFor(sel: Selection) {
  switch (sel.type) {
    case "channel":
      return `/dashboard/discussions?channel=${encodeURIComponent(sel.key)}`
    case "search":
      return `/dashboard/discussions?view=search&q=${encodeURIComponent(sel.q)}`
    default:
      return `/dashboard/discussions?view=${sel.type}`
  }
}

/**
 * VX-D30 Discussions: the left column splits conversations by scope — Threads (your mentions), Activity (everything
 * new), then channels: projects (team only), brands' client conversations (the client sees those) and direct
 * messages. The search box filters the list, starts a conversation with any project, brand or teammate, and searches
 * message text. Team only; the portal has its own side of a client conversation.
 */
export default function DiscussionsView({
  initialChannel,
  initialView,
  initialQuery,
}: {
  initialChannel: string | null
  initialView: string | null
  initialQuery: string
}) {
  const router = useRouter()
  const { profile, workspaceId } = useActiveWorkspace()
  const profileId = profile?.id ?? null
  const { members } = useWorkspaceMembers(profileId, workspaceId)
  const { user: currentUser } = useCurrentUser()
  const { roots } = useClientTree()

  const [selection, setSelection] = useState<Selection | null>(() =>
    selectionFrom(initialChannel, initialView, initialQuery)
  )
  const [query, setQuery] = useState(initialView === "search" ? initialQuery : "")
  const [channels, setChannels] = useState<DiscussionChannel[] | null>(null)
  const [channelsError, setChannelsError] = useState<string | null>(null)
  const [titles, setTitles] = useState<Record<string, { title: string; guestsCanSee: boolean; kind: DiscussionChannelKind }>>({})

  function select(next: Selection) {
    setSelection(next)
    router.replace(hrefFor(next), { scroll: false })
  }

  // Channel list, refreshed for unread counts.
  const loadChannels = useEffectEvent(async () => {
    if (!profileId || document.hidden) return
    try {
      const { data } = await getDiscussionChannels(profileId)
      setChannels(data)
      setChannelsError(null)
    } catch (err) {
      setChannelsError(err instanceof ApiError ? err.message : "Couldn't load conversations.")
    }
  })
  useEffect(() => {
    if (!profileId) return
    // The fetch's setState lands after the await, not synchronously in the effect.
    async function run() {
      await loadChannels()
    }
    void run()
    const timer = setInterval(() => void loadChannels(), CHANNELS_POLL_MS)
    return () => clearInterval(timer)
  }, [profileId])

  // Nothing picked: land on Threads (the conversations that need you).
  const shown: Selection = selection ?? { type: "threads" }

  // Everything that can be started from the search box.
  const suggestions = useMemo(() => {
    const listed = new Set((channels ?? []).map((c) => c.key))
    const all: { key: string; title: string; kind: DiscussionChannelKind }[] = [
      // An internal brand (VX-E01) has no client to talk to.
      ...roots
        .filter((r) => r.raw.brandKind !== "INTERNAL")
        .map((r) => ({ key: `client:${r.id}`, title: r.name, kind: "CLIENT" as const })),
      ...roots.flatMap((r) => [
        { key: `project:${r.id}`, title: r.name, kind: "PROJECT" as const },
        ...r.children.map((c) => ({ key: `project:${c.id}`, title: `${c.name} · ${r.name}`, kind: "PROJECT" as const })),
      ]),
      ...members
        .filter((m) => m.userId !== currentUser?.id)
        .map((m) => ({ key: `dm:${m.userId}`, title: memberDisplayName(m), kind: "DIRECT" as const })),
    ]
    return all.filter((s) => !listed.has(s.key))
  }, [roots, members, currentUser?.id, channels])

  const needle = query.trim().toLowerCase()
  // Global has its own row under Activity, so the conversations list leaves it out.
  const visibleChannels = (channels ?? []).filter(
    (c) => c.key !== GLOBAL_KEY && (!needle || c.title.toLowerCase().includes(needle))
  )
  const startable = needle ? suggestions.filter((s) => s.title.toLowerCase().includes(needle)).slice(0, 8) : []

  const channelKey = shown.type === "channel" ? shown.key : null
  const listed = channelKey ? channels?.find((c) => c.key === channelKey) : undefined
  const suggested = channelKey ? suggestions.find((s) => s.key === channelKey) : undefined
  const header = channelKey
    ? {
        title:
          titles[channelKey]?.title ??
          listed?.title ??
          suggested?.title ??
          (channelKey === GLOBAL_KEY ? "Global" : "Conversation"),
        kind:
          titles[channelKey]?.kind ??
          listed?.kind ??
          suggested?.kind ??
          (channelKey === GLOBAL_KEY ? ("GLOBAL" as const) : ("PROJECT" as const)),
        guestsCanSee:
          titles[channelKey]?.guestsCanSee ?? listed?.guestsCanSee ?? (suggested?.kind === "CLIENT" ? true : false),
      }
    : null

  // A project or client channel can reference its tasks too.
  const channelClientId = channelKey && /^(project|client):\d+$/.test(channelKey) ? Number(channelKey.split(":")[1]) : null
  const [tasks, setTasks] = useState<{ clientId: number; items: TaskListItemResponse[] } | null>(null)
  useEffect(() => {
    if (!workspaceId || channelClientId == null) return
    let cancelled = false
    getTasks(workspaceId, { clientId: channelClientId, size: 200 })
      .then(({ data }) => {
        if (!cancelled) setTasks({ clientId: channelClientId, items: data.content })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [workspaceId, channelClientId])
  const references = useMemo(
    () => ({
      projects: projectReferences(roots),
      tasks: tasks && tasks.clientId === channelClientId ? tasks.items : [],
    }),
    [roots, tasks, channelClientId]
  )

  // A referenced task opens in the task view over this page — the conversation stays where it is underneath.
  const openTask = useOpenTask()
  const unreadByKey = useMemo(() => new Map((channels ?? []).map((c) => [c.key, c.unread])), [channels])
  // The Brands tree: every brand's conversation and each of its projects' channels, whether or not anyone has
  // written there yet — the reference lists them all, so there's always somewhere to start.
  const brandTree = roots.filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.children.some((c) => c.name.toLowerCase().includes(needle)))

  if (!profileId) {
    return <p className="text-sm text-muted-foreground">Loading…</p>
  }

  return (
    <div className="flex h-[calc(100dvh-7rem)] min-h-[28rem] flex-col gap-4">
      <h1 className="sr-only">Discussion</h1>
      <div className="flex min-h-0 flex-1 gap-4">
        {/* ---- the left column ---- */}
        <nav
          aria-label="Conversations"
          className={cn(
            "flex w-full shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-2 md:w-72",
            selection && "max-md:hidden"
          )}
        >
          <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-2.5">
            <Search className="size-3.5 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim().length >= 2) select({ type: "search", q: query.trim() })
              }}
              placeholder="Search discussions..."
              aria-label="Search discussions"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>

          <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
            <HintedListItem
              active={shown.type === "threads"}
              icon={<AtSign className="size-4" />}
              title="Threads"
              hint="Messages that mention you"
              onClick={() => select({ type: "threads" })}
            />
            <HintedListItem
              active={shown.type === "activity"}
              icon={<Activity className="size-4" />}
              title="Activity"
              hint="Everything new, all channels"
              onClick={() => select({ type: "activity" })}
            />
            <HintedListItem
              active={channelKey === GLOBAL_KEY}
              icon={<Globe className="size-4" />}
              title="Global"
              hint="Everyone on the team"
              unread={unreadByKey.get(GLOBAL_KEY) ?? 0}
              onClick={() => select({ type: "channel", key: GLOBAL_KEY })}
            />

            {needle.length >= 2 && (
              <ListItem
                active={shown.type === "search"}
                icon={<Search className="size-4" />}
                title={`Search messages for “${query.trim()}”`}
                subtitle="Press Enter"
                onClick={() => select({ type: "search", q: query.trim() })}
              />
            )}

            {/* With nothing written anywhere yet, the Brands tree below is where to start — no empty heading above it. */}
            {!(channels?.length === 0 && brandTree.length > 0 && !needle) && (
              <p className="mt-2 px-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                Conversations
              </p>
            )}
            {channels?.length === 0 && brandTree.length > 0 && !needle ? null : channels === null && !channelsError ? (
              <p className="flex items-center gap-1.5 px-2 py-1 text-xs text-muted-foreground">
                <Spinner className="size-3" /> Loading…
              </p>
            ) : channelsError ? (
              <p className="px-2 py-1 text-xs text-destructive">{channelsError}</p>
            ) : visibleChannels.length === 0 && !needle ? (
              <p className="px-2 py-1 text-xs text-muted-foreground">
                No conversations yet — search a project, brand or teammate to start one.
              </p>
            ) : (
              visibleChannels.map((c) => (
                <ListItem
                  key={c.key}
                  active={channelKey === c.key}
                  icon={<ChannelIcon kind={c.kind} />}
                  title={c.title}
                  subtitle={c.lastMessagePreview ?? KIND_LABELS[c.kind]}
                  detail={KIND_LABELS[c.kind]}
                  unread={c.unread}
                  onClick={() => select({ type: "channel", key: c.key })}
                />
              ))
            )}

            {brandTree.length > 0 && (
              <>
                <p className="mt-2 px-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Brands
                </p>
                {brandTree.map((brand) => {
                  // A client brand's own row is its client conversation; an internal one has no client, so its
                  // row is the brand's team channel.
                  const brandKey = brand.raw.brandKind === "INTERNAL" ? `project:${brand.id}` : `client:${brand.id}`
                  return (
                    <div key={brand.id} className="flex flex-col">
                      <TreeRow
                        active={channelKey === brandKey}
                        label={brand.name}
                        avatar
                        unread={unreadByKey.get(brandKey) ?? 0}
                        title={brand.raw.brandKind === "INTERNAL" ? "Team channel" : "Client conversation — the client reads this"}
                        onClick={() => select({ type: "channel", key: brandKey })}
                      />
                      {(brand.children.length > 0 ? brand.children : brand.raw.brandKind === "INTERNAL" ? [] : [brand]).map(
                        (project) => {
                          const key = `project:${project.id}`
                          return (
                            <TreeRow
                              key={key}
                              active={channelKey === key}
                              label={project.id === brand.id ? "Team channel" : project.name}
                              indent
                              unread={unreadByKey.get(key) ?? 0}
                              title="Project · Team only"
                              onClick={() => select({ type: "channel", key })}
                            />
                          )
                        }
                      )}
                    </div>
                  )
                })}
              </>
            )}

            {startable.length > 0 && (
              <>
                <p className="mt-2 px-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Start a conversation
                </p>
                {startable.map((s) => (
                  <ListItem
                    key={s.key}
                    active={channelKey === s.key}
                    icon={<ChannelIcon kind={s.kind} />}
                    title={s.title}
                    subtitle={KIND_LABELS[s.kind]}
                    onClick={() => select({ type: "channel", key: s.key })}
                  />
                ))}
              </>
            )}
          </div>
        </nav>

        {/* ---- the conversation ---- */}
        <section
          className={cn(
            "flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card",
            !selection && "max-md:hidden"
          )}
        >
          <header className="flex items-start gap-2 border-b border-border px-4 py-3">
            <Button
              variant="ghost"
              size="icon-sm"
              className="md:hidden"
              aria-label="Back to conversations"
              onClick={() => {
                setSelection(null)
                router.replace("/dashboard/discussions", { scroll: false })
              }}
            >
              <ArrowLeft className="size-4" />
            </Button>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="truncate text-base font-semibold">
                  {header
                    ? header.title
                    : shown.type === "threads"
                      ? "Threads"
                      : shown.type === "activity"
                        ? "Activity"
                        : `Search: “${shown.type === "search" ? shown.q : ""}”`}
                </h2>
                {shown.type !== "channel" && (
                  <HelpTip label={FEED_TIP_LABELS[shown.type]} content={FEED_DESCRIPTIONS[shown.type]} align="start" />
                )}
              </div>
              {header && <AudienceChip kind={header.kind} guestsCanSee={header.guestsCanSee} />}
            </div>
          </header>

          {channelKey ? (
            <ChannelThread
              key={channelKey}
              profileId={profileId}
              channelKey={channelKey}
              members={members}
              currentUserId={currentUser?.id ?? null}
              references={references}
              onOpenTask={openTask}
              onRead={() =>
                setChannels((prev) => prev?.map((c) => (c.key === channelKey ? { ...c, unread: 0 } : c)) ?? prev)
              }
              onLoaded={(thread) =>
                setTitles((prev) => ({
                  ...prev,
                  [channelKey]: {
                    title: thread.channel.title,
                    guestsCanSee: thread.channel.guestsCanSee,
                    kind: thread.channel.kind,
                  },
                }))
              }
              emptyHint={
                header?.guestsCanSee
                  ? "Messages here reach the client on their portal. Share updates, questions and decisions."
                  : "Share updates, questions and decisions with your team."
              }
            />
          ) : (
            <FeedPane
              key={shown.type === "search" ? `search:${shown.q}` : shown.type}
              profileId={profileId}
              selection={shown}
              onOpenChannel={(key) => select({ type: "channel", key })}
              onOpenTask={openTask}
            />
          )}
        </section>
      </div>
    </div>
  )
}

function ChannelIcon({ kind }: { kind: DiscussionChannelKind }) {
  if (kind === "GLOBAL") return <Globe className="size-4" />
  if (kind === "CLIENT") return <Users className="size-4" />
  if (kind === "DIRECT") return <MessageCircle className="size-4" />
  return <Lock className="size-4" />
}

/**
 * Who reads the channel — said where people write, so internal talk doesn't land in a client's conversation. The chip
 * (the audience) stays in view; the sentence spelling it out is in the tip next to it.
 */
function AudienceChip({ kind, guestsCanSee }: { kind: DiscussionChannelKind; guestsCanSee: boolean }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <span
        className={cn(
          "flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium",
          guestsCanSee ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground"
        )}
      >
        {guestsCanSee ? <Eye className="size-3" /> : <Lock className="size-3" />}
        {guestsCanSee ? "Guests can see" : kind === "DIRECT" ? "Private" : "Team only"}
      </span>
      <HelpTip
        label="About who reads this conversation"
        align="start"
        content={
          guestsCanSee
            ? "The client reads and replies on their portal."
            : kind === "DIRECT"
              ? "Just the two of you."
              : kind === "GLOBAL"
                ? "Everyone on the team reads this; clients and guests never do."
                : "Clients and guests never see this channel."
        }
      />
    </div>
  )
}

function ListItem({
  active,
  icon,
  title,
  subtitle,
  detail,
  unread = 0,
  onClick,
}: {
  active: boolean
  icon: React.ReactNode
  title: string
  subtitle: string
  detail?: string
  unread?: number
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors",
        // The tinted selection the rest of the app uses for a chosen row (see hq-board-tree). It was
        // `bg-secondary` with no foreground to go with it — and in the dark theme `--secondary` was then
        // near-white, so the selected conversation came out as a white slab with pale grey text on it.
        //
        // The tint carries the selection; the words stay on the ordinary foreground colours. Putting
        // the title in `text-primary` reads well in the dark theme but leaves slate-on-cream in the
        // light one, and a conversation's name is something you have to be able to read.
        active ? "bg-primary/10" : "hover:bg-muted"
      )}
    >
      <span className={cn("mt-0.5 shrink-0", active ? "text-primary" : "text-muted-foreground")}>{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("truncate text-sm", active || unread > 0 ? "font-semibold" : "font-medium")}>
          {title}
        </span>
        <span className="truncate text-xs text-muted-foreground" title={detail}>
          {subtitle}
        </span>
      </span>
      {unread > 0 && (
        <span className="mt-0.5 rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground">
          {unread > 99 ? "99+" : unread}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </button>
  )
}

/**
 * One of the fixed rows at the top (Threads, Activity, Global): its name, with the one-line hint of what it holds behind
 * a (?) after the name. The name's button stretches over the row, and the (?) sits above the stretch, so a press on it
 * never switches the conversation.
 */
function HintedListItem({
  active,
  icon,
  title,
  hint,
  unread = 0,
  onClick,
}: {
  active: boolean
  icon: React.ReactNode
  title: string
  hint: string
  unread?: number
  onClick: () => void
}) {
  return (
    <div
      className={cn(
        "relative flex w-full items-center gap-2.5 rounded-lg px-2 py-2 transition-colors has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-ring/50",
        active ? "bg-primary/10" : "hover:bg-muted"
      )}
    >
      <span className={cn("shrink-0", active ? "text-primary" : "text-muted-foreground")}>{icon}</span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <button
          type="button"
          onClick={onClick}
          aria-current={active ? "page" : undefined}
          className={cn(
            "truncate text-left text-sm outline-none after:absolute after:inset-0 after:rounded-lg",
            active || unread > 0 ? "font-semibold" : "font-medium"
          )}
        >
          {title}
          {unread > 0 && <span className="sr-only">, {unread} unread</span>}
        </button>
        <HelpTip topic={title} content={hint} className="z-10" />
      </span>
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </div>
  )
}

/** One row of the Brands tree: a brand (letter avatar) or, indented, one of its projects (folder). */
function TreeRow({
  active,
  label,
  avatar = false,
  indent = false,
  unread,
  title,
  onClick,
}: {
  active: boolean
  label: string
  avatar?: boolean
  indent?: boolean
  unread: number
  title: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-sm transition-colors",
        indent ? "pl-7 text-muted-foreground" : "pl-2 font-medium",
        active ? "bg-primary/10 text-foreground" : "hover:bg-muted"
      )}
    >
      {avatar ? (
        <LetterAvatar label={label} className="size-5 text-[10px]" />
      ) : (
        <Folder className="size-3.5 shrink-0" aria-hidden="true" />
      )}
      <span className={cn("min-w-0 flex-1 truncate", unread > 0 && "font-semibold text-foreground")}>{label}</span>
      {unread > 0 && (
        <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground">
          {unread > 99 ? "99+" : unread}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </button>
  )
}

/** Threads, Activity or search results: messages newest first, each with the conversation it came from. */
function FeedPane({
  profileId,
  selection,
  onOpenChannel,
  onOpenTask,
}: {
  profileId: string
  selection: Selection
  onOpenChannel: (key: string) => void
  onOpenTask: (taskId: string) => void
}) {
  const [feed, setFeed] = useState<DiscussionFeed | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const fetchPage = (before?: string) =>
    selection.type === "threads"
      ? getDiscussionMentions(profileId, before)
      : selection.type === "activity"
        ? getDiscussionActivity(profileId, before)
        : searchDiscussions(profileId, selection.type === "search" ? selection.q : "")

  const first = useEffectEvent(() => fetchPage())
  useEffect(() => {
    let cancelled = false
    first()
      .then(({ data }) => {
        if (!cancelled) setFeed(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Couldn't load messages.")
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function more() {
    const last = feed?.items.at(-1)?.message.createdAt
    if (!last || !feed) return
    setLoadingMore(true)
    try {
      const { data } = await fetchPage(last)
      const known = new Set(feed.items.map((i) => i.message.id))
      setFeed({ items: [...feed.items, ...data.items.filter((i) => !known.has(i.message.id))], hasMore: data.hasMore })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't load more.")
    } finally {
      setLoadingMore(false)
    }
  }

  if (error) return <p className="m-auto text-sm text-destructive">{error}</p>
  if (!feed) {
    return (
      <p className="m-auto flex items-center gap-1.5 text-sm text-muted-foreground">
        <Spinner className="size-3.5" /> Loading…
      </p>
    )
  }
  if (feed.items.length === 0) {
    return (
      <div className="m-auto flex max-w-xs flex-col items-center gap-1 text-center">
        <EmptyDiscussionsIllustration className="mb-2 h-28 w-auto" />
        <p className="text-base font-semibold">
          {selection.type === "threads" ? "No mentions yet" : selection.type === "activity" ? "No messages yet" : "No matches"}
        </p>
        {/* The headline and, where there is one, what to do next. What the feed holds is in its title's tip. */}
        {selection.type !== "threads" && (
          <p className="text-xs text-muted-foreground">
            {selection.type === "activity" ? "Start a conversation from the search box on the left." : "Try other words."}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
      {feed.items.map(({ channel, message }) => (
        <article key={message.id} className="flex flex-col gap-1 rounded-lg px-3 py-2.5 hover:bg-muted/50">
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => onOpenChannel(channel.key)}
              className="flex items-center gap-1 font-medium text-foreground hover:underline"
            >
              <ChannelIcon kind={channel.kind} />
              {channel.title}
            </button>
            {channel.guestsCanSee && <span className="rounded bg-amber-500/15 px-1 text-[10px]">Client</span>}
            <span aria-hidden>·</span>
            <span className="font-medium text-foreground/80">{authorName(message)}</span>
            <span aria-hidden>·</span>
            <time dateTime={message.createdAt}>
              {new Date(message.createdAt).toLocaleDateString([], { day: "numeric", month: "short" })}{" "}
              {timeLabel(message.createdAt)}
            </time>
          </p>
          <p className="text-sm break-words whitespace-pre-wrap">
            {renderBody(message.body, message.mentions.map((p) => p.name))}
          </p>
          <MessageRefs message={message} onOpenTask={onOpenTask} />
        </article>
      ))}
      {/* Search returns its best matches in one go (no paging); Threads and Activity page back in time. */}
      {feed.hasMore && selection.type !== "search" && (
        <Button variant="ghost" size="sm" className="self-center" disabled={loadingMore} onClick={() => void more()}>
          {loadingMore && <Spinner className="size-3.5" />}
          Load more
        </Button>
      )}
    </div>
  )
}
