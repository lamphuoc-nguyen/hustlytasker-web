import type { ReactNode } from "react"

import { cn } from "@/lib/utils"
import { HelpTip } from "@/components/ui/help-tip"

/** The (?) after a create-form label: what the field does, read on demand (QA-OUTPUT/help-tips/GUIDELINE.md). */
export interface FieldTip {
  /** Announced as "About {topic}" — the label's own words. */
  topic: string
  content: ReactNode
  /** Lets the control keep the sentence as its accessible description (`aria-describedby`). */
  descriptionId?: string
}

export function Field({
  label,
  tip,
  children,
  className,
}: {
  label: string
  /** Shown as a (?) right after the label — next to it, never inside it. */
  tip?: FieldTip
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {tip ? (
        <div className="flex items-center gap-1.5">
          <label className="text-xs font-semibold text-foreground">{label}</label>
          <HelpTip topic={tip.topic} content={tip.content} descriptionId={tip.descriptionId} />
        </div>
      ) : (
        <label className="text-xs font-semibold text-foreground">{label}</label>
      )}
      {children}
    </div>
  )
}

export const inputClassName =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
