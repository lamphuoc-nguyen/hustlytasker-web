"use client"

import { useEffect, useState } from "react"
import { Check, ChevronDown, ChevronUp, Minus, X } from "lucide-react"

import { ApiError, getProjectAccess } from "@/lib/api"
import type { ProjectAccessCapability, ProjectAccessResponse } from "@/lib/api"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { cn } from "@/lib/utils"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"

const WORKSPACE_ROLE_LABELS = { OWNER: "Owner", ADMIN: "Supervisor", MEMBER: "Editor" } as const

/** In the order an admin reads them: can they get in, can they change the project, can they move the work on. */
const CAPABILITY_LABELS: Record<ProjectAccessCapability, string> = {
  OPEN_PROJECT: "Open this project",
  EDIT_PROJECT: "Manage project and folders",
  CREATE_TASK: "Create, edit and assign tasks",
  MOVE_TASK: "Move this task's status",
  SEND_TO_CLIENT: "Approve & send to the client",
  CLIENT_LINK: "See or create the client link",
}

/**
 * Every branch the server can answer with, in its own words (ProjectAccessServiceImpl). A key this map doesn't know yet
 * shows a neutral sentence ({@link reasonText}) rather than the raw code.
 */
const REASONS: Record<string, string> = {
  WORKSPACE_ADMIN: "The folder's Owners and Supervisors may.",
  WORKSPACE_ADMIN_REQUIRED: "Only the folder's Owners and Supervisors may.",
  WORKSPACE_AND_AGENCY_ADMIN: "Owner or Supervisor of this folder, and Owner or Admin of the agency.",
  AGENCY_ADMIN_REQUIRED: "Owner or Supervisor here, but not an agency Owner or Admin — the brand tree belongs to the agency.",
  ANY_STATUS: "Any task in the folder, any status.",
  ASSIGNEE_INTERNAL_ONLY: "Their own task, internal statuses only — not to the client, not to Completed.",
  NOT_ASSIGNEE: "Not this task's editor.",
  ADMIN: "The folder's Owners and Supervisors may.",
  ASSIGNEE: "This task's editor, under Extended editor permissions.",
  EXTENDED_PERMISSIONS_OFF: "Extended editor permissions are off, so sending stays with the folder's Owners and Supervisors.",
  SUPERVISOR_EVERY_ROUND: "This task has been with the client before, and every later round goes back through an Owner or Supervisor.",
  ALREADY_SENT: "The link is already out there — this task has been with the client.",
  NEEDS_TASK: "Pick a task above to answer this one.",
  // MOVE_TASK, from the guard every manual move runs (status menu, drag, bulk, AI).
  LOCKED_FOR_EDITORS:
    "Status changes are locked for editors (Team permissions). They can still use Start, Submit for review and Confirm fix done.",
  OVERDUE_MANAGER_DECIDES: "The task is overdue. A manager decides the next step.",
  ADMIN_ONLY_FROM_HERE: "The task is closed or with the client. Only a manager moves it from here.",
  CLIENT_STATUSES_VIA_SEND: "Any status, but the client's statuses only through Approve & send.",
}

/** What the check is, behind the (?) after its title. */
const ACCESS_CHECK_HELP = [
  "Check one person against this project — the server answers, so it holds for what they can actually do.",
  "Each line is the answer of the same check the endpoint runs — not a copy of the rules kept in this screen. Nobody is signed in as anyone: this reports what the server would decide.",
  "Sending follows Folder settings → Team permissions: extended editor permissions and supervisor review every round.",
]

/** The sentence under a verdict: the server's reason in words, never a raw code. */
function reasonText(reason: string, verdict: string): string {
  return (
    REASONS[reason] ??
    (verdict === "ALLOWED" ? "Allowed for this person." : "Not allowed for this person on this task.")
  )
}

/**
 * VX-R10 — "what can this person do here", answered by the server. The page an admin is looking at is the admin's own
 * view, and nothing in it tells you what an editor would be allowed to do; this asks, for one person, against the very
 * project and task on screen, so two roles are compared on the same object instead of on two different examples.
 *
 * <p>Nothing here is computed in the browser: each row is the verdict of the guard that the real endpoint runs.
 */
export default function ProjectAccessCheck({
  workspaceId,
  projectId,
  members,
  tasks,
}: {
  workspaceId: string
  projectId: number
  /** The workspace roster, for names — the endpoint answers by user id. */
  members: WorkspaceMemberRow[]
  /** The tasks on screen, so the check runs against the same list the admin is reading. */
  tasks: { id: string; title: string }[]
}) {
  const [open, setOpen] = useState(false)
  const [taskId, setTaskId] = useState<string>("")
  const [personId, setPersonId] = useState<string>("")
  const [reloadKey, setReloadKey] = useState(0)

  // The tree's keyed-result pattern: a result belongs to one request, so a stale answer (another task, an older
  // retry) reads as "still loading" instead of as this question's verdict.
  const requestKey = open ? `${workspaceId}#${projectId}#${taskId}#${reloadKey}` : null
  const [result, setResult] = useState<{ key: string; data: ProjectAccessResponse | null; error: string | null } | null>(
    null
  )
  const current = result && result.key === requestKey ? result : null
  const data = current?.data ?? null
  const error = current?.error ?? null
  const loading = requestKey !== null && current === null

  useEffect(() => {
    if (!requestKey) return
    let cancelled = false
    getProjectAccess(workspaceId, projectId, taskId || null)
      .then((res) => {
        if (!cancelled) setResult({ key: requestKey, data: res.data, error: null })
      })
      .catch((err) => {
        if (!cancelled) {
          const message = err instanceof ApiError ? err.message : "Couldn't check access."
          setResult({ key: requestKey, data: null, error: message })
        }
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, workspaceId, projectId, taskId])

  const person =
    data?.members.find((m) => m.userId === personId) ??
    data?.members.find((m) => m.userId === data.taskAssigneeId) ??
    data?.members.find((m) => m.workspaceRole === "MEMBER") ??
    data?.members[0] ??
    null
  // The roster doesn't change when the task does, so the picker keeps its people while a new answer loads.
  const roster = (current?.data ?? result?.data)?.members ?? []
  const nameOf = (userId: string) => {
    const row = members.find((m) => m.userId === userId)
    return row ? memberDisplayName(row) : userId
  }

  return (
    <section className="flex flex-col gap-2" aria-label="Access check">
      {/* The (?) sits beside the toggle, not inside it, so it isn't read as part of the button's name. */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1 text-left"
        >
          <span className="text-sm font-semibold">What can the team do here?</span>
          {open ? <ChevronUp className="size-4 shrink-0" /> : <ChevronDown className="size-4 shrink-0" />}
        </button>
        <HelpTip topic="the access check" content={ACCESS_CHECK_HELP} />
      </div>

      {open && (
        <>
          <div className="flex flex-wrap gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-xs text-muted-foreground">Person</span>
              <select
                value={person?.userId ?? personId}
                onChange={(e) => setPersonId(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none"
              >
                {roster.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {nameOf(m.userId)} · {WORKSPACE_ROLE_LABELS[m.workspaceRole]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-xs text-muted-foreground">Against task</span>
              <select
                value={taskId}
                onChange={(e) => setTaskId(e.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none"
              >
                <option value="">No task — project rules only</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {loading && (
            <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <Spinner className="size-3.5" /> Asking the server...
            </p>
          )}
          {error && (
            <p className="py-2 text-xs text-destructive">
              {error}{" "}
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="underline underline-offset-2">
                Retry
              </button>
            </p>
          )}

          {!loading && !error && person && data && (
            <>
              <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
                {person.answers.map((answer) => (
                  <li key={answer.capability} className="flex items-start gap-2.5 p-2.5">
                    <VerdictIcon verdict={answer.verdict} />
                    <div className="flex min-w-0 flex-col">
                      <span
                        className={cn(
                          "text-sm",
                          answer.verdict === "ALLOWED" ? "font-medium" : "text-muted-foreground"
                        )}
                      >
                        {CAPABILITY_LABELS[answer.capability]}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {reasonText(answer.reason, answer.verdict)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {/* The values the answers depend on stay in view; where Sending's rules live is in the (?) above. */}
              <p className="text-xs text-muted-foreground">
                {person.profileRole === null
                  ? `${nameOf(person.userId)} is in this folder but has no role in the agency.`
                  : `In the agency: ${person.profileRole.charAt(0)}${person.profileRole.slice(1).toLowerCase()}.`}{" "}
                Extended editor permissions: {data.extendedEditorPermissions ? "on" : "off"} · Supervisor review every
                round: {data.supervisorReviewEveryRound ? "on" : "off"}
              </p>
            </>
          )}
        </>
      )}
    </section>
  )
}

function VerdictIcon({ verdict }: { verdict: "ALLOWED" | "DENIED" | "NEEDS_TASK" }) {
  const label = verdict === "ALLOWED" ? "Allowed" : verdict === "DENIED" ? "Not allowed" : "Needs a task"
  return (
    <span
      className={cn(
        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
        verdict === "ALLOWED" ? "bg-primary/10 text-primary-ink" : "bg-muted text-muted-foreground"
      )}
      title={label}
    >
      {verdict === "ALLOWED" ? (
        <Check className="size-3.5" />
      ) : verdict === "DENIED" ? (
        <X className="size-3.5" />
      ) : (
        <Minus className="size-3.5" />
      )}
      <span className="sr-only">{label}</span>
    </span>
  )
}
