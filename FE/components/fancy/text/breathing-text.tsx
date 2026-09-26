"use client"

import { motion, type Transition, type Variants } from "motion/react"

import { cn } from "@/lib/utils"

interface BreathingTextProps {
  children: string
  /** `font-variation-settings` at rest, e.g. "'wght' 200". */
  fromFontVariationSettings: string
  /** `font-variation-settings` at the peak of each breath, e.g. "'wght' 800". */
  toFontVariationSettings: string
  transition?: Transition
  /** Seconds between neighbouring letters starting their breath. */
  staggerDuration?: number
  /** Which letter breathes first — the wave spreads outward from it. */
  staggerFrom?: "first" | "last" | "center" | number
  /** Pause at each end of the breath before turning around. */
  repeatDelay?: number
  className?: string
}

function staggerIndex(index: number, total: number, from: BreathingTextProps["staggerFrom"]): number {
  if (from === "last") return total - 1 - index
  if (from === "center") return Math.abs(Math.floor(total / 2) - index)
  if (typeof from === "number") return Math.abs(from - index)
  return index
}

/**
 * Letters that swell and settle one after another by animating
 * `font-variation-settings`. Only works with a variable font that actually has
 * the axes named in the settings — on a static font nothing visibly happens.
 *
 * Each letter is its own inline-block span (weight changes its width, so the
 * word does too — give it room). Screen readers get the plain string once via
 * `sr-only`, not a letter-by-letter spelling.
 *
 * Runs regardless of `prefers-reduced-motion`, like every other animation in
 * the app — Windows turns that on whenever "Show animations" is off, which
 * otherwise left the logo frozen at its resting weight.
 */
export default function BreathingText({
  children,
  fromFontVariationSettings,
  toFontVariationSettings,
  transition = { duration: 1.5, ease: "easeInOut" },
  staggerDuration = 0.1,
  staggerFrom = "first",
  repeatDelay = 0.1,
  className,
}: BreathingTextProps) {
  const letters = children.split("")

  const letterVariants: Variants = {
    initial: { fontVariationSettings: fromFontVariationSettings },
    animate: (i: number) => ({
      fontVariationSettings: toFontVariationSettings,
      transition: {
        ...transition,
        repeat: Infinity,
        repeatType: "mirror",
        delay: i * staggerDuration,
        repeatDelay,
      },
    }),
  }

  return (
    <span className={cn(className)}>
      {letters.map((letter, i) => (
        <motion.span
          key={i}
          aria-hidden="true"
          className="inline-block whitespace-pre"
          variants={letterVariants}
          initial="initial"
          animate="animate"
          custom={staggerIndex(i, letters.length, staggerFrom)}
        >
          {letter}
        </motion.span>
      ))}
      <span className="sr-only">{children}</span>
    </span>
  )
}
