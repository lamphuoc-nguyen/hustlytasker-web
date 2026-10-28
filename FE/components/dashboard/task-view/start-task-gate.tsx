"use client"

import { createContext, useContext, useEffect, useId, useRef, useState } from "react"
import { Lock, Play } from "lucide-react"

import { getTask, startTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { taskPlace, useClientTreeIfAny } from "@/lib/hooks/use-client-tree"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { notifyTasksChanged } from "@/lib/task-events"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { formatDeadline } from "@/lib/deadline"

/** What the Start panel says, under the task's name. */
export const START_GATE_COPY = "Press Start to see the brief, links, pay and files. Starting moves the task to In progress."

/** The task fields the Start panel and its Start read — all of them sent on a locked task (contract: start gate). */
export type GateTask = Pick<
  TaskResponse,
  "id" | "title" | "version" | "clientId" | "deadline" | "deadlineAllDay" | "deadlineTimeZone" | "deadlineDate" | "managerId" | "managerRemoved" | "managerRemovedName"
> & { projectFolderId?: string | null }

/**
 * One Start for a locked task, shared by everything on screen that offers it: the Start panel and the top bar's guided
 * Start run the same request with the same busy state and the same inline error, so two buttons never do two things.
 */
export interface TaskStartController {
  taskId: string
  busy: boolean
  /** Why the last Start failed (English), shown in the panel; the lock stays. Null after a new try. */
  error: string | null
  start: () => void
}

/**
 * Set by a view that shows the Start panel; `TaskGuidedActions` uses it for its Start button on the same task, instead
 * of its own request.
 */
export const TaskStartContext = createContext<TaskStartController | null>(null)

/**
 * Start for a locked task: one request at a time (a double click sends one), the existing guided Start (`startTask`),
 * then what the guided Start does on success — the "Started" toast — plus a nudge for the lists underneath. `onStarted`
 * gets the started task and re-reads what the view shows; the button stays busy until it is done, so nothing can be
 * pressed in between.
 *
 * A refused Start re-reads the task first: when it is no longer locked (started from another tab or device, or the
 * switch was turned off meanwhile) that counts as started. Otherwise the server's reason shows inline and the lock stays.
 */
export function useTaskStart(
  task: Pick<TaskResponse, "id" | "version">,
  onStarted: (task: TaskResponse) => void | Promise<void>
): TaskStartController {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  // The latest task and callback, read when the click lands (a re-read can bump the version meanwhile).
  const latest = useRef({ task, onStarted })
  useEffect(() => {
    latest.current = { task, onStarted }
  })
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function run() {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    const { task: current, onStarted: done } = latest.current
    try {
      let started: TaskResponse | null = null
      try {
        started = (await startTask(current.id, current.version)).data
        toast.add({ type: "success", title: "Started", description: "The task is now In progress." })
      } catch (err) {
        const fresh = await getTask(current.id).then(({ data }) => data, () => null)
        if (!fresh || fresh.contentLocked) {
          if (mounted.current) setError(apiErrorMessage(err, "Couldn't start the task. Please try again."))
          return
        }
        started = fresh
      }
      notifyTasksChanged()
      await done(started)
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return { taskId: task.id, busy, error, start: () => void run() }
}

/**
 * Start gate — what a locked task shows in place of its content (task view, review page, Details panel): a "Start task"
 * card with the task's name, project, deadline and manager, and Start. Behind it a frosted placeholder in the shape of
 * the content; it holds no task data (the server sent none), is `inert` and hidden from assistive tech, so there is
 * nothing to focus, follow or copy.
 *
 * Start comes from the view's {@link TaskStartContext} when it has one for this task (the top bar's Start is the same
 * action), else from its own {@link useTaskStart} with `onStarted`.
 */
export default function StartTaskGate({
  task,
  members = [],
  membersLoading = false,
  currentUserId = null,
  projectName,
  onStarted,
  variant = "page",
  className,
}: {
  task: GateTask
  /** The task's board roster, for the manager's name. */
  members?: readonly WorkspaceMemberRow[]
  membersLoading?: boolean
  currentUserId?: string | null
  /** "Brand › Project" when the opener already knows it (a Details panel's place); else read from the project tree. */
  projectName?: string | null
  /** After a successful Start: re-read the task so its content shows. Unused when the view shares its Start. */
  onStarted?: (task: TaskResponse) => void | Promise<void>
  /** "page" fills the task view's body; "panel" sits in the Details sheet. */
  variant?: "page" | "panel"
  className?: string
}) {
  const shared = useContext(TaskStartContext)
  const own = useTaskStart(task, (started) => onStarted?.(started))
  const controller = shared && shared.taskId === task.id ? shared : own
  const titleId = useId()
  const errorId = useId()

  const tree = useClientTreeIfAny()
  const place = tree?.byId
    ? taskPlace(tree.byId, tree.foldersByClient ?? new Map(), task.clientId, task.projectFolderId ?? null)
    : null
  const project = projectName
    ? projectName
    : place?.brand
    ? place.project
      ? `${place.brand.name} › ${place.project.name}`
      : place.brand.name
    : task.clientId == null
      ? "No project"
      : null

  let manager: React.ReactNode = null
  if (!task.managerId) manager = "No manager"
  else if (task.managerRemoved && task.managerRemovedName) manager = task.managerRemovedName
  else {
    const member = members.find((m) => m.userId === task.managerId)
    if (member) manager = task.managerId === currentUserId ? "You" : memberDisplayName(member)
    else if (membersLoading) manager = <Skeleton className="h-4 w-24" />
  }

  const facts: { label: string; value: React.ReactNode }[] = [
    ...(project ? [{ label: "Project", value: project }] : []),
    { label: "Deadline", value: formatDeadline(task, { zoneHint: true }) },
    ...(manager ? [{ label: "Manager", value: manager }] : []),
  ]

  return (
    <div
      data-slot="start-task-gate"
      className={cn(
        "relative isolate flex min-h-0 flex-1 items-start justify-center overflow-hidden",
        variant === "page" ? "min-h-[28rem] p-4 sm:items-center sm:p-8" : "min-h-[22rem] rounded-xl p-1 pt-4",
        className
      )}
    >
      <GatePlaceholder variant={variant} />

      <Card
        role="region"
        aria-labelledby={titleId}
        className="relative z-10 flex w-full max-w-md flex-col gap-4 p-5 shadow-lg"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
            <Lock className="size-4" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id={titleId} className="font-heading text-lg font-semibold text-foreground">
              Start task
            </h2>
            <p className="text-sm font-medium break-words text-foreground">{task.title}</p>
          </div>
        </div>

        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="contents">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="min-w-0 truncate font-medium text-foreground">{fact.value}</dd>
            </div>
          ))}
        </dl>

        <p className="text-sm text-muted-foreground">{START_GATE_COPY}</p>

        {controller.error && (
          <p id={errorId} role="alert" className="text-sm text-destructive">
            {controller.error}
          </p>
        )}

        <Button
          className="self-start"
          disabled={controller.busy}
          aria-describedby={controller.error ? errorId : undefined}
          onClick={controller.start}
        >
          {controller.busy ? <Spinner className="size-4" /> : <Play aria-hidden="true" />}
          <span>{controller.busy ? "Starting…" : "Start"}</span>
        </Button>
      </Card>
    </div>
  )
}

/**
 * The frosted glass behind the Start card: grey blocks shaped like a brief, a player and a file list, blurred. Nothing
 * in it comes from the task. `inert` keeps it out of the tab order and away from clicks, `aria-hidden` from screen
 * readers.
 */
function GatePlaceholder({ variant }: { variant: "page" | "panel" }) {
  return (
    <div
      inert
      aria-hidden="true"
      data-slot="start-task-gate-placeholder"
      className="pointer-events-none absolute inset-0 -z-10 select-none"
    >
      {variant === "page" ? (
        <div className="flex h-full gap-4 p-4">
          <div className="flex flex-1 flex-col gap-3">
            <Skeleton className="aspect-video w-full max-h-[60%] animate-none rounded-xl" />
            <Skeleton className="h-4 w-2/3 animate-none" />
            <Skeleton className="h-4 w-1/2 animate-none" />
          </div>
          <div className="hidden w-80 flex-col gap-3 lg:flex">
            <Skeleton className="h-8 w-full animate-none" />
            <Skeleton className="h-24 w-full animate-none" />
            <Skeleton className="h-4 w-3/4 animate-none" />
            <Skeleton className="h-4 w-2/3 animate-none" />
            <Skeleton className="h-16 w-full animate-none" />
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col gap-3 p-1">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="grid grid-cols-[minmax(5.5rem,8rem)_minmax(0,1fr)] gap-3">
              <Skeleton className="h-4 animate-none" />
              <Skeleton className="h-4 animate-none" />
            </div>
          ))}
          <Skeleton className="h-24 w-full animate-none" />
        </div>
      )}
      <div className="absolute inset-0 bg-background/40 backdrop-blur-md" />
    </div>
  )
}
