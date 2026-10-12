"use client"

import { useState } from "react"
import { Sparkles } from "lucide-react"

import { useSampleProject } from "@/lib/hooks/use-sample-project"
import { Button } from "@/components/ui/button"

const EXAMPLES = [
  { title: "Media", detail: "Client testimonial and the opening clips: a cut is uploaded on the task and reviewed." },
  { title: "Document", detail: "September campaign brief: written in the task itself, no upload." },
  { title: "Parent", detail: "Campaign main video: one task, three outputs (16:9, 9:16, 1:1) reviewed together." },
]

/**
 * VX-E03 — on the sample project's pages: what the example shows, and a way out. Removing moves the whole sample brand
 * to Trash (restorable there), like any brand.
 */
export default function SampleProjectBanner({ workspaceId, canRemove }: { workspaceId: string | null; canRemove: boolean }) {
  const { remove, busy } = useSampleProject(workspaceId)
  const [confirming, setConfirming] = useState(false)

  return (
    <section aria-label="Sample project" className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-muted/40 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">This is a sample project</p>
          <p className="text-xs text-muted-foreground">
            Look around, open the tasks, try the views. Its tasks have no due dates, so nothing here reminds anyone or
            goes overdue.
          </p>
        </div>
        {canRemove &&
          (confirming ? (
            <span className="flex items-center gap-2">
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
          <li key={e.title} className="rounded-lg bg-background p-2.5">
            <span className="block text-xs font-medium">{e.title}</span>
            <span className="block text-xs text-muted-foreground">{e.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
