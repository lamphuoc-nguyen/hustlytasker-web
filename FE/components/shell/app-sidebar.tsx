"use client"

import { memo, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

/**
 * The hover-to-expand rail, shared by the dashboard and the client portal.
 *
 * It knows nothing about workspaces, roles or share tokens — the caller hands
 * it a list of sections and it renders them. That's the whole reason it lives
 * here rather than in `components/dashboard`: the portal needs the same rail
 * with a completely different nav, and two copies would drift.
 */
export interface ShellNavItem {
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  /**
   * Match `href` exactly instead of also lighting up on nested routes. Needed
   * for any section root that is a path prefix of everything beneath it —
   * "/dashboard", or a portal's "/share/{token}" — which would otherwise be
   * active on every page in its own section.
   */
  exact?: boolean
  badge?: number
}

export interface ShellNavSection {
  /** Small heading above the group; omit for an unlabelled one. */
  heading?: string
  items: ShellNavItem[]
}

/**
 * Fades a label in/out alongside the rail's own width animation — same
 * technique as Aceternity's `ui/sidebar.tsx` (SidebarLink/Logo): animating
 * `display` alongside `opacity` so a collapsed label actually stops
 * reserving layout space once it's finished fading out, instead of sitting
 * around invisible-but-still-taking-width.
 *
 * Driven by CSS (`transition-discrete` holds `display` until the opacity
 * transition ends, which is exactly what a JS version has to hand-roll)
 * rather than a `motion.span` each. A dozen-plus of these animate at once
 * with the rail, and as motion components that meant a dozen-plus JS
 * animation loops writing inline styles on every frame of the expand.
 * `display` isn't interpolatable in the first place, so JS bought nothing.
 */
function FadeLabel({
  expanded,
  className,
  children,
}: {
  expanded: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-block transition-[opacity,display] duration-200 transition-discrete",
        expanded ? "opacity-100" : "hidden opacity-0",
        className
      )}
    >
      {children}
    </span>
  )
}

/** The circular badge mark on its own — the Velox rail shows it without the wordmark. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background", className)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 0 0 1.946-.806 3.42 3.42 0 0 1 4.438 0 3.42 3.42 0 0 0 1.946.806 3.42 3.42 0 0 1 3.138 3.138 3.42 3.42 0 0 0 .806 1.946 3.42 3.42 0 0 1 0 4.438 3.42 3.42 0 0 0-.806 1.946 3.42 3.42 0 0 1-3.138 3.138 3.42 3.42 0 0 0-1.946.806 3.42 3.42 0 0 1-4.438 0 3.42 3.42 0 0 0-1.946-.806 3.42 3.42 0 0 1-3.138-3.138 3.42 3.42 0 0 0-.806-1.946 3.42 3.42 0 0 1 0-4.438 3.42 3.42 0 0 0 .806-1.946 3.42 3.42 0 0 1 3.138-3.138Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

/**
 * Same circular badge mark as the public site's navbar (components/layout/navbar.tsx
 * LogoMark) — reused here as an inline SVG rather than imported, since that
 * version hardcodes light/dark hex colors for the marketing page's section
 * backgrounds, whereas this one just uses `bg-foreground`/`currentColor` so
 * it tracks the app's own light/dark theme automatically.
 */
function SidebarLogo({
  expanded,
  homeHref,
  brand,
}: {
  expanded: boolean
  homeHref: string
  brand: string
}) {
  return (
    <Link
      href={homeHref}
      title={brand}
      className={cn("flex min-w-0 items-center gap-2.5", !expanded && "justify-center")}
    >
      <BrandMark />
      <FadeLabel
        expanded={expanded}
        className="truncate text-base font-semibold tracking-tight whitespace-nowrap text-foreground"
      >
        {brand}
      </FadeLabel>
    </Link>
  )
}

export const NavLink = memo(function NavLink({
  item,
  expanded,
  pathname,
}: {
  item: ShellNavItem
  expanded: boolean
  pathname: string
}) {
  const Icon = item.icon
  const isActive = item.exact
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(item.href + "/")
  const hasBadge = !!item.badge && item.badge > 0

  return (
    <Link
      href={item.href}
      title={expanded ? undefined : item.label}
      className={cn(
        "group/nav-link relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        !expanded && "justify-center px-0",
        isActive
          ? "bg-primary/10 text-primary-ink"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
    >
      <Icon className="size-[18px] shrink-0" />
      <FadeLabel expanded={expanded} className="flex-1 truncate">
        {item.label}
      </FadeLabel>
      {hasBadge &&
        (expanded ? (
          <span className="flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">
            {item.badge! > 9 ? "9+" : item.badge}
          </span>
        ) : (
          <span className="absolute top-1 right-1.5 size-2 rounded-full bg-primary" />
        ))}
    </Link>
  )
})

export interface AppSidebarProps {
  sections: ShellNavSection[]
  /** Where the logo points — dashboard home, or a portal's root. Omit with `brand` for no logo. */
  homeHref?: string
  brand?: string
  /**
   * The rail sits under the navbar (`AppShell` `sidebarPlacement="below-navbar"`):
   * it sticks below the navbar's `h-16` instead of spanning the whole viewport.
   */
  belowNavbar?: boolean
}

export default function AppSidebar({ sections, homeHref, brand, belowNavbar = false }: AppSidebarProps) {
  const pathname = usePathname()

  // Rail by default — hovering expands it, moving the pointer away collapses
  // it right back. No pinned preference to persist, so this is the only state
  // the rail needs.
  const [hovered, setHovered] = useState(false)
  const expanded = hovered

  return (
    // Width is transitioned in CSS rather than by motion: the browser can run
    // it without a JS callback per frame, and React only re-renders on the two
    // hover state flips instead of driving the animation itself.
    <aside
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        "sticky z-20 flex shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-in-out",
        // Offset = AppNavbar's h-16. The height subtracts the same `--spacing` * 16
        // rather than a literal 4rem: this theme scales `--spacing` independently of
        // the root rem, so "4rem" left the rail 8px short of the viewport bottom.
        belowNavbar ? "top-16 h-[calc(100dvh-var(--spacing)*16)]" : "top-0 h-dvh",
        expanded ? "w-64" : "w-[76px]"
      )}
    >
      {brand && homeHref && (
        <div className={cn("flex items-center border-b border-border px-4 py-5", !expanded && "px-2")}>
          <SidebarLogo expanded={expanded} homeHref={homeHref} brand={brand} />
        </div>
      )}

      <nav className="flex flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto px-3 py-4">
        {sections.map((section, index) => (
          <div key={section.heading ?? index} className="flex flex-col gap-1">
            {section.heading && (
              <FadeLabel
                expanded={expanded}
                className="px-2.5 pb-1 text-xs font-medium whitespace-nowrap text-muted-foreground"
              >
                {section.heading}
              </FadeLabel>
            )}
            {section.items.map((item) => (
              <NavLink key={item.href} item={item} expanded={expanded} pathname={pathname} />
            ))}
          </div>
        ))}
      </nav>
    </aside>
  )
}
