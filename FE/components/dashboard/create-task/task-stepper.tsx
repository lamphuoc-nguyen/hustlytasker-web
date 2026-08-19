"use client"

import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

const STEPS = ["General Info", "Video", "Finance", "Assets", "Preview"] as const

interface TaskStepperProps {
  step: number
  onStepClick?: (step: number) => void
}

export default function TaskStepper({ step, onStepClick }: TaskStepperProps) {
  return (
    <div className="flex items-start">
      {STEPS.map((label, i) => {
        const stepNumber = i + 1
        const isDone = stepNumber < step
        const isCurrent = stepNumber === step
        const clickable = isDone && !!onStepClick

        return (
          <div key={label} className="flex flex-1 flex-col items-center last:flex-none">
            <div className="flex w-full items-center">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onStepClick?.(stepNumber)}
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                  isDone && "bg-foreground text-background",
                  isCurrent && "bg-foreground text-background ring-4 ring-foreground/15",
                  !isDone && !isCurrent && "bg-muted text-muted-foreground",
                  clickable && "cursor-pointer"
                )}
              >
                {isDone ? <Check className="size-3.5" /> : stepNumber}
              </button>
              {stepNumber < STEPS.length && (
                <div className="mx-1 h-px flex-1 border-t border-dashed border-border" />
              )}
            </div>
            <span
              className={cn(
                "mt-1.5 text-[11px] font-medium whitespace-nowrap",
                isCurrent ? "text-foreground" : "text-muted-foreground"
              )}
            >
              {label}
            </span>
          </div>
        )
      })}
    </div>
  )
}
