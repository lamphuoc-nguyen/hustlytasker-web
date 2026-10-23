"use client"

import { useEffect, useMemo, useState } from "react"
import { CalendarDays, ChartNoAxesColumn, LayoutGrid, List, Monitor, Moon, Play, Smartphone, Sun } from "lucide-react"

import { getProfileSettings } from "@/lib/api"
import type { PortalAppearance, PortalTask } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { DEFAULT_PORTAL_APPEARANCE, accentVariables, appearanceFromSettings } from "@/lib/portal-appearance"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { cn, getInitials } from "@/lib/utils"
import { ProductLogo } from "@/components/brand/product-logo"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import PortalPreviewReview, { PREVIEW_ROLE_LABEL, type PreviewLinkRole } from "@/components/dashboard/project/portal-preview-review"
import { toast } from "@/components/ui/toast"
import DeliverableGrid from "@/components/portal/deliverable-grid"
import DeliverableCalendar from "@/components/portal/deliverable-calendar"
import PortalAnalyticsView from "@/components/portal/portal-analytics-view"
import { PORTAL_DELIVERABLE_BADGES, PORTAL_STATUS_STYLES } from "@/lib/constants/portal"
import { formatFileSize, formatPortalDate } from "@/lib/portal-format"

const DAY_MS = 86_400_000

/** Made-up deliverables in every state a client can see — nothing here comes from the project's real tasks. */
function sampleTasks(clientId: number): PortalTask[] {
  const now = Date.now()
  const sample = (
    id: string,
    title: string,
    status: PortalTask["status"],
    daysAgo: number,
    dueInDays: number,
    mediaKind = "VIDEO"
  ): PortalTask => ({
    id,
    title,
    status,
    needsYourAction: status === "AWAITING_REVIEW",
    deadline: new Date(now + dueInDays * DAY_MS).toISOString(),
    productLink: null,
    clientFeedback: null,
    clientReviewedAt: null,
    workspaceId: "sample",
    clientId,
    deliverable: status === "IN_PROGRESS" ? null : {
      versionNumber: 2,
      sizeBytes: mediaKind === "VIDEO" ? 184_000_000 : 2_400_000,
      mediaKind,
      durationMs: null,
      uploadedAt: new Date(now - daysAgo * DAY_MS).toISOString(),
      playbackId: null,
      thumbnailToken: null,
    },
  })
  return [
    sample("s1", "Campaign main video", "AWAITING_REVIEW", 1, 2),
    sample("s2", "Opening clip A", "AWAITING_REVIEW", 1, 4),
    sample("s3", "Opening clip B", "APPROVED", 3, -1),
    sample("s4", "Launch thumbnail", "CHANGES_REQUESTED", 4, 1, "IMAGE"),
    sample("s5", "Teaser cut", "IN_PROGRESS", 0, 8),
    sample("s6", "Behind the scenes", "IN_PROGRESS", 0, 11),
    sample("s7", "Launch promo", "CLOSED", 12, -6),
  ]
}

/**
 * How the client portal home will look, with sample content only: pick the theme, the brand/project, and a desktop
 * or phone width. Clearly labelled "sample" — it shows layout, not what any client can actually access (that's the
 * share link's scope, checked by the backend on the real portal).
 */
export default function PortalPreviewDialog({
  open,
  onOpenChange,
  defaultClientId,
  appearance: draftAppearance,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The brand/project shown first; the first brand when omitted. */
  defaultClientId?: number
  /** A look to preview (the settings page's unsaved draft). Omitted: the agency's saved look. */
  appearance?: PortalAppearance
}) {
  const { roots, byId } = useClientTree()
  const { profile } = useActiveWorkspace()
  // Mounted only while open, so this reads the saved look once per opening.
  const [saved, setSaved] = useState<PortalAppearance | null>(null)
  useEffect(() => {
    if (draftAppearance || !profile) return
    let cancelled = false
    getProfileSettings(profile.id)
      .then(({ data }) => !cancelled && setSaved(appearanceFromSettings(data)))
      .catch(() => {
        // The defaults are a fine preview when the saved look can't be read.
      })
    return () => {
      cancelled = true
    }
  }, [draftAppearance, profile])
  const look = draftAppearance ?? saved ?? { ...DEFAULT_PORTAL_APPEARANCE, agencyName: profile?.name ?? null }

  const [theme, setTheme] = useState<"light" | "dark">(look.theme === "DARK" ? "dark" : "light")
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop")
  const [clientId, setClientId] = useState(defaultClientId ?? roots[0]?.id ?? 0)
  const [headerOpen, setHeaderOpen] = useState(!look.headerCollapsed)
  // The saved look arrives after the first render — start from it once it does (adjusted during render).
  const [startedFrom, setStartedFrom] = useState<PortalAppearance | null>(null)
  if (saved && saved !== startedFrom) {
    setStartedFrom(saved)
    setTheme(saved.theme === "DARK" ? "dark" : "light")
    setHeaderOpen(!saved.headerCollapsed)
  }
  const [view, setView] = useState<"grid" | "list" | "calendar" | "analytics">("grid")
  // VX-E15: the sample review page, and which link role's controls it shows.
  const [openTask, setOpenTask] = useState<PortalTask | null>(null)
  const [role, setRole] = useState<PreviewLinkRole>("APPROVER")

  const client = byId.get(clientId)
  // The portal greets the link's own client — for a campaign, that's its brand.
  const greeted = client?.parentId != null ? byId.get(client.parentId) : client
  const tasks = useMemo(() => sampleTasks(clientId), [clientId])
  const waiting = tasks.filter((t) => t.needsYourAction).length
  const openSample = (task: PortalTask) => {
    if (task.status === "IN_PROGRESS") {
      toast.add({
        type: "info",
        title: `Sample: "${task.title}"`,
        description: "Still in progress — on the live portal a client sees it only once it's sent for review.",
      })
      return
    }
    setOpenTask(task)
  }
  const projectItems = roots.flatMap((root) => [
    { value: String(root.id), label: root.name },
    ...root.children.map((c) => ({ value: String(c.id), label: `${root.name} / ${c.name}` })),
  ])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-[min(1100px,96vw)] max-w-none flex-col gap-3 sm:max-w-none">
        <DialogHeader>
          <DialogTitle>Client portal preview</DialogTitle>
          <DialogDescription>Sample content — nothing here is live.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "Light", icon: Sun },
              { value: "dark", label: "Dark", icon: Moon },
            ]}
          />
          <Select items={projectItems} value={String(clientId)} onValueChange={(v) => v && setClientId(Number(v))}>
            <SelectTrigger className="h-8 w-56 text-sm" aria-label="Brand or project">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {projectItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SegmentedToggle
            value={device}
            onChange={setDevice}
            options={[
              { value: "desktop", label: "Desktop", icon: Monitor },
              { value: "mobile", label: "Mobile", icon: Smartphone },
            ]}
          />
          {/* VX-E15: see what a client with each kind of share link gets — a preview of controls, not of rights. */}
          <Select
            items={(Object.keys(PREVIEW_ROLE_LABEL) as PreviewLinkRole[]).map((r) => ({ value: r, label: `As ${PREVIEW_ROLE_LABEL[r]}` }))}
            value={role}
            onValueChange={(v) => v && setRole(v as PreviewLinkRole)}
          >
            <SelectTrigger className="h-8 w-40 text-sm" aria-label="Link role to preview">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(PREVIEW_ROLE_LABEL) as PreviewLinkRole[]).map((r) => (
                <SelectItem key={r} value={r}>
                  As {PREVIEW_ROLE_LABEL[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-muted/40 p-3">
          {/* `light`/`dark` scope the portal's colours to this frame, whatever theme the dashboard is in. */}
          <div
            className={cn(
              theme,
              "mx-auto overflow-hidden rounded-lg border border-border bg-background text-foreground shadow-sm",
              device === "mobile" ? "w-[390px]" : "w-full"
            )}
            style={accentVariables(look.accent) ?? undefined}
          >
            <header className="flex items-center gap-6 border-b border-border px-5 py-3">
              <PortalMark appearance={look} />
              {device === "desktop" && (
                <nav className="flex gap-5 text-sm" aria-label="Sample portal navigation">
                  <span className="font-semibold">Projects</span>
                  {/* Only where the brand takes requests (its own server-side switch) — no upload the client couldn't use. */}
                  {greeted?.raw.acceptsRequests && <span className="text-muted-foreground">Requests</span>}
                  <span className="text-muted-foreground">Files</span>
                  <span className="text-muted-foreground">Billing</span>
                  <span className="text-muted-foreground">Chat</span>
                </nav>
              )}
              <span className="ml-auto flex size-7 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                {getInitials(greeted?.name ?? "Client")}
              </span>
            </header>

            <div className="flex items-center gap-1.5 border-b border-border bg-secondary px-5 py-2 text-xs text-secondary-foreground">
              <p>
                Preview · sample content, shown as {role === "APPROVER" ? "an" : "a"} {PREVIEW_ROLE_LABEL[role]} link.
              </p>
              <HelpTip
                label="About this preview"
                content="This is not a live client session — nothing here is sent or saved."
              />
            </div>

            {openTask ? (
              <PortalPreviewReview
                task={openTask}
                projectName={client?.name ?? "Project"}
                role={role}
                onBack={() => setOpenTask(null)}
              />
            ) : (
            <div className="flex flex-col gap-5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                {look.showProjectHeader ? (
                  <div className="flex flex-col gap-1">
                    {headerOpen && (
                      <h2 className="font-heading text-2xl font-bold tracking-tight">
                        Good morning{greeted ? `, ${greeted.name}` : ""}
                      </h2>
                    )}
                    <p className={cn("text-sm", headerOpen ? "text-muted-foreground" : "font-medium")}>
                      {waiting} {waiting === 1 ? "piece is" : "pieces are"} ready for your review{" "}
                      <button
                        type="button"
                        onClick={() => setHeaderOpen(!headerOpen)}
                        className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                      >
                        {headerOpen ? "Less" : "More"}
                      </button>
                    </p>
                  </div>
                ) : (
                  <span />
                )}
                {client && (
                  <span className="rounded-lg border border-border px-3 py-1.5 text-sm">{client.name}</span>
                )}
              </div>
              <div>
                <SegmentedToggle
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "grid", label: "Grid", icon: LayoutGrid },
                    { value: "list", label: "List", icon: List },
                    { value: "calendar", label: "Calendar", icon: CalendarDays },
                    { value: "analytics", label: "Analytics", icon: ChartNoAxesColumn },
                  ]}
                />
              </div>
              {view === "grid" ? (
                // Like the live grid: only what's been sent to the client.
                <DeliverableGrid
                  tasks={tasks.filter((t) => t.status !== "IN_PROGRESS")}
                  onOpen={openSample}
                  emptyText=""
                />
              ) : view === "list" ? (
                <SampleList tasks={tasks.filter((t) => t.status !== "IN_PROGRESS")} onOpen={openSample} />
              ) : view === "analytics" ? (
                // The real view, over the sample's tasks — the numbers are of the sample, like everything else here.
                <PortalAnalyticsView
                  tasks={tasks}
                  projects={client ? [{ id: client.id, name: client.name }] : []}
                />
              ) : (
                <DeliverableCalendar tasks={tasks} onOpen={openSample} />
              )}
            </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The live portal's List view, as layout only: what's waiting on the client first, then what they've decided. The real
 * one carries working approve / rate controls; here a row just opens the sample review, since a preview sends nothing.
 */
function SampleList({ tasks, onOpen }: { tasks: PortalTask[]; onOpen: (task: PortalTask) => void }) {
  const waiting = tasks.filter((t) => t.status === "AWAITING_REVIEW")
  const decided = tasks.filter((t) => t.status !== "AWAITING_REVIEW")
  return (
    <div className="flex flex-col gap-5">
      {waiting.length > 0 && (
        <section className="flex flex-col gap-3">
          {waiting.map((task) => (
            <SampleRow key={task.id} task={task} onOpen={onOpen} highlighted />
          ))}
        </section>
      )}
      {decided.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">Already reviewed</h3>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {decided.map((task) => (
              <SampleRow key={task.id} task={task} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function SampleRow({
  task,
  onOpen,
  highlighted,
}: {
  task: PortalTask
  onOpen: (task: PortalTask) => void
  highlighted?: boolean
}) {
  const d = task.deliverable
  // Version, weight, date — the three facts a client checks before opening a row (VX-R06).
  const meta = [
    d ? `V${d.versionNumber}` : null,
    formatFileSize(d?.sizeBytes ?? null),
    formatPortalDate(d?.uploadedAt ?? task.clientReviewedAt ?? null),
  ]
    .filter(Boolean)
    .join(" · ")
  return (
    <button
      type="button"
      onClick={() => onOpen(task)}
      className={cn(
        "flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60",
        highlighted && "rounded-xl border border-border bg-card"
      )}
    >
      {/* The same drawn stand-in the sample review uses — there is no media in a preview. */}
      <span className="relative flex aspect-video w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
        <span className="absolute inset-y-0 right-0 w-2/5 bg-secondary" aria-hidden />
        <span className="relative flex size-5 items-center justify-center rounded-full bg-background/80">
          <Play className="size-2.5" aria-hidden />
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold">{task.title}</span>
        <span className="text-xs text-muted-foreground">{meta}</span>
      </span>
      {/* One column of badges, so a client can scan for what still wants them. */}
      <span
        className={cn(
          "w-32 shrink-0 rounded-md px-2 py-0.5 text-center text-xs font-semibold",
          PORTAL_STATUS_STYLES[task.status]
        )}
      >
        {PORTAL_DELIVERABLE_BADGES[task.status]}
      </span>
    </button>
  )
}

/** The portal's top-left mark: the agency's logo and name when branding is on, else the neutral product mark. */
export function PortalMark({ appearance }: { appearance: PortalAppearance }) {
  if (!appearance.showAgencyBranding || !appearance.agencyName) {
    // VX-R03 — white label: no HustlyTasker mark anywhere the client looks, the neutral one included.
    return appearance.hideProductMark ? (
      <span className="font-heading text-lg font-bold tracking-tight">{appearance.agencyName ?? "Projects"}</span>
    ) : (
      <span className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight">
        <ProductLogo height={20} decorative />
        hustlytasker.
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      {appearance.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={appearance.logoUrl} alt="" className="size-7 shrink-0 rounded-md object-cover" />
      )}
      <span className="truncate font-heading text-lg font-semibold tracking-tight">{appearance.agencyName}</span>
    </span>
  )
}
