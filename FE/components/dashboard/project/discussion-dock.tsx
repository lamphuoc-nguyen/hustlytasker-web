"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Maximize2, X } from "lucide-react"

import type { TaskListItemResponse } from "@/lib/api"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import ChannelThread, { projectReferences, type SyncState } from "@/components/dashboard/discussion/channel-thread"

const SYNC_LABELS: Record<SyncState, string> = {
  loading: "Loading…",
  synced: "Up to date",
  syncing: "Syncing…",
  offline: "Offline — retrying",
}

/**
 * VX-D29 — a project's team channel, docked bottom-right while the project stays usable behind it. The thread itself
 * is the Discussions page's ({@link ChannelThread}); Expand opens that page on this channel.
 */
export default function DiscussionDock({
  profileId,
  projectId,
  projectName,
  channelKey: channelKeyProp,
  subtitle = "Team discussion",
  emptyHint = "Discuss this project with your team.",
  members,
  currentUserId,
  tasks,
  onOpenTask,
  onClose,
  onRead,
}: {
  profileId: string
  /** The project whose team channel this is; omit with a `channelKey` for another channel (Global View's "global"). */
  projectId?: number
  projectName: string
  channelKey?: string
  subtitle?: string
  emptyHint?: string
  members: WorkspaceMemberRow[]
  currentUserId: string | null
  /** The project's tasks — what "#" can reference besides brands and projects. */
  tasks: TaskListItemResponse[]
  onOpenTask: (taskId: string) => void
  onClose: () => void
  /** The dock has shown everything — the button's unread badge can clear. */
  onRead: () => void
}) {
  const [sync, setSync] = useState<SyncState>("loading")
  const { roots } = useClientTree()
  const references = useMemo(() => ({ projects: channelKeyProp?.startsWith("folder:") ? projectReferences(roots).filter(p => p.id === projectId) : projectReferences(roots), tasks }), [roots, tasks, channelKeyProp, projectId])
  const channelKey = channelKeyProp ?? `project:${projectId}`

  return (
    <section
      aria-label={`${projectName} discussion`}
      className="fixed right-4 bottom-4 z-40 flex h-[min(34rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl"
    >
      <header className="flex items-start gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{projectName}</h2>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {subtitle}
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1" aria-live="polite">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  sync === "offline" ? "bg-destructive" : sync === "synced" ? "bg-emerald-500" : "bg-amber-500"
                )}
              />
              {SYNC_LABELS[sync]}
            </span>
          </p>
        </div>
        {!channelKey.startsWith("folder:") && <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Open in Discussions"
          title="Open in Discussions — search and long threads"
          nativeButton={false}
          render={<Link href={`/dashboard/discussions?channel=${encodeURIComponent(channelKey)}`} />}
        >
          <Maximize2 className="size-3.5" />
        </Button>}
        <Button variant="ghost" size="icon-sm" aria-label="Close discussion — your draft is kept" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </header>

      <ChannelThread
        profileId={profileId}
        channelKey={channelKey}
        members={members}
        currentUserId={currentUserId}
        references={references}
        onOpenTask={onOpenTask}
        onRead={onRead}
        onSync={setSync}
        emptyHint={emptyHint}
      />
    </section>
  )
}
