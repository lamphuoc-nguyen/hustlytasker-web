"use client"

import { useRef } from "react"

import { cn } from "@/lib/utils"

export interface SegmentedToggleOption<T extends string> {
  value: T
  label: string
  icon?: React.ComponentType<{ className?: string }>
}

/**
 * The selected option (owner decision D12, DESIGN-SYSTEM E8): NavLink's `bg-primary/10 text-primary-ink` plus two cues
 * that aren't colour, semibold and a 1 px inset ring. Never a lime fill: lime stays the view's one action. The ring is
 * an inset ring (not `ring`), so the keyboard focus ring still draws around it.
 */
export const SEGMENT_SELECTED_CLASS = "bg-primary/10 font-semibold text-primary-ink inset-ring inset-ring-primary-ink"

/** An option that isn't selected. */
export const SEGMENT_IDLE_CLASS = "font-medium text-muted-foreground hover:text-foreground"

/**
 * One option's look, for the few switches that can't use the component (a radio input inside a `<fieldset>`, a group
 * of toggle buttons): the same pill, the same selected state.
 */
export function segmentClassName(selected: boolean) {
  return cn(
    "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs whitespace-nowrap transition-colors",
    selected ? SEGMENT_SELECTED_CLASS : SEGMENT_IDLE_CLASS
  )
}

/**
 * Pick one of a few options: a radio group (`role="radiogroup"`, each option `role="radio"` with `aria-checked`). Tab
 * reaches the selected option only; the arrow keys (and Home / End) move to another option and select it, as a radio
 * group does.
 *
 * Name the group with `aria-label` or `aria-labelledby` when nothing on screen already says what it switches.
 */
export function SegmentedToggle<T extends string>({
  value,
  onChange,
  options,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: {
  value: T
  onChange: (value: T) => void
  options: SegmentedToggleOption<T>[]
  "aria-label"?: string
  "aria-labelledby"?: string
}) {
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([])
  const selectedIndex = options.findIndex((opt) => opt.value === value)
  // With nothing selected (a value no option has), the first option takes the Tab stop so the group stays reachable.
  const tabStop = selectedIndex >= 0 ? selectedIndex : 0

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1
    let next: number
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        next = index === last ? 0 : index + 1
        break
      case "ArrowLeft":
      case "ArrowUp":
        next = index === 0 ? last : index - 1
        break
      case "Home":
        next = 0
        break
      case "End":
        next = last
        break
      default:
        return
    }
    event.preventDefault()
    optionRefs.current[next]?.focus()
    if (options[next].value !== value) onChange(options[next].value)
  }

  return (
    // Scrolls sideways when it can't fit (the portal's four views on a phone) instead of widening the page.
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className="no-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border p-1"
    >
      {options.map((opt, index) => {
        const Icon = opt.icon
        const selected = index === selectedIndex
        return (
          <button
            key={opt.value}
            ref={(element) => {
              optionRefs.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={index === tabStop ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              segmentClassName(selected),
              "outline-none focus-visible:ring-2 focus-visible:ring-ring"
            )}
          >
            {Icon && <Icon className="size-3.5" />}
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
