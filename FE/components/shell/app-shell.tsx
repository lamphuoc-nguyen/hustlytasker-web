"use client"

import { cn } from "@/lib/utils"

/**
 * A rail plus a navbar over scrolling content. The dashboard and the client
 * portal are the same page frame with different things plugged into it, so
 * the frame itself is one component — only where the rail sits differs.
 */
export default function AppShell({
  sidebar,
  navbar,
  banner,
  children,
  overlays,
  sidebarPlacement = "beside-navbar",
  bottomBar = false,
}: {
  sidebar: React.ReactNode
  navbar: React.ReactNode
  /** A full-width strip above the navbar, e.g. the "viewing as" notice. */
  banner?: React.ReactNode
  children: React.ReactNode
  /**
   * Dialogs and the like. They portal to `body` anyway, so this is about
   * keeping them out of `<main>`'s layout rather than about where they paint.
   */
  overlays?: React.ReactNode
  /**
   * "beside-navbar" (dashboard): the rail runs full height, navbar to its right.
   * "below-navbar" (portal): the navbar spans the full width and the rail starts
   * under it — pass `belowNavbar` to `AppSidebar` too, so it sticks at that offset.
   */
  sidebarPlacement?: "beside-navbar" | "below-navbar"
  /** The sidebar renders a fixed bottom bar below md (the dashboard does) — pad the content so it isn't covered. */
  bottomBar?: boolean
}) {
  if (sidebarPlacement === "below-navbar") {
    return (
      <div className="flex min-h-dvh flex-col bg-muted/30 dark:bg-background">
        {banner}
        {navbar}
        <div className="flex min-w-0 flex-1">
          {sidebar}
          <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
        </div>
        {overlays}
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh bg-muted/30 dark:bg-background">
      {sidebar}
      <div className="flex min-w-0 flex-1 flex-col">
        {banner}
        {navbar}
        <main className={cn("flex-1 p-4 sm:p-6", bottomBar && "pb-20 sm:pb-20 md:pb-6")}>{children}</main>
      </div>
      {overlays}
    </div>
  )
}
