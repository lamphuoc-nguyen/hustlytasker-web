"use client"

import { Monitor, Moon, Search, Sun } from "lucide-react"

import { cn } from "@/lib/utils"
import { useTheme, type Theme } from "@/lib/hooks/use-theme"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

/**
 * The top bar's chrome — sticky, 16 tall, bordered — and nothing else. What
 * goes in it is entirely the caller's business: the dashboard fills it with a
 * workspace switcher, search, notifications and a user menu; the client portal
 * with the client's name and a theme toggle. Only the frame is shared, because
 * only the frame is actually the same between the two.
 */
export default function AppNavbar({
  left,
  center,
  right,
}: {
  left?: React.ReactNode
  /** Constrained and centered on md+; hidden below it. */
  center?: React.ReactNode
  right?: React.ReactNode
}) {
  // A grid with equal 1fr side columns, not flex + auto margins: auto margins
  // only center `center` when `left` and `right` happen to be the same width,
  // which they never are (the portal has no `left` at all). A side whose
  // content outgrows its half squeezes the middle column rather than overlapping.
  return (
    <header
      className={cn(
        "sticky top-0 z-40 grid h-16 shrink-0 grid-cols-[1fr_auto] items-center gap-3 border-b border-border bg-background px-4 sm:px-6",
        center && "md:grid-cols-[1fr_minmax(0,24rem)_1fr]"
      )}
    >
      <div className="flex min-w-0 items-center">{left}</div>
      {center && <div className="hidden w-full md:block">{center}</div>}
      <div className="flex items-center justify-end gap-1">{right}</div>
    </header>
  )
}

/**
 * The pill search in both top bars. With `onOpen` it is a button that opens a search dialog (VX-NAV-SEARCH-001);
 * without one it stays the plain input the portal uses, which searches nothing.
 */
export function NavbarSearch({ onOpen }: { onOpen?: () => void } = {}) {
  if (onOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="relative flex h-9 w-full items-center rounded-full border border-border bg-muted/40 pr-3 pl-9 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/60"
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        {/* A fixed-height pill can't hold two lines: never wrap, and cut with an ellipsis if the
            slot is ever narrower than the label. */}
        <span className="truncate whitespace-nowrap">Search brands and projects</span>
      </button>
    )
  }
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        placeholder="Type to search..."
        className="h-9 w-full rounded-full border border-border bg-muted/40 pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </div>
  )
}

const THEME_OPTIONS: { value: Theme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
]

/**
 * Light / dark / system as a three-way segmented control. Lives here rather
 * than inside the dashboard's user menu because the portal has no user menu to
 * put it in, and a visitor with no account still gets a theme preference.
 * The options show only an icon, so each is named (`aria-label`) and says its
 * name on hover (`title`); a nameless tab is announced as just "tab".
 */
export function ThemeToggleTabs({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()

  return (
    <Tabs value={theme} onValueChange={(value) => setTheme(value as Theme)} className={className}>
      <TabsList className="w-full" aria-label="Theme">
        {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
          <TabsTrigger key={value} value={value} aria-label={label} title={label} className="h-6 flex-1">
            <Icon className="size-4" aria-hidden="true" />
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
