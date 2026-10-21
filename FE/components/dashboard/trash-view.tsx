"use client"

import { useState } from "react"
import Link from "next/link"
import { FolderOpen, Trash2 } from "lucide-react"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import CancelledTasksPanel from "@/components/dashboard/cancelled-tasks-panel"
import ClientTrashList from "@/components/dashboard/client-trash-list"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

type TrashTab = "tasks" | "clients" | "files"

/**
 * The rail's Trash: the three places deleted things already went, side by side — cancelled tasks, soft-deleted
 * clients (projects), and deleted files. Each tab is the existing panel, not a re-implementation; files open in
 * Storage's own "Recently deleted" because restoring a file needs its folder tree.
 */
export default function TrashView() {
  const {
    profile,
    workspaceId,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const { reload: reloadClientTree } = useClientTree()
  const [tab, setTab] = useState<TrashTab>("tasks")
  // A cancelled task opens in the full task view, over the Trash page.
  const openTask = useOpenTask()

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!workspaceId) return null

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-label="Trash"
        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-4 py-3"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground">
          <Trash2 className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Folder</p>
          <div className="flex items-center gap-1.5">
            <h1 className="font-heading text-xl font-semibold text-foreground">Trash</h1>
            <HelpTip topic="Trash" content="Cancelled tasks, deleted brands and deleted files." />
          </div>
        </div>
      </section>

      <Tabs value={tab} onValueChange={(value) => setTab(value as TrashTab)}>
        <TabsList>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="clients">Brands</TabsTrigger>
          <TabsTrigger value="files">Files</TabsTrigger>
        </TabsList>

        <TabsContent value="tasks" className="pt-3">
          <CancelledTasksPanel
            key={workspaceId}
            workspaceId={workspaceId}
            members={members}
            onOpenTask={openTask}
            onRestored={() => {}}
          />
        </TabsContent>

        <TabsContent value="clients" className="max-w-2xl pt-3">
          {/* Mounted only while its tab is open, like the Clients page's dialog; a restore refreshes the sidebar tree. */}
          {tab === "clients" && <ClientTrashList workspaceId={workspaceId} onRestored={reloadClientTree} />}
        </TabsContent>

        <TabsContent value="files" className="pt-3">
          {/* Files are restored in Storage, which has their folder tree: the way there, and why, behind its (?). */}
          <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card p-5">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              nativeButton={false}
              render={<Link href="/dashboard/files?section=trash" />}
            >
              <FolderOpen className="size-3.5" />
              Open Recently deleted
            </Button>
            <HelpTip
              topic="Recently deleted"
              content="Deleted files and folders stay in Recently deleted on the Files page, where they can be restored into their folders."
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
