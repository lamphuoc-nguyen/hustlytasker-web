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
          <RailButton key={item.key} item={item} />
        ))}
      {footer}
    </nav>
  )
}

function RailButton({ item }: { item: RailItem }) {
  const Icon = item.icon
  const hasBadge = !!item.badge && item.badge > 0
  const className = cn(
    "relative flex w-12 flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] leading-none font-medium transition-colors",
    item.active
      ? "bg-sidebar-accent text-sidebar-accent-foreground"
      : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
    !item.href && !item.onClick && "pointer-events-none opacity-50"
  )
  const content = (
    <>
      <Icon className="size-[18px]" />
      <span className="max-w-full truncate">{item.label}</span>
      {hasBadge && <span className="absolute top-1 right-2 size-2 rounded-full bg-primary" />}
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
