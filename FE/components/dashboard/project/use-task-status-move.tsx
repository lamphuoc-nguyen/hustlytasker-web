"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { getWorkspaceSettings, startTask, submitTask, updateTaskStatus } from "@/lib/api"
import type { TaskListItemResponse, TaskStatusChangeVia, TaskStatusValue } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { checkManualMove, returnsToQueue, type TransitionActor } from "@/lib/task-transition-rules"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import NewDeadlineDialog from "@/components/dashboard/task-view/new-deadline-dialog"
import { deadlinePromptAfterMove, type DeadlinePromptTask } from "@/components/dashboard/task-view/task-flow-rules"

const CANCELLED: TaskStatusValue = "Đã huỷ"

interface PendingSend {
  task: TaskListItemResponse
  status: TaskStatusValue
  via: TaskStatusChangeVia
}

/**
 * The board's and the list's manual status moves (spec v2 §10), shared by Global View and the project page:
 *
 * - `actor`: who is moving — admin or editor, and switch T4 ("Lock task status for editors", read from the workspace
 *   settings, which every member may read). The board and list use it to decide what can be dragged and what the
 *   status menu offers (lib/task-transition-rules.ts).
 * - `setStatus`: one move, sent with `via` (DRAG or MENU) for the status history. A refused move toasts its reason; an
 *   admin's move into Sent to client is the real send, and an admin's Waiting to assign on a task with an editor is
 *   the return to the queue (the editor and the deadline go — QA VQ-32), so both ask first. The page reloads afterwards
 *   either way, which also puts a card dropped on the wrong column back.
 * - `start` / `submit`: the guided buttons, which T4 never locks.
 * - `dialog`: render it once on the page — the "Send to the client?" and "Return to the queue?" confirmations, and
 *   AC26's "Set a new deadline?" after a manager's move puts a task (back) into production with its deadline already
 *   gone (spec §9.6).
 */
export function useTaskStatusMove({
  workspaceId,
  isAdmin,
  userId,
  onChanged,
  taskActorOf,
}: {
  workspaceId: string | null
  isAdmin: boolean
  userId: string | null | undefined
  /** Reloads the page's tasks. */
  onChanged: () => void | Promise<void>
  taskActorOf?: (task: TaskListItemResponse) => TransitionActor
}) {
  // Editors only: T4. Admins are never locked, so they skip the read.
  const [locked, setLocked] = useState<{ workspaceId: string; value: boolean } | null>(null)
  useEffect(() => {
    if (!workspaceId || isAdmin) return
    let cancelled = false
    getWorkspaceSettings(workspaceId)
      .then(({ data }) => {
        if (!cancelled) setLocked({ workspaceId, value: data.lockStatusForEditors })
      })
      .catch(() => {
        // Unreadable: offer the moves and let the server answer (1540 flips the board below).
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, isAdmin])
  const editorsLocked = !isAdmin && locked?.workspaceId === workspaceId && locked.value

  const actor = useMemo<TransitionActor>(() => ({ isAdmin, userId, editorsLocked }), [isAdmin, userId, editorsLocked])
  const [serverLocked, setServerLocked] = useState<Map<string, TaskListItemResponse>>(() => new Map())
  // Adjust cached refusals when refreshed source settings confirm them. A later unlock then follows those settings.
  const acknowledged = taskActorOf ? [...serverLocked].filter(([, task]) => taskActorOf(task).editorsLocked).map(([id]) => id) : []
  if (acknowledged.length) {
    const next = new Map(serverLocked)
    acknowledged.forEach(id => next.delete(id))
    setServerLocked(next)
  }
  const actorOf = useCallback((task: TaskListItemResponse): TransitionActor => {
    const source = taskActorOf?.(task) ?? actor
    return !source.isAdmin && serverLocked.has(task.workspaceId || workspaceId || "") ? { ...source, editorsLocked: true } : source
  }, [actor, taskActorOf, serverLocked, workspaceId])

  const [pendingSend, setPendingSend] = useState<PendingSend | null>(null)
  const [sending, setSending] = useState(false)
  // QA VQ-32: an admin's Waiting to assign that takes the editor off and clears the deadline, waiting for "Return to queue".
  const [pendingReturn, setPendingReturn] = useState<PendingSend | null>(null)
  const [returning, setReturning] = useState(false)
  // AC26 — the task a manager just moved back into production past its deadline; null = no prompt.
  const [deadlinePrompt, setDeadlinePrompt] = useState<DeadlinePromptTask | null>(null)

  const write = useCallback(
    async (task: TaskListItemResponse, status: TaskStatusValue, via: TaskStatusChangeVia, send: boolean) => {
      try {
        const { data } = await updateTaskStatus(task.id, { status, version: task.version, via })
        if (send) toast.add({ type: "success", title: "Sent to the client", description: task.title })
        const prompt = deadlinePromptAfterMove(data, actorOf(task).isAdmin)
        if (prompt) setDeadlinePrompt(prompt)
      } catch (err) {
        // The agency turned T4 on since the page loaded: drop the editor's drag and menus now.
        if (apiErrorCode(err) === 1540) {
          const sourceId = task.workspaceId || workspaceId
          if (sourceId) {
            setServerLocked(current => new Map(current).set(sourceId, task))
            if (sourceId === workspaceId) setLocked({ workspaceId: sourceId, value: true })
          }
        }
        toast.add({
          type: "error",
          title: send
            ? "Couldn't send to the client"
            : status === CANCELLED
              ? "Couldn't cancel the task"
              : "Couldn't change the status",
          description: apiErrorMessage(err, "Please try again."),
        })
      }
      await onChanged()
    },
    [actorOf, onChanged, workspaceId]
  )

  const setStatus = useCallback(
    async (task: TaskListItemResponse, status: TaskStatusValue, via: TaskStatusChangeVia = "MENU") => {
      const taskActor = actorOf(task)
      const verdict = checkManualMove(task, status, taskActor)
      if (!verdict.ok) {
        toast.add({ type: "error", title: "Can't move this task there", description: verdict.reason })
        await onChanged()
        return
      }
      if (verdict.send) {
        setPendingSend({ task, status, via })
        return
      }
      if (returnsToQueue(task, status, taskActor)) {
        setPendingReturn({ task, status, via })
        return
      }
      await write(task, status, via, false)
    },
    [actorOf, onChanged, write]
  )

  async function confirmSend() {
    const pending = pendingSend
    if (!pending) return
    setSending(true)
    await write(pending.task, pending.status, pending.via, true)
    setSending(false)
    setPendingSend(null)
  }

  function dismissSend(open: boolean) {
    if (open || sending) return
    setPendingSend(null)
    // A card dropped on Client Approval goes back to its column.
    void onChanged()
  }

  async function confirmReturn() {
    const pending = pendingReturn
    if (!pending) return
    setReturning(true)
    await write(pending.task, pending.status, pending.via, false)
    setReturning(false)
    setPendingReturn(null)
  }

  function dismissReturn(open: boolean) {
    if (open || returning) return
    setPendingReturn(null)
  }

  const start = useCallback(
    async (task: TaskListItemResponse) => {
      try {
        await startTask(task.id, task.version)
        toast.add({ type: "success", title: "Started", description: task.title })
      } catch (err) {
        toast.add({ type: "error", title: "Couldn't start the task", description: apiErrorMessage(err, "Please try again.") })
      }
      await onChanged()
    },
    [onChanged]
  )

  /** Submit for review with the cut already uploaded — no link (the task view has the form for one). */
  const submit = useCallback(
    async (task: TaskListItemResponse) => {
      try {
        await submitTask(task.id, { version: task.version })
        toast.add({ type: "success", title: "Submitted for review", description: task.title })
      } catch (err) {
        toast.add({ type: "error", title: "Couldn't submit for review", description: apiErrorMessage(err, "Please try again.") })
      }
      await onChanged()
    },
    [onChanged]
  )

  const dialog = (
    <>
      <Dialog open={pendingSend !== null} onOpenChange={dismissSend}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send to the client?</DialogTitle>
            <DialogDescription>
              {pendingSend ? `“${pendingSend.task.title}” ` : "This task "}
              goes to the client with its latest finished video, and they get a link to review it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" disabled={sending} onClick={() => dismissSend(false)}>
              Cancel
            </Button>
            <Button disabled={sending} onClick={() => void confirmSend()}>
              {sending ? "Sending..." : "Send to client"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={pendingReturn !== null} onOpenChange={dismissReturn}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Return to the queue?</DialogTitle>
            <DialogDescription>
              {pendingReturn ? `“${pendingReturn.task.title}” goes back to Waiting to assign. ` : ""}
              {pendingReturn && !pendingReturn.task.assigneeId
                ? "Its deadline is cleared."
                : "The editor is taken off this task and its deadline is cleared."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" disabled={returning} onClick={() => dismissReturn(false)}>
              Cancel
            </Button>
            <Button disabled={returning} onClick={() => void confirmReturn()}>
              {returning ? "Returning..." : "Return to queue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NewDeadlineDialog
        key={deadlinePrompt ? `${deadlinePrompt.id}#${deadlinePrompt.version}` : "closed"}
        task={deadlinePrompt}
        onClose={(saved) => {
          setDeadlinePrompt(null)
          if (saved) void onChanged()
        }}
      />
    </>
  )

  return { actor, actorOf, setStatus, start, submit, dialog }
}
