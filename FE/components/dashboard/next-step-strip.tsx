"use client"

import type { ReactNode } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"

/**
 * The strip's colours: the "current" container of components/dashboard/review/project-file-panel.tsx, the label in
 * primary-ink (lime as text), the line in the body colour. Pinned by lib/task-status.contrast.test.ts.
 */
export const NEXT_STEP_STRIP_TONE = {
  container: "border-primary/40 bg-primary/5",
  label: "text-primary-ink",
  line: "text-foreground",
} as const

/**
 * The strip's one optional action. Outline or link only: the view's single lime button lives in the header or the
 * decision row (lib/next-step.ts `limeAction`), never here — so this is a descriptor, not a free slot.
 */
export interface NextStepAction {
  label: string
  onClick: () => void
  /** Default `outline`. There is no lime variant. */
  variant?: "outline" | "link"
  /** A leading lucide icon. */
  icon?: ReactNode
  disabled?: boolean
}

export interface NextStepStripProps {
  /** The meta label above the line. */
  label?: string
  /** One short state sentence — what happens next and whose move it is (lib/next-step.ts `nextStep().line`). */
  line: string
  /** The explanation, behind one (?) after the line. An array is read as paragraphs. */
  help?: ReactNode
  action?: NextStepAction
  className?: string
}

/**
 * E4 · "Next step": one short state line under a task's header, with any explanation behind a (?). The line is the
 * only `role="status"` (a change is announced politely; the label, the (?) and the action are not part of it).
 * The strip renders what it is given and decides nothing.
 */
export function NextStepStrip({ label = "Next step", line, help, action, className }: NextStepStripProps) {
  return (
    <div
      data-slot="next-step-strip"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2",
        NEXT_STEP_STRIP_TONE.container,
        className
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("text-xs font-medium", NEXT_STEP_STRIP_TONE.label)}>{label}</span>
        <div className="flex min-w-0 items-start gap-1.5">
          <p role="status" className={cn("min-w-0 text-sm text-pretty", NEXT_STEP_STRIP_TONE.line)}>
            {line}
          </p>
          {help ? <HelpTip topic={label.toLowerCase()} content={help} className="mt-0.5" /> : null}
        </div>
      </div>
      {action ? (
        <Button
          type="button"
          variant={action.variant === "link" ? "link" : "outline"}
          disabled={action.disabled}
          onClick={action.onClick}
          className="shrink-0"
        >
          {action.icon}
          {action.label}
        </Button>
      ) : null}
    </div>
  )
}

export default NextStepStrip
