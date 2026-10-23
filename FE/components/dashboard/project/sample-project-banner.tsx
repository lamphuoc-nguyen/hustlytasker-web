"use client"

import { useId, useState } from "react"
import { Sparkles } from "lucide-react"

import { cn } from "@/lib/utils"
import { useSampleProject } from "@/lib/hooks/use-sample-project"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"

const EXAMPLES = [
  { title: "Media", detail: "Client testimonial and the opening clips: a cut is uploaded on the task and reviewed." },
  { title: "Document", detail: "September campaign brief: written in the task itself, no upload." },
  { title: "Parent", detail: "Campaign main video: one task, three outputs (16:9, 9:16, 1:1) reviewed together." },
]

/** What the sample is for — behind the (?) after its title (help-tips GUIDELINE), word for word. */
export const SAMPLE_PROJECT_HELP = [
  "Look around, open the tasks, try the views.",
  "Its tasks have no due dates, so nothing here reminds anyone or goes overdue.",
]

/**
 * VX-E03 — on the sample project's pages: what the example shows, and a way out. Removing moves the whole sample brand
 * to Trash (restorable there), like any brand.
 *
 * WP2.D — one item of the project page's "Setup (n)" panel (it no longer sits above the tasks): a section with its own
 * 16 px title, no frame of its own (the panel is the container).
 */
export default function SampleProjectBanner({
  workspaceId,
  canRemove,
  className,
}: {
  workspaceId: string | null
  canRemove: boolean
  className?: string
}) {
  const { remove, busy } = useSampleProject(workspaceId)
  const [confirming, setConfirming] = useState(false)
  const titleId = `${useId()}-title`

  return (
    <section aria-labelledby={titleId} className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Sparkles className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 id={titleId} className="type-section">
            This is a sample project
          </h2>
          <HelpTip topic="the sample project" content={SAMPLE_PROJECT_HELP} />
        </div>
        {canRemove &&
          (confirming ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Move the sample brand to Trash?</span>
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => void remove()}>
                {busy ? "Removing..." : "Move to Trash"}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </span>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
              Remove sample
            </Button>
          ))}
      </div>
      <ul className="grid gap-2 sm:grid-cols-3">
        {EXAMPLES.map((e) => (
          <li key={e.title} className="rounded-lg border border-border bg-background p-2.5">
            <span className="block text-sm font-medium">{e.title}</span>
            <span className="block text-xs text-muted-foreground">{e.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
