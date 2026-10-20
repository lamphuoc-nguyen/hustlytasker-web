"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Building2, Sparkles } from "lucide-react"

import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useSampleProject } from "@/lib/hooks/use-sample-project"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import CreateClientDialog from "@/components/dashboard/create-client-dialog"

const STEPS = [
  { title: "Create a brand", detail: "A client's brand, or your agency's own." },
  { title: "Add a project", detail: "A campaign or project under the brand, from the tree on the left." },
  { title: "Create the first task", detail: "Media, document or a parent deliverable." },
  { title: "Share with your client", detail: "A portal link to review and approve — client brands only." },
]

/**
 * VX-E01 — Global View before the agency has any brand: start from a brand name (it opens "Create a new Brand" with the
 * name filled in) and a short outline of what comes next. Shown to people who can create brands only.
 */
export default function FirstBrandCard({ workspaceId }: { workspaceId: string }) {
  const router = useRouter()
  const { reload } = useClientTree()
  const sample = useSampleProject(workspaceId)
  const [name, setName] = useState("")
  const [dialog, setDialog] = useState<{ open: boolean; seed: number }>({ open: false, seed: 0 })

  const start = () => setDialog((d) => ({ open: true, seed: d.seed + 1 }))

  return (
    <section
      aria-label="Create your first brand"
      className="grid gap-6 rounded-xl border border-border bg-card p-5 md:grid-cols-[1fr_18rem]"
    >
      <div className="flex flex-col gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <Building2 className="size-5" />
        </span>
        <div className="flex items-center gap-1.5">
          <h2 className="text-lg font-semibold">Create your first brand</h2>
          <HelpTip
            topic="brands"
            content="Everything — projects, tasks, reviews — lives under a brand. Start with the one you're working on now."
          />
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            start()
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Brand name, e.g. Northstar Studio"
            aria-label="Brand name"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button type="submit" className="gap-1.5">
            Continue
            <ArrowRight className="size-3.5" />
          </Button>
        </form>
        {/* VX-E03: optional — a finished example to look around in first. A real brand never needs it. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>Not sure how to set it up?</span>
          <Button variant="link" size="xs" className="h-auto gap-1 px-0" disabled={sample.busy} onClick={() => void sample.open()}>
            <Sparkles className="size-3.5" />
            {sample.sampleBrand ? "Open the sample project" : sample.busy ? "Creating the sample..." : "Explore a sample project"}
          </Button>
          <HelpTip
            topic="the sample project"
            content="A campaign with media, a document and a parent deliverable. Remove it whenever you like."
          />
        </div>
      </div>

      <ol className="flex flex-col gap-3 border-border md:border-l md:pl-5">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-2.5">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">
              {i + 1}
            </span>
            {/* What the step means waits behind its (?) — the outline shows the steps by name. */}
            <span className="flex items-center gap-1.5">
              <span className="text-sm font-medium">{step.title}</span>
              <HelpTip topic={step.title} content={step.detail} />
            </span>
          </li>
        ))}
      </ol>

      <CreateClientDialog
        // A fresh dialog each time, so it opens with what was typed here.
        key={dialog.seed}
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        workspaceId={workspaceId}
        parent={null}
        initialName={name.trim()}
        onCreated={(client) => {
          reload()
          router.push(`/dashboard/projects/${client.id}`)
        }}
      />
    </section>
  )
}
