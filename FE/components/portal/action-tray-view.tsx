"use client"

import { useId, useRef, useState } from "react"
import {
  CalendarDays,
  ChartNoAxesColumn,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  LayoutGrid,
  List,
  MessageSquareWarning,
  Plus,
  Star,
} from "lucide-react"

import {
  ApiError,
  PORTAL_RATING_ALREADY_SUBMITTED,
  PORTAL_RATING_NOT_ELIGIBLE,
  approveDeliverable,
  requestChanges,
  submitPortalRating,
} from "@/lib/api"
import { portalErrorMessage } from "@/lib/portal-errors"
import type { PortalTask } from "@/lib/api"
import { cn } from "@/lib/utils"
import { portalPeriodName, usePortal } from "@/lib/hooks/use-portal"
import { PORTAL_STATUS_LABELS, PORTAL_STATUS_STYLES } from "@/lib/constants/portal"
import { formatPortalDeadline, formatPortalDateTime } from "@/lib/portal-format"
import { decodePortalText } from "@/lib/portal-text"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import Typewriter from "@/components/fancy/text/typewriter"
import PortalGlancePanel from "@/components/portal/portal-glance-panel"
import DeliverableGrid from "@/components/portal/deliverable-grid"
import DeliverableCalendar from "@/components/portal/deliverable-calendar"
import PortalAnalyticsView from "@/components/portal/portal-analytics-view"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import PortalUpdatesCard from "@/components/portal/portal-updates-card"
import NewRequestDialog from "@/components/portal/new-request-dialog"
import { EmptyActionTrayIllustration } from "@/components/portal/empty-action-tray-illustration"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/**
 * The greeting plays once per tab rather than on every visit to this page:
 * it's a welcome, and re-typing it each time a client clicks back from Files
 * would be noise. Session storage, not local, so opening the link fresh
 * tomorrow greets them again.
 */
function welcomeStorageKey(token: string): string {
  return `hustlytasker.portalWelcomeSeen.${token}`
}

function hasSeenWelcome(token: string): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.sessionStorage.getItem(welcomeStorageKey(token)) === "1"
  } catch {
    // Storage blocked — greet them, which is the friendlier failure.
    return false
  }
}

function markWelcomeSeen(token: string): void {
  try {
    window.sessionStorage.setItem(welcomeStorageKey(token), "1")
  } catch {
    // Nothing to do; the greeting just plays again next navigation.
  }
}

/** "Good morning" / "Good afternoon" / "Good evening" by the client's own clock. */
function timeOfDayGreeting(now = new Date()) {
  const hour = now.getHours()
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

/** Select value for "every project" — can't collide with a client id (those are numbers). */
const ALL_PROJECTS = "all"

/**
 * The snapshot doesn't say whether a task was rated, so this browser remembers it. Another browser just gets the
 * "already rated" answer from the backend and remembers it then.
 */
function ratedStorageKey(token: string): string {
  return `hustlytasker.portalRated.${token}`
}

function readRatedTasks(token: string): Set<string> {
  if (typeof window === "undefined") return new Set()
  try {
    const raw = window.localStorage.getItem(ratedStorageKey(token))
    const ids = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [])
  } catch {
    return new Set()
  }
}

function storeRatedTasks(token: string, ids: Set<string>): void {
  try {
    window.localStorage.setItem(ratedStorageKey(token), JSON.stringify([...ids]))
  } catch {
    // Storage blocked — the rate button just comes back on reload, and the backend refuses a second rating.
  }
}

/**
 * The portal's landing section: the client's review queue. Only work the team
 * has finished and handed over appears here — the deliveries waiting on the
 * client up top, and the ones they've already decided kept below for reference.
 * Work the editor is still producing stays off the tray until it's sent.
 *
 * Approve and Request changes are the only two writes on this page, and both
 * go through the same server-side gate — a link created without approval
 * rights closes both endpoints, so a 403 here is a legitimate answer rather
 * than a bug to work around.
 */
export default function ActionTrayView() {
  // Round B/C: `workspaces` = where a new request is filed; `periods` = the payroll period names of the tasks.
  const { token, tasks, workspaces, periods, brands, acceptsRequests, appearance, refresh } = usePortal()
  // Grid first: posters and badges let a client pick what to look at without knowing the agency's workflow.
  const [view, setView] = useState<"grid" | "list" | "calendar" | "analytics">("grid")
  const [project, setProject] = useState<string>(ALL_PROJECTS)
  // Safe to read storage in the initialiser: this view only mounts once the
  // snapshot has resolved, which is always after hydration.
  // No header set by the agency ⇒ no welcome either (it plays in the header's place).
  const [greeted, setGreeted] = useState(() => !appearance.showProjectHeader || hasSeenWelcome(token))
  // The agency's "Start with header collapsed": a returning client sees one line and goes straight to the work.
  const [headerOpen, setHeaderOpen] = useState(!appearance.headerCollapsed)
  const [requestOpen, setRequestOpen] = useState(false)
  // Same timing guarantee as `greeted` above: storage is only read after the snapshot resolved on the client.
  const [ratedIds, setRatedIds] = useState<Set<string>>(() => readRatedTasks(token))

  function markRated(taskId: string) {
    setRatedIds((prev) => {
      const next = new Set(prev).add(taskId)
      storeRatedTasks(token, next)
      return next
    })
  }

  // IN_PROGRESS is every internal phase (not started, editing, internal review) plus a cut the team pulled back
  // after uploading a new version — none of it is the client's to see yet. It reappears here once it's sent again.
  const inProject = (task: PortalTask) => project === ALL_PROJECTS || String(task.clientId) === project
  const projectTasks = tasks.filter(inProject)
  const deliveredTasks = projectTasks.filter((task) => task.status !== "IN_PROGRESS")
  const clientName = brands.find((b) => b.parentId == null)?.name ?? null
  // The link's own client is "All projects" (everything the link covers); the picker narrows to one campaign.
  const campaigns = brands.filter((b) => b.parentId != null)
  const needsAction = deliveredTasks.filter((task) => task.needsYourAction)
  const reviewed = deliveredTasks.filter((task) => !task.needsYourAction)
  const readyLine =
    needsAction.length === 0
      ? "You're all caught up — anything new lands here first."
      : `${needsAction.length} ${needsAction.length === 1 ? "piece is" : "pieces are"} ready for your review`
  const projectPicker =
    campaigns.length > 0 ? (
      <Select
        items={[
          { value: ALL_PROJECTS, label: "All projects" },
          ...campaigns.map((b) => ({ value: String(b.id), label: b.name })),
        ]}
        value={project}
        onValueChange={(v) => v && setProject(v as string)}
      >
        <SelectTrigger className="h-9 w-48" aria-label="Project">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_PROJECTS}>All projects</SelectItem>
          {campaigns.map((b) => (
            <SelectItem key={b.id} value={String(b.id)}>
              {b.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : null

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem] lg:gap-10">
      <div className="flex min-w-0 flex-col gap-8">
        {appearance.showProjectHeader ? (
          // Fixed height across both states (open) so handing over from the greeting to the real header doesn't
          // shift the page under the reader.
          <header className={cn("flex flex-col justify-start gap-2", (!greeted || headerOpen) && "min-h-[5.5rem]")}>
            {!greeted ? (
              <h1 className="text-3xl leading-tight font-bold tracking-tight text-foreground">
                <Typewriter
                  text="Welcome to HustlyTasker!"
                  speed={70}
                  waitTime={1200}
                  loop={false}
                  cursorChar="_"
                  cursorClassName="ml-1 text-primary-ink"
                  onComplete={() => {
                    markWelcomeSeen(token)
                    setGreeted(true)
                  }}
                />
              </h1>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-3 duration-500 animate-in fade-in">
                <div className="flex min-w-0 flex-col gap-1.5">
                  {headerOpen && (
                    <h1 className="text-3xl leading-tight font-bold tracking-tight text-foreground">
                      {timeOfDayGreeting()}
                      {clientName ? `, ${clientName}` : ""}
                    </h1>
                  )}
                  <div className="flex items-center gap-2">
                    {/* The client's task first — what's waiting on them — before anything about the agency's workflow. */}
                    <p className={cn("text-sm", headerOpen ? "text-muted-foreground" : "font-medium text-foreground")}>
                      {readyLine}
                    </p>
                    <button
                      type="button"
                      aria-expanded={headerOpen}
                      onClick={() => setHeaderOpen(!headerOpen)}
                      className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {headerOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                      {headerOpen ? "Less" : "More"}
                    </button>
                  </div>
                </div>
                {projectPicker}
              </div>
            )}
          </header>
        ) : (
          projectPicker && <div className="flex justify-end">{projectPicker}</div>
        )}

        {greeted && tasks.length > 0 && (
          <SegmentedToggle
            value={view}
            onChange={setView}
            options={[
              { value: "grid", label: "Grid", icon: LayoutGrid },
              { value: "list", label: "List", icon: List },
              { value: "calendar", label: "Calendar", icon: CalendarDays },
              // VX-R09 — the client's own progress, from the deliveries on this link.
              { value: "analytics", label: "Analytics", icon: ChartNoAxesColumn },
            ]}
          />
        )}

        {view === "analytics" && (
          <PortalAnalyticsView
            tasks={projectTasks}
            projects={(project === ALL_PROJECTS ? brands : brands.filter((b) => String(b.id) === project)).map((b) => ({
              id: b.id,
              name: b.name,
            }))}
          />
        )}

        {/* The one view that also shows work still in progress: its due date is useful for planning, even before
            there's anything to open. */}
        {view === "calendar" && (
          <DeliverableCalendar
            tasks={projectTasks}
            onOpen={(task) => task.productLink && window.open(task.productLink, "_blank", "noopener,noreferrer")}
          />
        )}

        {view === "grid" && deliveredTasks.length > 0 && (
          <DeliverableGrid
            tasks={[...needsAction, ...reviewed]}
            canOpen={(task) => !!task.productLink}
            // The review page is where approving happens — the same page the list's "View delivery" opens.
            onOpen={(task) => task.productLink && window.open(task.productLink, "_blank", "noopener,noreferrer")}
            emptyText="Nothing here yet."
            periodNameOf={(task) => portalPeriodName(periods, task.payrollPeriodId)}
          />
        )}

        {view === "list" && needsAction.length > 0 && (
          <section className="flex flex-col gap-3">
            {/* Lime on the first card only (the next decision); the others' Approve is outlined. The aside's "Get updates"
                (portal-updates-card.tsx, outside this file) is a second lime fill on this page until its own fix. */}
            {needsAction.map((task, index) => (
              <ActionCard key={task.id} task={task} onDone={refresh} primary={index === 0} />
            ))}
          </section>
        )}

        {view !== "calendar" && view !== "analytics" && needsAction.length === 0
          && (view === "list" || deliveredTasks.length === 0) && (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <EmptyActionTrayIllustration className="h-40 w-auto max-w-[16rem]" />
            <div className="flex max-w-sm items-center gap-1.5">
              <p className="text-sm text-muted-foreground">
                {deliveredTasks.length === 0 ? "Nothing has been sent to you for review yet." : "Every video is decided."}
              </p>
              <HelpTip
                label="About your review tray"
                content={
                  deliveredTasks.length === 0 ? "Finished work lands here first." : "The tray clears itself as you act."
                }
              />
            </div>
            {/* No workspace means the team has no ACTIVE workspace to file under, which
                the backend would reject — say so rather than fail on send. */}
            <Button
              className="gap-1.5"
              disabled={workspaces.length === 0 || !acceptsRequests}
              onClick={() => setRequestOpen(true)}
            >
              <Plus className="size-4" />
              New request
            </Button>
            {!acceptsRequests ? (
              <p className="text-xs text-muted-foreground">
                The team has paused new requests — reach out to them directly if you need something.
              </p>
            ) : (
              workspaces.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  New requests aren&apos;t available yet — the team has no active folder to add them to.
                </p>
              )
            )}
          </div>
        )}

        <NewRequestDialog open={requestOpen} onOpenChange={setRequestOpen} />

        {view === "list" && reviewed.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">Already reviewed</h2>
            <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {reviewed.map((task) => (
                <TaskRow key={task.id} task={task} rated={ratedIds.has(task.id)} onRated={markRated} />
              ))}
            </ul>
          </section>
        )}
      </div>

      <aside className="flex flex-col gap-5 lg:border-l lg:border-border lg:pl-8">
        <PortalGlancePanel />
        <PortalUpdatesCard />
      </aside>
    </div>
  )
}

function StatusBadge({ task }: { task: PortalTask }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", PORTAL_STATUS_STYLES[task.status])}>
      {PORTAL_STATUS_LABELS[task.status]}
    </span>
  )
}

/**
 * WP3.G (B8) — the version the card shows the client, "V3": the snapshot's `deliverable.versionNumber`, the latest output
 * as sent to them. The decision routes carry no version (they act on the task as it is), so this names what the client
 * is looking at; the team's side stores it with each Request changes note (B2). Null for a delivery with no media (a
 * link-only task), where the buttons stay unnamed.
 */
function deliveredVersionTag(task: Pick<PortalTask, "deliverable">): string | null {
  const version = task.deliverable?.versionNumber
  return version != null ? `V${version}` : null
}

function DeliveryLink({ task }: { task: PortalTask }) {
  if (!task.productLink) return null
  return (
    <a
      href={task.productLink}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-ink hover:underline"
    >
      <ExternalLink className="size-3.5" />
      View delivery
    </a>
  )
}

function ActionCard({ task, onDone, primary }: { task: PortalTask; onDone: () => void; primary: boolean }) {
  const { token, access, periods } = usePortal()
  const [approving, setApproving] = useState(false)
  const [changesOpen, setChangesOpen] = useState(false)
  const titleId = useId()

  const deadline = formatPortalDeadline(task)
  const periodName = portalPeriodName(periods, task.payrollPeriodId)
  const version = deliveredVersionTag(task)

  async function handleApprove() {
    setApproving(true)
    try {
      await approveDeliverable(token, task.id)
      // Approving records the client's OK; the team still confirms the work on their side (spec v2 §9.5), so nothing
      // here may read as "finished".
      toast.add({
        type: "success",
        title: version ? `Approved ${version} of "${task.title}"` : `Approved "${task.title}"`,
        description: "Thanks — the team will finalise it.",
      })
      onDone()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't approve this",
        description: portalErrorMessage(err, "Please try again."),
      })
    } finally {
      setApproving(false)
    }
  }

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={titleId} className="text-base font-semibold text-foreground">
            {task.title}
          </h3>
          {deadline && (
            <p className="text-sm text-muted-foreground">Due {deadline}</p>
          )}
          {periodName && <p className="text-xs text-muted-foreground">Period: {periodName}</p>}
        </div>
        <StatusBadge task={task} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* VX-D28: only an Approver link decides; Viewer/Commenter links see the work without the buttons. Each button
            names the version on the card (B8) and is described by the card's title, so a list of them stays apart. */}
        {access.canApprove ? (
          <>
            <Button
              size="sm"
              variant={primary ? "default" : "outline"}
              className="gap-1.5"
              disabled={approving}
              aria-describedby={titleId}
              onClick={handleApprove}
            >
              {approving ? <Spinner className="size-4" /> : <CheckCircle2 className="size-4" />}
              {version ? `Approve ${version}` : "Approve"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              aria-describedby={titleId}
              onClick={() => setChangesOpen(true)}
            >
              <MessageSquareWarning className="size-4" />
              {version ? `Request changes on ${version}` : "Request changes"}
            </Button>
          </>
        ) : (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Your link can view this.
            <HelpTip label="About view-only links" content="Approval is up to the team's approver." />
          </span>
        )}
        <span className="ml-auto">
          <DeliveryLink task={task} />
        </span>
      </div>

      <RequestChangesDialog
        task={task}
        open={changesOpen}
        onOpenChange={setChangesOpen}
        onDone={onDone}
      />
    </article>
  )
}

function RequestChangesDialog({
  task,
  open,
  onOpenChange,
  onDone,
}: {
  task: PortalTask
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { token } = usePortal()
  const [feedback, setFeedback] = useState("")
  const [submitting, setSubmitting] = useState(false)
  // The (?) in the header is the first thing a dialog would focus; the note is where the client starts typing.
  const feedbackRef = useRef<HTMLTextAreaElement>(null)
  const version = deliveredVersionTag(task)

  async function handleSubmit() {
    setSubmitting(true)
    try {
      await requestChanges(token, task.id, { feedback })
      toast.add({
        type: "success",
        title: version ? `Your notes on ${version} have been sent` : "Your notes have been sent",
      })
      setFeedback("")
      onOpenChange(false)
      onDone()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't send your notes",
        description: portalErrorMessage(err, "Please try again."),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={feedbackRef}>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>{version ? `Request changes on ${version}` : "Request changes"}</DialogTitle>
            <HelpTip
              topic="Request changes"
              content="The more specific the better — this goes straight to the people doing the work."
            />
          </div>
          <DialogDescription>Tell the team what to adjust on &ldquo;{task.title}&rdquo;.</DialogDescription>
        </DialogHeader>
        <textarea
          ref={feedbackRef}
          autoFocus
          rows={6}
          maxLength={10000}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="e.g. The logo at 0:14 should be the new one, and the music is a little loud under the voiceover."
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {/* The backend rejects an empty note outright, so don't let it be sent. */}
          <Button disabled={submitting || !feedback.trim()} onClick={handleSubmit} className="gap-2">
            {submitting && <Spinner className="size-4" />}
            Send notes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TaskRow({
  task,
  rated,
  onRated,
}: {
  task: PortalTask
  rated: boolean
  onRated: (taskId: string) => void
}) {
  const { periods } = usePortal()
  const [rateOpen, setRateOpen] = useState(false)
  const deadline = formatPortalDeadline(task)
  const periodName = portalPeriodName(periods, task.payrollPeriodId)
  // WP3.G (CO-23): `clientReviewedAt` dates portal decisions only — a send or a review-link decision clears it — while the
  // portal note is never cleared. So the note is the open request's only while the work is at Changes requested with
  // that time; otherwise it belongs to an earlier round, or a later decision replaced it, and printing it (under the
  // approval's date, or with none) would mislead.
  const reviewedAt = formatPortalDateTime(task.clientReviewedAt)
  const notesOfThisRequest =
    task.status === "CHANGES_REQUESTED" && reviewedAt && task.clientFeedback ? decodePortalText(task.clientFeedback) : null
  // The backend lets approved (or completed) work be rated once.
  const canRate = task.status === "APPROVED"

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium text-foreground">{task.title}</span>
          {deadline && <span className="text-xs text-muted-foreground">Due {deadline}</span>}
          {periodName && <span className="text-xs text-muted-foreground">Period: {periodName}</span>}
        </div>
        <div className="flex items-center gap-3">
          {canRate &&
            (rated ? (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Star className="size-3.5 fill-amber-400 text-amber-400" />
                Rated
              </span>
            ) : (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setRateOpen(true)}>
                <Star className="size-3.5" />
                Rate this work
              </Button>
            ))}
          <DeliveryLink task={task} />
          <StatusBadge task={task} />
        </div>
      </div>
      {notesOfThisRequest && (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Your notes</span>
          <span className="text-xs"> · {reviewedAt}</span>
          <br />
          {notesOfThisRequest}
        </p>
      )}
      {canRate && !rated && (
        <RateTaskDialog task={task} open={rateOpen} onOpenChange={setRateOpen} onRated={() => onRated(task.id)} />
      )}
    </li>
  )
}

const RATING_QUESTIONS = [
  { key: "creativeQuality", label: "Creative quality" },
  { key: "responsiveness", label: "Responsiveness" },
  { key: "communication", label: "Communication" },
] as const

type RatingKey = (typeof RATING_QUESTIONS)[number]["key"]

const RATING_HELP = "Your rating goes to the team. You can rate each piece of work once."

function StarPicker({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  disabled: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-foreground">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} of 5`}
            disabled={disabled}
            onClick={() => onChange(n)}
            className="rounded p-0.5 transition-transform hover:scale-110 disabled:hover:scale-100"
          >
            <Star className={cn("size-5", n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/50")} />
          </button>
        ))}
      </div>
    </div>
  )
}

function RateTaskDialog({
  task,
  open,
  onOpenChange,
  onRated,
}: {
  task: PortalTask
  open: boolean
  onOpenChange: (open: boolean) => void
  onRated: () => void
}) {
  const { token } = usePortal()
  const [scores, setScores] = useState<Record<RatingKey, number>>({
    creativeQuality: 0,
    responsiveness: 0,
    communication: 0,
  })
  const [feedback, setFeedback] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The dialog opens on the first question's stars, as it did before its title got a (?).
  const questionsRef = useRef<HTMLDivElement>(null)
  const complete = RATING_QUESTIONS.every((q) => scores[q.key] > 0)

  async function handleSubmit() {
    if (!complete || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await submitPortalRating(token, task.id, { ...scores, qualitativeFeedback: feedback.trim() || undefined })
      toast.add({ type: "success", title: "Thanks for your rating", description: "The team will see it." })
      onRated()
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError && err.code === PORTAL_RATING_ALREADY_SUBMITTED) {
        toast.add({ type: "info", title: "This work has already been rated" })
        onRated()
        onOpenChange(false)
        return
      }
      setError(
        err instanceof ApiError && err.code === PORTAL_RATING_NOT_ELIGIBLE
          ? "This can be rated once it's approved."
          : err instanceof ApiError && err.status === 429
            ? "Too many attempts. Wait a minute and try again."
            : "Couldn't send your rating. Please try again."
      )
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent
        className="sm:max-w-md"
        initialFocus={() => questionsRef.current?.querySelector<HTMLElement>("button:not(:disabled)") ?? true}
      >
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Rate &ldquo;{task.title}&rdquo;</DialogTitle>
            <HelpTip label="About rating this work" content={RATING_HELP} />
          </div>
          {/* Kept for aria-describedby: the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{RATING_HELP}</DialogDescription>
        </DialogHeader>
        <div ref={questionsRef} className="flex flex-col gap-3">
          {RATING_QUESTIONS.map((question) => (
            <StarPicker
              key={question.key}
              label={question.label}
              value={scores[question.key]}
              disabled={submitting}
              onChange={(value) => setScores((prev) => ({ ...prev, [question.key]: value }))}
            />
          ))}
          <textarea
            rows={3}
            maxLength={5000}
            value={feedback}
            disabled={submitting}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Anything you'd like to add? (optional)"
            className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={submitting} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!complete || submitting} onClick={() => void handleSubmit()} className="gap-2">
            {submitting && <Spinner className="size-4" />}
            Send rating
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
