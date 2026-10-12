"use client"

import { CheckIcon } from "lucide-react"

import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@/components/reui/stepper"

const DEFAULT_STEPS = ["General Info", "Video", "Finance", "Assets", "Preview"] as const

interface TaskStepperProps {
  step: number
  onStepClick?: (step: number) => void
  /** Step labels — defaults to the create-task wizard's five; the portal's request wizard passes its own. */
  steps?: readonly string[]
}

export default function TaskStepper({ step, onStepClick, steps = DEFAULT_STEPS }: TaskStepperProps) {
  return (
    <Stepper
      value={step}
      onValueChange={onStepClick}
      indicators={{
        completed: <CheckIcon className="size-3.5" />,
      }}
    >
      <StepperNav>
        {steps.map((label, index) => {
          const stepNumber = index + 1
          const clickable = stepNumber < step && !!onStepClick

          return (
            <StepperItem
              key={label}
              step={stepNumber}
              disabled={!clickable}
              className="relative flex-1 items-start"
            >
              <StepperTrigger className="flex flex-col gap-1.5">
                <StepperIndicator>{stepNumber}</StepperIndicator>
                <StepperTitle className="text-[11px] font-medium whitespace-nowrap">
                  {label}
                </StepperTitle>
              </StepperTrigger>

              {stepNumber < steps.length && (
                <StepperSeparator className="absolute inset-x-0 top-3 left-[calc(50%+0.875rem)] m-0 group-data-[orientation=horizontal]/stepper-nav:w-[calc(100%-2rem+0.225rem)] group-data-[orientation=horizontal]/stepper-nav:flex-none" />
              )}
            </StepperItem>
          )
        })}
      </StepperNav>
    </Stepper>
  )
}
