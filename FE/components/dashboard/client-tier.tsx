import type { ClientTier } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/reui/badge"

// Split out of clients-view.tsx so small consumers (the board's ClientsCard,
// ClientDetailSheet) don't pull the whole clients page — data grid, filters,
// dnd-kit — into their bundle just for a badge and an avatar colour.

export const AVATAR_PALETTE = [
  "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
]

export function avatarStyle(id: number) {
  return AVATAR_PALETTE[Math.abs(id) % AVATAR_PALETTE.length]
}

export const tierLabels: Record<ClientTier, string> = {
  DIAMOND: "Diamond",
  GOLD: "Gold",
  SILVER: "Silver",
  WARNING: "Warning",
  standard: "Standard",
}

export const tierStyles: Record<ClientTier, string> = {
  DIAMOND: "border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:border-cyan-400/25 dark:bg-cyan-400/15 dark:text-cyan-300",
  GOLD: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  SILVER: "border-slate-400/30 bg-slate-400/10 text-slate-600 dark:border-slate-300/25 dark:bg-slate-300/15 dark:text-slate-300",
  standard: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-400",
  // `destructive` isn't actually red in this theme's light mode (see globals.css — it's a
  // near-black token there, only red in dark mode), so a literal red is used here directly
  // rather than the semantic token, to make WARNING unambiguously red in both modes.
  WARNING: "border-red-500/25 bg-red-500/10 text-red-600 dark:border-red-400/25 dark:bg-red-400/15 dark:text-red-400",
}

export function TierBadge({ tier }: { tier: ClientTier }) {
  return (
    <Badge variant="outline" className={cn("px-2 py-0.5", tierStyles[tier])}>
      {tierLabels[tier]}
    </Badge>
  )
}
