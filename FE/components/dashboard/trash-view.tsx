"use client"

import { useState } from "react"
import Link from "next/link"
import { FolderOpen } from "lucide-react"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { canManageWorkspace } from "@/lib/access"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import CancelledTasksPanel from "@/components/dashboard/cancelled-tasks-panel"
import ClientTrashList from "@/components/dashboard/client-trash-list"
import TaskDetailModal from "@/components/dashboard/task-detail-modal-lazy"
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
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const { reload: reloadClientTree } = useClientTree()
  const [tab, setTab] = useState<TrashTab>("tasks")
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!workspaceId) return null

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">Trash</h1>
        <p className="text-sm text-muted-foreground">Cancelled tasks, deleted brands and deleted files.</p>
      </div>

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
            onOpenTask={setOpenTaskId}
            onRestored={() => {}}
          />
        </TabsContent>

        <TabsContent value="clients" className="max-w-2xl pt-3">
          {/* Mounted only while its tab is open, like the Clients page's dialog; a restore refreshes the sidebar tree. */}
          {tab === "clients" && <ClientTrashList workspaceId={workspaceId} onRestored={reloadClientTree} />}
        </TabsContent>

        <TabsContent value="files" className="pt-3">
          <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-5">
            <p className="text-sm text-muted-foreground">
              Deleted files and folders stay in Storage&apos;s Recently deleted, where they can be restored into their
              folders.
            </p>
            <Button variant="outline" size="sm" className="gap-1.5" render={<Link href="/dashboard/files?section=trash" />}>
              <FolderOpen className="size-3.5" />
              Open Recently deleted
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <TaskDetailModal
        taskId={openTaskId}
        onOpenChange={(open) => !open && setOpenTaskId(null)}
        members={members}
        isWorkspaceAdmin={canManageWorkspace(workspaceRole)}
      />
    </div>
  )
}
