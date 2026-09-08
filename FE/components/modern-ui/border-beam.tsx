"use client"

import { memo, type CSSProperties } from "react"
import { motion, type Transition } from "motion/react"

import { cn } from "@/lib/utils"

export interface BorderBeamProps {
  className?: string
  size?: number
  duration?: number
  delay?: number
  colorFrom?: string
  colorTo?: string
  transition?: Transition
  style?: CSSProperties
  reverse?: boolean
  initialOffset?: number
  borderWidth?: number
}

/**
 * An animated light chasing a container's border — a beam-shaped gradient
 * traveling along `offset-path: rect(...)`, masked so only the outline (not
 * the fill) shows through. The parent needs `position: relative` and
 * `overflow-hidden` (or a matching `border-radius`, since this reads
 * `rounded-[inherit]`) for the beam to hug its edges correctly.
 */
// Memoized since a caller may render several of these on one card (see
// billing-view.tsx's popular plan) — pass a stable `style` object (hoisted
// to module scope, not an inline literal) for this to actually skip
// re-renders when an unrelated sibling state update fires.
export const BorderBeam = memo(function BorderBeam({
  className,
  size = 50,
  delay = 0,
  duration = 6,
  colorFrom = "#ffaa40",
  colorTo = "#9c40ff",
  transition,
  style,
  reverse = false,
  initialOffset = 0,
  borderWidth = 1,
}: BorderBeamProps) {
  return (
    <div
      className="pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent [mask-clip:padding-box,border-box] [mask-composite:intersect] [mask-image:linear-gradient(transparent,transparent),linear-gradient(#000,#000)]"
      style={{ borderWidth }}
    >
      <motion.div
        className={cn(
          "absolute aspect-square bg-gradient-to-l from-[var(--color-from)] via-[var(--color-to)] to-transparent",
          className
        )}
        style={
          {
            width: size,
            offsetPath: `rect(0 auto auto 0 round ${size}px)`,
            "--color-from": colorFrom,
            "--color-to": colorTo,
            ...style,
          } as CSSProperties
        }
        initial={{ offsetDistance: `${initialOffset}%` }}
        animate={{
          offsetDistance: reverse
            ? [`${100 - initialOffset}%`, `${-initialOffset}%`]
            : [`${initialOffset}%`, `${100 + initialOffset}%`],
        }}
        transition={{
          repeat: Infinity,
          ease: "linear",
          duration,
          delay: -delay,
          ...transition,
        }}
      />
    </div>
  )
})
