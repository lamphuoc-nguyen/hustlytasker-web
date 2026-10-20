"use client"

import { useState } from "react"
import { ArrowLeft, Play } from "lucide-react"

import type { PortalTask } from "@/lib/api"
import { PORTAL_DELIVERABLE_BADGES, PORTAL_STATUS_STYLES } from "@/lib/constants/portal"
import { cn, getInitials } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"

/** The share link's role (VX-D28) — what a client holding that link may do on the real portal. */
export type PreviewLinkRole = "VIEWER" | "COMMENTER" | "APPROVER"

export const PREVIEW_ROLE_LABEL: Record<PreviewLinkRole, string> = {
  VIEWER: "Viewer",
  COMMENTER: "Commenter",
  APPROVER: "Approver",
}

/** Where the sample's playhead sits, and how long the sample runs — text only; nothing plays here. */
const SAMPLE_AT = "00:18"
const SAMPLE_DURATION = "00:42"

/** What the client's review link actually offers (the same four the /r/ page has). */
const REVIEW_TOOLS: { label: string; hint: string }[] = [
  { label: "Comment", hint: "Leave a note at the current moment" },
  { label: "Section", hint: "Mark an in and out point, then comment on that stretch" },
  { label: "Draw", hint: "Draw on the paused frame; it's kept with the comment" },
  { label: "Compare", hint: "Watch this cut beside an earlier one — only on a link that shows every version" },
]

const SAMPLE_COMMENTS = [
  { who: "Sample client", at: "00:18 – 00:21", body: "Tighten the opening and keep the product in frame.", resolved: false },
  { who: "Sample reviewer", at: "00:26", body: "Updated the caption timing in this version.", resolved: false },
  { who: "Sample client", at: "00:40", body: "End card looks right.", resolved: true },
]

/**
 * VX-E15 — the client's review page inside the admin's portal preview, with sample content only. It shows how a client
 * decides, never that one can: the controls follow the link role picked in the preview (a Viewer sees no composer and no
 * decision), and pressing them records nothing — the page says so where the button was. Watermarked so a screenshot
 * can't pass for a real client session.
 */
export default function PortalPreviewReview({
  task,
  projectName,
  role,
  onBack,
}: {
  task: PortalTask
  projectName: string
  role: PreviewLinkRole
  onBack: () => void
}) {
  const [notice, setNotice] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | "open" | "resolved">("all")
  const canComment = role !== "VIEWER"
  const canDecide = role === "APPROVER"
  // Only a piece waiting on the client offers the decision; one already decided says how.
  const awaiting = task.status === "AWAITING_REVIEW"
  const shown = SAMPLE_COMMENTS.filter((c) => (filter === "all" ? true : filter === "open" ? !c.resolved : c.resolved))

  const sample = (what: string) =>
    setNotice(`Preview only — nothing was sent. On the live portal "${what}" is recorded by the server, and only for a link that allows it.`)

  return (
    <div className="flex flex-col gap-4 p-5">
      <button type="button" onClick={onBack} className="flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        Back to projects
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{projectName}</p>
          <h2 className="flex flex-wrap items-center gap-2 font-heading text-xl font-semibold">
            {task.title}
            <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-secondary-foreground">
              V{task.deliverable?.versionNumber ?? 1}
            </span>
            {/* The badge is the piece's state, which every link shows — "Your approval" is only one of them. */}
            <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", PORTAL_STATUS_STYLES[task.status])}>
              {PORTAL_DELIVERABLE_BADGES[task.status]}
            </span>
          </h2>
        </div>
        {canDecide && !awaiting ? (
          <span className="text-xs text-muted-foreground">
            {task.status === "APPROVED" ? "You approved this version." : "You asked for changes on this version."}
          </span>
        ) : canDecide ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => sample("Request changes")}>
              Request changes
            </Button>
            <Button size="sm" onClick={() => sample("Approve")}>
              Approve
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">
            A {PREVIEW_ROLE_LABEL[role]} link can&apos;t approve or ask for changes.
          </span>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-lg border border-dashed border-border bg-muted/60 px-3 py-2 text-xs">
          {notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-2">
          {/* A drawn frame, not a video: there is no real media in the preview. */}
          <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-muted">
            <div className="absolute inset-y-0 right-0 w-2/5 bg-secondary" aria-hidden />
            <div className="absolute top-6 left-6 flex flex-col gap-1">
              <span className="font-heading text-3xl font-bold">{projectName.split(" ")[0] || "Brand"}</span>
              <span className="text-xs text-muted-foreground">{task.title}</span>
            </div>
            <span className="relative flex size-10 items-center justify-center rounded-full bg-background shadow">
              <Play className="size-4" />
            </span>
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
              <span className="-rotate-12 rounded border-2 border-foreground/15 px-3 py-1 text-lg font-bold tracking-widest text-foreground/15 uppercase">
                Sample preview
              </span>
            </span>
            <span className="absolute bottom-2 left-3 text-[11px] text-muted-foreground">Preview content · sample frame</span>
          </div>
          {/* The transport, drawn at a fixed position: there is no media to play, and a dead scrubber that moved
              would suggest otherwise. */}
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <Play className="size-3.5 shrink-0" aria-hidden />
            <span className="relative h-1 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="absolute inset-y-0 left-0 w-[43%] rounded-full bg-primary" />
            </span>
            <span className="shrink-0 tabular-nums">{SAMPLE_AT} / {SAMPLE_DURATION}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {REVIEW_TOOLS.map((tool) => (
              <button
                key={tool.label}
                type="button"
                disabled={!canComment}
                title={tool.hint}
                onClick={() => sample(tool.label)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                  canComment
                    ? "border-border bg-background hover:bg-muted"
                    : "cursor-not-allowed border-dashed border-border text-muted-foreground"
                )}
              >
                {tool.label}
              </button>
            ))}
            {canComment && (
              <HelpTip
                label="About the review tools"
                content="The tools a client gets on this link. Compare needs a link that shows every version."
              />
            )}
          </div>
          {/* What a Viewer link can't do is its state, so it stays printed. */}
          {!canComment && (
            <p className="text-[11px] text-muted-foreground">
              A Viewer link only watches — no comment, section, drawing or compare.
            </p>
          )}
        </div>

        <aside className="flex flex-col rounded-xl border border-border">
          <div className="flex items-center gap-3 border-b border-border px-3 py-2 text-xs">
            <span className="font-medium">Comments</span>
            <span className="text-muted-foreground/60" title="Not on the client's review page">
              Instructions
            </span>
            <span className="ml-auto text-muted-foreground/60" title="Not on the client's review page">
              Transcript
            </span>
          </div>
          <div className="flex gap-2 border-b border-border px-3 py-1.5 text-[11px]">
            {(
              [
                ["all", `All ${SAMPLE_COMMENTS.length}`],
                ["open", `Open ${SAMPLE_COMMENTS.filter((c) => !c.resolved).length}`],
                ["resolved", `Resolved ${SAMPLE_COMMENTS.filter((c) => c.resolved).length}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn("rounded px-1.5 py-0.5", filter === key ? "bg-muted font-medium" : "text-muted-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
          <ul className="flex flex-col gap-3 p-3">
            {shown.map((c) => (
              <li key={c.body} className="flex flex-col gap-1 text-xs">
                <span className="flex items-center gap-2">
                  <span className="flex size-6 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold">
                    {getInitials(c.who)}
                  </span>
                  <span className="flex flex-col">
                    <span className="font-medium">{c.who}</span>
                    <span className="text-[10px] text-muted-foreground">Client feedback · sample</span>
                  </span>
                </span>
                <span className="w-fit rounded bg-secondary px-1.5 py-0.5 text-[10px]">{c.at}</span>
                <span>{c.body}</span>
                {canComment && (
                  <span className="flex gap-2 text-[11px] text-muted-foreground">
                    <button type="button" onClick={() => sample("Reply")}>
                      Reply
                    </button>
                    <button type="button" onClick={() => sample("Resolve")}>
                      {c.resolved ? "Reopen" : "Resolve"}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {canComment ? (
            <form
              className="mt-auto flex flex-col gap-2 border-t border-border p-3"
              onSubmit={(e) => {
                e.preventDefault()
                sample("Send comment")
              }}
            >
              <textarea
                rows={2}
                placeholder={`Add a comment at ${SAMPLE_AT}…`}
                aria-label="Sample comment"
                className="w-full resize-none rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none"
              />
              <Button type="submit" size="sm" className="self-end">
                Send
              </Button>
            </form>
          ) : (
            <p className="mt-auto border-t border-border p-3 text-[11px] text-muted-foreground">
              A Viewer link reads comments but can&apos;t write any.
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}
