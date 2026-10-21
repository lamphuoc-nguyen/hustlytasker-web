"use client"

import Link from "next/link"

import { cn } from "@/lib/utils"

export interface RailItem {
  key: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  /** Omit for a section that isn't built yet — the item renders disabled (unless `onClick` is given). */
  href?: string
  /** For an item that opens something in place (e.g. the mobile panel) instead of navigating. */
  onClick?: () => void
  active?: boolean
  badge?: number
}

/**
 * The fixed 60px icon rail: logo on top, primary sections under it, secondary sections and an account
 * slot pinned to the bottom. Each item is an icon with its label underneath — the rail never expands,
 * the panel beside it does the explaining. Knows nothing about the dashboard; the caller decides which
 * item is active.
 */
export default function ShellRail({
  logo,
  items,
  bottomItems,
  footer,
}: {
  logo: React.ReactNode
  items: RailItem[]
  bottomItems?: RailItem[]
  /** Account menu trigger. */
  footer?: React.ReactNode
}) {
  return (
    <nav
      aria-label="Sections"
      className="flex h-full w-[60px] shrink-0 flex-col items-center gap-1 border-r border-sidebar-border bg-sidebar py-3"
    >
      <div className="mb-3">{logo}</div>
      {items.map((item) => (
        <RailButton key={item.key} item={item} />
      ))}
      <div className="flex-1" />
      {bottomItems?.map((item) => (
        <RailButton key={item.key} item={item} />
      ))}
      {footer && <div className="mt-2">{footer}</div>}
    </nav>
  )
}

/**
 * The same sections as a fixed bar along the bottom — the phone layout (below md), where a 60px column would
 * leave too little room for the page. Disabled items are left out: there's no room for placeholders.
 */
export function ShellBottomBar({ items, footer }: { items: RailItem[]; footer?: React.ReactNode }) {
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-sidebar-border bg-sidebar px-1 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {items
        .filter((item) => item.href || item.onClick)
        .map((item) => (
          <RailButton key={item.key} item={item} placement="bar" />
        ))}
      {footer}
    </nav>
  )
}

/**
 * The active entry: the side panel's NavLink selection (`bg-primary/10 text-primary-ink`, `components/shell/
 * app-sidebar.tsx`) plus a 3 px PrimaryDeep bar — a cue that isn't colour alone, since the 10% fill is barely darker
 * than the rail. The bar is >= 3:1 on the rail and the text >= 4.5:1 on the fill, in light and dark (lock-badge.test.tsx
 * holds the contrast map for WP2.C's colours).
 */
export const RAIL_ACTIVE_TONE = { fill: "bg-primary/10", text: "text-primary-ink", bar: "before:bg-primary-ink" } as const

/** The bar sits on the rail's outer edge (desktop) or above the icon (phone bar). */
const ACTIVE_BAR = {
  rail: "before:absolute before:inset-y-2 before:-left-px before:w-[3px] before:rounded-r-full",
  bar: "before:absolute before:inset-x-3 before:top-0 before:h-[3px] before:rounded-b-full",
} as const

function RailButton({ item, placement = "rail" }: { item: RailItem; placement?: "rail" | "bar" }) {
  const Icon = item.icon
  const hasBadge = !!item.badge && item.badge > 0
  const className = cn(
    // 11 px semibold labels (PLAN WP2.C): 58 px holds "Discussion" on one line in the 60 px rail; a longer label
    // wraps to a second line (hyphenated, the page is lang="en") instead of being cut off.
    "relative flex flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] leading-[1.15] font-semibold transition-colors",
    placement === "rail" ? "w-[58px]" : "max-w-[64px] min-w-0 flex-1",
    item.active
      ? cn(RAIL_ACTIVE_TONE.fill, RAIL_ACTIVE_TONE.text, RAIL_ACTIVE_TONE.bar, ACTIVE_BAR[placement])
      : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
    !item.href && !item.onClick && "pointer-events-none opacity-50"
  )
  const content = (
    <>
      <Icon className="size-[18px] shrink-0" />
      <span data-slot="rail-label" className="line-clamp-2 max-w-full text-center break-words hyphens-auto">
        {item.label}
      </span>
      {hasBadge && (
        <>
          {/* Lime dot with a PrimaryDeep edge: the lime alone is 1.2:1 on the light rail. */}
          <span aria-hidden="true" className="absolute top-1 right-2.5 size-2 rounded-full bg-primary ring-1 ring-primary-ink" />
          <span className="sr-only"> ({item.badge})</span>
        </>
      )}
    </>
  )

  if (item.onClick) {
    return (
      <button type="button" onClick={item.onClick} className={className}>
        {content}
      </button>
    )
  }
  if (!item.href) {
    return (
      <span className={className} title={`${item.label} — coming soon`} aria-disabled="true">
        {content}
      </span>
    )
  }
  return (
    <Link href={item.href} className={className} aria-current={item.active ? "page" : undefined}>
      {content}
    </Link>
  )
}
