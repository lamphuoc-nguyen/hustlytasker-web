"use client"

import type { TaskResponse } from "@/lib/api"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { cn } from "@/lib/utils"
import StartTaskGate, { TaskStartContext, useTaskStart } from "@/components/dashboard/task-view/start-task-gate"
import TaskStageSelect from "@/components/dashboard/task-view/task-stage-select"
import TaskViewHeader, { TaskResponsibility } from "@/components/dashboard/task-view/task-view-header"

/**
 * Start gate — the task view (overlay or page) of a task the server sent locked (`contentLocked`): the review screens
 * aren't mounted at all, so none of their content requests (versions, comments, project file, instructions, document)
 * go out. The overlay keeps its top bar — name, status and the guided Start — and the body is the Start panel; both
 * Starts are one action ({@link TaskStartContext}). `onStarted` re-reads the task, which then opens as usual.
 */
export default function LockedTaskView({
  task,
  variant,
  onClose,
  onStarted,
  onRefresh,
}: {
  task: TaskResponse
  variant: "page" | "overlay"
  onClose?: () => void
  /** After Start: re-read the task (and access) so the review screen replaces this view. */
  onStarted: (task: TaskResponse) => void | Promise<void>
  /** Any other change from the bar (a rename, or a status a board manager picked): re-read the task. */
  onRefresh: () => void
}) {
  const overlay = variant === "overlay"
  const { user: currentUser } = useCurrentUser()
  const { profile, workspaceRole } = useActiveWorkspace()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const { members, loading: membersLoading, error: membersError } = useWorkspaceMembers(profile?.id ?? null, task.workspaceId)
  const controller = useTaskStart(task, onStarted)

  const gate = (
    <StartTaskGate
      task={task}
      members={members}
      membersLoading={membersLoading}
      currentUserId={currentUser?.id ?? null}
    />
  )

  return (
    <TaskStartContext.Provider value={controller}>
      <div className={cn("flex flex-col", overlay ? "h-full min-h-0" : "gap-3")}>
        {overlay ? (
          <TaskViewHeader
            task={task}
            projectName={null}
            canRename={isWorkspaceAdmin}
            onClose={() => onClose?.()}
            onRenamed={() => onRefresh()}
            status={<TaskStageSelect task={task} canEdit={isWorkspaceAdmin} onChanged={onRefresh} />}
          />
        ) : (
          <div className="flex flex-col gap-1">
            <h1 className="truncate font-heading text-2xl font-semibold text-foreground">{task.title}</h1>
            <TaskResponsibility
              task={task}
              members={members}
              membersLoading={membersLoading}
              membersReady={!!profile?.id && !membersLoading && !membersError}
              currentUser={currentUser}
            />
          </div>
        )}
        <div
          className={cn(
            "flex min-h-0 flex-col",
            overlay ? "flex-1 overflow-y-auto" : "overflow-hidden rounded-2xl border border-border"
          )}
        >
          {gate}
        </div>
      </div>
    </TaskStartContext.Provider>
  )
}
