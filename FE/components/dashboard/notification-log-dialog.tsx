"use client"

/**
 * Timeliner's "Notification log" for Velox: everything the team was told about this workspace's tasks — in-app, by
 * email, by push — and the invitations that went out, newest first, grouped This week / Earlier. Admins only (the
 * button isn't shown to others and the API answers 403).
 */
import { useEffect, useState } from "react"
import { Bell, Loader2, Mail, MailX, Search, Smartphone } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { ApiError, getNotificationLog } from "@/lib/api"
import type { NotificationLogEntry } from "@/lib/api"
import { formatRelativeTime } from "@/lib/notification-meta"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"

type Channel = "all" | "inApp" | "email" | "push"
type Status = "all" | "read" | "unread" | "emailed" | "notEmailed" | "invites"

const CHANNELS: { key: Channel; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "all", label: "All", icon: Bell },
  { key: "inApp", label: "In-app", icon: Bell },
  { key: "email", label: "Email", icon: Mail },
  { key: "push", label: "Push", icon: Smartphone },
]

const STATUSES: { key: Status; label: string }[] = [
  { key: "all", label: "All statuses" },
  { key: "read", label: "Read" },
  { key: "unread", label: "Unread" },
  { key: "emailed", label: "Emailed" },
  { key: "notEmailed", label: "Not emailed" },
  { key: "invites", label: "Invitations" },
]

const INVITE_STATUS: Record<string, string> = {
  PENDING: "Email sent · pending",
  ACCEPTED: "Email sent · accepted",
  DECLINED: "Email sent · declined",
  EXPIRED: "Email sent · expired",
  REVOKED: "Email sent · revoked",
}

/** "TASK_ASSIGNED" → "Task assigned". */
function typeLabel(type: string) {
  const text = type.replace(/_/g, " ").toLowerCase()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function matchesChannel(entry: NotificationLogEntry, channel: Channel) {
  if (channel === "all") return true
  if (channel === "inApp") return entry.inApp !== null
  if (channel === "email") return entry.source === "INVITATION" || entry.email === "SENT"
  return entry.push === "SENT"
}

function matchesStatus(entry: NotificationLogEntry, status: Status) {
  switch (status) {
    case "read":
      return entry.inApp === "READ"
    case "unread":
      return entry.inApp === "UNREAD"
    case "emailed":
      return entry.source === "NOTIFICATION" && entry.email === "SENT"
    case "notEmailed":
      return entry.source === "NOTIFICATION" && entry.email !== "SENT"
    case "invites":
      return entry.source === "INVITATION"
    default:
      return true
  }
}

export default function NotificationLogDialog({
  open,
  onOpenChange,
  workspaceId,
  workspaceName,
  profileId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  workspaceName: string | null
  profileId: string | null
}) {
  const { members } = useWorkspaceMembers(profileId, workspaceId)
  const [log, setLog] = useState<{ workspaceId: string; entries: NotificationLogEntry[]; nextBefore: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [channel, setChannel] = useState<Channel>("all")
  const [status, setStatus] = useState<Status>("all")
  const [query, setQuery] = useState("")
  // "This week" is counted from when the log was opened (the dialog mounts on open).
  const [openedAt] = useState(() => Date.now())
  const openTask = useOpenTask()

  useEffect(() => {
    if (!open) return
    let cancelled = false
    getNotificationLog(workspaceId)
      .then(({ data }) => {
        if (cancelled) return
        setLog({ workspaceId, entries: data.entries, nextBefore: data.nextBefore })
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Couldn't load the notification log.")
      })
    return () => {
      cancelled = true
    }
  }, [open, workspaceId])

  async function loadOlder() {
    if (!log?.nextBefore) return
    setLoadingMore(true)
    try {
      const { data } = await getNotificationLog(workspaceId, log.nextBefore)
      const seen = new Set(log.entries.map((e) => `${e.source}:${e.id}`))
      setLog({
        workspaceId,
        entries: [...log.entries, ...data.entries.filter((e) => !seen.has(`${e.source}:${e.id}`))],
        nextBefore: data.nextBefore,
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't load older entries.")
    } finally {
      setLoadingMore(false)
    }
  }

  /**
   * QA S6 (BUG-S6-006): the server's own name first, the folder's roster next, then the email.
   *
   * <p>The roster used to come first and decide everything, so anyone it did not hold was called "A former member" —
   * including an invitee who had never joined. The log's search reads this same text, which is why searching their
   * username found nothing. "A former member" is now said only about someone who really was in this folder.
   */
  const nameOf = (entry: NotificationLogEntry) => {
    const member = entry.recipientUserId ? members.find((m) => m.userId === entry.recipientUserId) : undefined
    if (member) return memberDisplayName(member)
    return entry.recipientName ?? entry.recipientEmail ?? "Someone outside this folder"
  }
  const entries = log?.workspaceId === workspaceId ? log.entries : null
  const q = query.trim().toLowerCase()
  const shown = (entries ?? []).filter(
    (e) =>
      matchesChannel(e, channel) &&
      matchesStatus(e, status) &&
      (!q || nameOf(e).toLowerCase().includes(q) || (e.taskTitle ?? "").toLowerCase().includes(q))
  )
  const counts = {
    read: (entries ?? []).filter((e) => e.inApp === "READ").length,
    emailed: (entries ?? []).filter((e) => e.source === "INVITATION" || e.email === "SENT").length,
    notEmailed: (entries ?? []).filter((e) => e.source === "NOTIFICATION" && e.email !== "SENT").length,
  }
  const weekAgo = openedAt - 7 * 86_400_000
  const about = `What ${workspaceName ?? "your folder"} told the team about its tasks, and the invitations that went out.`
  const groups = [
    { label: "This week", items: shown.filter((e) => Date.parse(e.createdAt) >= weekAgo) },
    { label: "Earlier", items: shown.filter((e) => Date.parse(e.createdAt) < weekAgo) },
  ].filter((g) => g.items.length > 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle className="flex items-center gap-2">
              <Mail className="size-4 text-muted-foreground" />
              Notification Log
            </DialogTitle>
            <HelpTip topic="Notification Log" content={about} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{about}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Channel">
          {CHANNELS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={channel === key}
              onClick={() => setChannel(key)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
                channel === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {key !== "all" && <Icon className="size-3.5" />}
              {label}
            </button>
          ))}
          {entries && (
            <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              <span>
                <span className="font-semibold text-foreground">{counts.emailed}</span> emailed
              </span>
              <span>
                <span className="font-semibold text-foreground">{counts.read}</span> read
              </span>
              <span>
                <span className="font-semibold text-foreground">{counts.notEmailed}</span> in-app only
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by recipient or task name"
              aria-label="Search the log"
              className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
            />
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as Status)}
            aria-label="Status"
            className="h-9 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
          >
            {STATUSES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="-mx-1 min-h-40 flex-1 overflow-y-auto px-1">
          {error ? (
            <p className="py-8 text-center text-sm text-destructive">{error}</p>
          ) : !entries ? (
            <p className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading…
            </p>
          ) : groups.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {entries.length === 0 ? "Nothing has gone out yet." : "Nothing matches these filters."}
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {groups.map((group) => (
                <section key={group.label} className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.label}</h3>
                  {group.items.map((entry) => (
                    <LogRow
                      key={`${entry.source}:${entry.id}`}
                      entry={entry}
                      name={nameOf(entry)}
                      onOpenTask={
                        entry.taskId
                          ? () => {
                              onOpenChange(false)
                              openTask(entry.taskId!)
                            }
                          : undefined
                      }
                    />
                  ))}
                </section>
              ))}
              {log?.nextBefore && (
                <Button variant="outline" size="sm" className="self-center" disabled={loadingMore} onClick={() => void loadOlder()}>
                  {loadingMore && <Loader2 className="size-3.5 animate-spin" />}
                  Load older
                </Button>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Chip({ tone, icon: Icon, children }: { tone: "ok" | "muted" | "info"; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium",
        tone === "ok" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        tone === "info" && "bg-sky-500/10 text-sky-700 dark:text-sky-300",
        tone === "muted" && "bg-muted text-muted-foreground"
      )}
    >
      <Icon className="size-3" />
      {children}
    </span>
  )
}

function LogRow({ entry, name, onOpenTask }: { entry: NotificationLogEntry; name: string; onOpenTask?: () => void }) {
  return (
    <article className="flex gap-3 rounded-xl border border-border bg-card p-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
        {getInitials(name)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold">{name}</span>
          <span className="shrink-0 text-xs text-muted-foreground" title={new Date(entry.createdAt).toLocaleString()}>
            {formatRelativeTime(entry.createdAt)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {entry.source === "INVITATION" ? (
            <Chip tone="info" icon={Mail}>
              {INVITE_STATUS[entry.email ?? ""] ?? `Email sent · ${(entry.email ?? "").toLowerCase()}`}
            </Chip>
          ) : (
            <>
              <Chip tone={entry.inApp === "READ" ? "ok" : "info"} icon={Bell}>
                In-app {entry.inApp === "READ" ? "read" : "delivered"}
              </Chip>
              {entry.email === "SENT" ? (
                <Chip tone="ok" icon={Mail}>
                  Email sent
                </Chip>
              ) : (
                <Chip tone="muted" icon={MailX}>
                  Not emailed
                </Chip>
              )}
              {entry.push === "SENT" && (
                <Chip tone="ok" icon={Smartphone}>
                  Push sent
                </Chip>
              )}
            </>
          )}
        </div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{typeLabel(entry.type)}</p>
        <p className="text-sm text-foreground">{entry.title}</p>
        {entry.body && entry.body !== entry.title && <p className="line-clamp-2 text-xs text-muted-foreground">{entry.body}</p>}
        {entry.taskTitle && onOpenTask && (
          <button type="button" onClick={onOpenTask} className="self-start text-xs font-medium text-primary-ink hover:underline">
            {entry.taskTitle}
          </button>
        )}
      </div>
    </article>
  )
}
