import { Lock } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Put this class on the locked entry (a tile, a menu row) that holds the badge: hovering or focusing inside it lets
 * the badge's glow pulse, for people who haven't asked for reduced motion.
 */
export const LOCK_BADGE_GROUP = "group/lock"

/**
 * The badge's colours, one place for the contrast test (lock-badge.test.tsx):
 * - `surface`: the circle is the card's own paper, so it reads as a cut-out on the tile;
 * - `icon`: PrimaryDeep on paper in light (lime itself is 1.2:1 there), lime in dark;
 * - `glow`: the neon halo — a lime edge plus a soft lime spread, stronger in dark. A halo, never a lime fill, so the
 *   one-lime-button-per-view rule holds.
 */
export const LOCK_BADGE_TONE = {
  surface: "bg-card",
  icon: "text-primary-ink dark:text-primary",
  glow: "shadow-[0_0_0_1px_var(--primary),0_0_6px_1px_color-mix(in_oklab,var(--primary)_55%,transparent)] dark:shadow-[0_0_0_1px_var(--primary),0_0_10px_2px_color-mix(in_oklab,var(--primary)_80%,transparent)]",
} as const

/**
 * The locked entry itself (a tile, a menu row), shared so every surface that lists pages locks them the same way
 * (D2; HQ now, the menus in WP3.B): the card's paper, a dashed edge (a cue beside the badge that isn't colour), a muted
 * name that still reads at >= 4.5:1 on that paper, and the not-allowed pointer.
 */
export const LOCKED_ENTRY_TONE = {
  surface: "bg-card",
  edge: "border-dashed",
  name: "text-muted-foreground",
  cursor: "cursor-not-allowed",
} as const

/** Only under `prefers-reduced-motion: no-preference`, and only while the entry is hovered or holds focus. */
const PULSE = "motion-safe:group-hover/lock:animate-pulse motion-safe:group-focus-within/lock:animate-pulse"

/**
 * The corner lock of a page someone may not open (owner decision D2): a 20 px circle with a 12 px lock and a lime
 * glow. Place it at the entry's top-right corner (`className="absolute -top-1.5 -right-1.5"` on a `relative` entry).
 *
 * The badge is decoration by default (`aria-hidden`): the entry itself says "<Page>, locked" and its (?) says why.
 * Pass `label` only where nothing else says it, and it becomes an image with that name.
 */
export function LockBadge({ label, className }: { label?: string; className?: string }) {
  return (
    <span
      data-slot="lock-badge"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cn(
        "pointer-events-none relative inline-flex size-[20px] shrink-0 items-center justify-center rounded-full",
        LOCK_BADGE_TONE.surface,
        className
      )}
    >
      <span data-slot="lock-badge-glow" aria-hidden="true" className={cn("absolute inset-0 rounded-full", LOCK_BADGE_TONE.glow, PULSE)} />
      <Lock aria-hidden="true" strokeWidth={2.5} className={cn("relative size-[12px]", LOCK_BADGE_TONE.icon)} />
    </span>
  )
}

export default LockBadge
