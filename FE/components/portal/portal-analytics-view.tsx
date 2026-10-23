"use client"

import type { PortalTask } from "@/lib/api"
import { HelpTip } from "@/components/ui/help-tip"

/** A project's share of finished work, for the progress bars. */
interface ProjectProgress {
  id: string
  name: string
  decided: number
  sent: number
}

/** Where every number on this view comes from — it sits behind the first figure's (?), the view has no title of its own. */
const SCOPE_NOTE =
  "Counted from the deliveries on this link — their status and dates. Nothing about the team's own work is here: no people, hours or costs."

/** Delivery counted the way the client sees it: a piece that has been sent to them, whatever they did with it next. */
const isSent = (task: PortalTask) => task.status !== "IN_PROGRESS"
const isDecided = (task: PortalTask) => task.status === "APPROVED" || task.status === "CLOSED"

/** Whole days between a delivery and the client's decision on it, for the pieces where both moments are known. */
function averageResponseDays(tasks: PortalTask[]): number | null {
  const spans = tasks
    .map((task) => {
      const sentAt = task.deliverable?.uploadedAt ? Date.parse(task.deliverable.uploadedAt) : NaN
      const decidedAt = task.clientReviewedAt ? Date.parse(task.clientReviewedAt) : NaN
      return Number.isFinite(sentAt) && Number.isFinite(decidedAt) && decidedAt >= sentAt
        ? (decidedAt - sentAt) / 86_400_000
        : null
    })
    .filter((d): d is number => d !== null)
  if (spans.length === 0) return null
  return spans.reduce((sum, d) => sum + d, 0) / spans.length
}

/**
 * VX-R09 — the client's own progress, counted from what they can already see on this portal: pieces sent to them,
 * pieces still waiting on them, how quickly they answer, and how far each project has got.
 *
 * <p>Deliberately nothing of the agency's own production: no person, no hours, no cost, no internal stage. Those live
 * in the team's analytics, and a client link has never carried them.
 */
export default function PortalAnalyticsView({
  tasks,
  projects,
}: {
  /** The tasks in view (already narrowed by the project picker). */
  tasks: PortalTask[]
  /** The projects this link covers: id and name, for the progress bars. */
  projects: { id: number; name: string }[]
}) {
  const sent = tasks.filter(isSent)
  const waiting = sent.filter((task) => task.needsYourAction)
  const response = averageResponseDays(sent)

  const progress: ProjectProgress[] = projects
    .map((project) => {
      const own = sent.filter((task) => task.clientId === project.id)
      return { id: String(project.id), name: project.name, decided: own.filter(isDecided).length, sent: own.length }
    })
    .filter((row) => row.sent > 0)

  return (
    <section className="flex flex-col gap-5" aria-label="Progress">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Delivered to you"
          value={String(sent.length)}
          tip={["Pieces sent for your review so far.", SCOPE_NOTE]}
        />
        <Stat
          label="Awaiting your review"
          value={String(waiting.length)}
          tip="Waiting on your approval or changes."
          hint={waiting.length === 0 ? "Nothing is waiting on you." : undefined}
        />
        <Stat
          label="Your average response"
          value={response === null ? "—" : `${response < 1 ? response.toFixed(1) : Math.round(response)} days`}
          tip="From a piece reaching you to your decision on it."
          // Why there's no figure yet — a state, so it stays printed.
          hint={response === null ? "Shown once you've decided on a delivery." : undefined}
        />
      </div>

      {progress.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <h2 className="text-sm font-semibold">Delivery progress</h2>
          <ul className="flex flex-col gap-3">
            {progress.map((row) => {
              const percent = Math.round((row.decided / row.sent) * 100)
              return (
                <li key={row.id} className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="w-40 shrink-0 truncate text-muted-foreground">{row.name}</span>
                  <span
                    className="h-2 min-w-32 flex-1 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${row.name} decided`}
                  >
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {row.decided} of {row.sent} decided
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

/** One figure: its name with a (?) holding what it counts, the value, and a state line only when there is one. */
function Stat({ label, value, tip, hint }: { label: string; value: string; tip: string | string[]; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border p-4">
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-muted-foreground">{label}</span>
        <HelpTip topic={label} content={tip} />
      </div>
      <span className="font-heading text-3xl font-bold tracking-tight">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}
