"use client"

import { CircleHelp } from "lucide-react"

import type { ProjectProgressResponse } from "@/lib/api"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"

/**
 * VX-E10 — "Project progress 44%" with its working shown: the number alone doesn't say which deliverable is done or
 * who has to act, so the popover gives the formula, the counts behind it, and each parent that's part-way.
 *
 * `ring` is the project header's form: a small ring and the percentage, the same popover behind it.
 */
export default function ProjectProgress({
  progress,
  variant = "bar",
}: {
  progress: ProjectProgressResponse
  variant?: "bar" | "ring"
}) {
  if (variant === "ring") {
    return (
      <Popover>
        <PopoverTrigger
          className="flex h-8 items-center gap-1.5 rounded-lg px-1.5 text-xs font-semibold tabular-nums hover:bg-muted"
          title={`${progress.completedTasks} of ${progress.taskCount} tasks complete`}
        >
          <ProgressRing percent={progress.percent} />
          {progress.percent}%
        </PopoverTrigger>
        <Explanation progress={progress} align="end" />
      </Popover>
    )
  }
  if (progress.taskCount === 0) return null
  return (
    // Wraps whole phrases on a phone instead of squeezing each into a two-line stack beside a zero-width bar.
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="font-medium whitespace-nowrap text-foreground">Project progress {progress.percent}%</span>
      <span className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className="block h-full rounded-full bg-primary" style={{ width: `${progress.percent}%` }} />
      </span>
      <span className="whitespace-nowrap">
        {progress.completedTasks} of {progress.taskCount} {progress.taskCount === 1 ? "task" : "tasks"} complete
      </span>
      <Popover>
        <PopoverTrigger className="flex items-center gap-1 rounded-md px-1 whitespace-nowrap hover:text-foreground">
          <CircleHelp className="size-3.5" />
          How is this counted?
        </PopoverTrigger>
        <Explanation progress={progress} align="start" />
      </Popover>
    </div>
  )
}

/** A small ring, filled to `percent`. */
export function ProgressRing({ percent, className = "size-[18px]" }: { percent: number; className?: string }) {
  const r = 7
  const c = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 18 18" className={`${className} shrink-0 -rotate-90`} aria-hidden="true">
      <circle cx="9" cy="9" r={r} fill="none" strokeWidth="2.5" className="stroke-muted" />
      <circle
        cx="9"
        cy="9"
        r={r}
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={`${(Math.min(100, Math.max(0, percent)) / 100) * c} ${c}`}
        className="stroke-primary"
      />
    </svg>
  )
}

function Explanation({ progress, align }: { progress: ProjectProgressResponse; align: "start" | "end" }) {
  return (
    <PopoverContent align={align} className="w-80 gap-2 p-4 text-sm">
      <PopoverTitle className="text-sm font-semibold">How project progress is counted</PopoverTitle>
      <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
        <li>Every task in the project counts once. Cancelled tasks don&apos;t count.</li>
        <li>A completed task counts in full.</li>
        <li>
          A parent deliverable not yet complete counts the share of its outputs the client approved — its outputs
          aren&apos;t counted again as tasks.
        </li>
        <li>Everything else counts nothing yet.</li>
      </ul>
      <p className="text-xs">
        {progress.doneUnits} of {progress.taskCount} = <strong>{progress.percent}%</strong>
      </p>
      {progress.parents.length > 0 && (
        <ul className="flex flex-col gap-1 border-t border-border pt-2 text-xs">
          {progress.parents.map((p) => (
            <li key={p.taskId} className="flex justify-between gap-2">
              <span className="truncate">{p.title}</span>
              <span className="shrink-0 text-muted-foreground">
                {p.approvedOutputs} of {p.outputs} outputs approved
              </span>
            </li>
          ))}
        </ul>
      )}
    </PopoverContent>
  )
}
