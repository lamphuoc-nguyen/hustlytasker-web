"use client"

import { useEffect } from "react"
import Link from "next/link"
import { ClipboardList, CreditCard, Inbox, MessageSquare, FolderOpen } from "lucide-react"

import { usePortal } from "@/lib/hooks/use-portal"
import AppShell from "@/components/shell/app-shell"
import AppSidebar from "@/components/shell/app-sidebar"
import AppNavbar, { NavbarSearch, ThemeToggleTabs } from "@/components/shell/app-navbar"
import { Skeleton } from "@/components/ui/skeleton"
import BreathingText from "@/components/fancy/text/breathing-text"
import { ProductLogo } from "@/components/brand/product-logo"
import PortalGate from "@/components/portal/portal-gate"
import { useTheme } from "@/lib/hooks/use-theme"
import { THEME_STORAGE_KEY } from "@/lib/theme"
import { accentVariables } from "@/lib/portal-appearance"

/**
 * The client-facing frame: the same rail and top bar as the dashboard, with a
 * short nav and no account chrome. There is no signed-in user here, so
 * everything that identifies one — workspace switcher, notifications, avatar
 * menu — is simply absent rather than stubbed out.
 */
export default function PortalShell({ children }: { children: React.ReactNode }) {
  const { token, tasks, loading, locked, unavailable, appearance } = usePortal()
  const { setTheme } = useTheme()

  // The agency's accent recolours primary actions. Set on <html> so dialogs (portalled to <body>) follow it too,
  // and removed when the portal unmounts.
  useEffect(() => {
    const vars = accentVariables(appearance.accent)
    if (!vars) return
    const root = document.documentElement
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
    return () => {
      for (const name of Object.keys(vars)) root.style.removeProperty(name)
    }
  }, [appearance.accent])

  // The agency's default theme is what a FIRST visit opens in; once this browser has a theme of its own (the
  // client used the toggle), that choice wins.
  useEffect(() => {
    if (loading) return
    try {
      if (localStorage.getItem(THEME_STORAGE_KEY) === null) setTheme(appearance.theme === "DARK" ? "dark" : "light")
    } catch {
      // Storage blocked — the page keeps following the device.
    }
  }, [loading, appearance.theme, setTheme])

  const base = `/share/${encodeURIComponent(token)}`
  const actionCount = tasks.filter((task) => task.needsYourAction).length

  // The gate replaces the whole frame rather than rendering inside it: with no
  // readable snapshot there is nothing for the nav to link to, and showing a
  // populated-looking shell around a password box reads as a broken page.
  if (locked || unavailable) {
    return <PortalGate />
  }

  return (
    <AppShell
      // The portal leads with its top bar: full-width navbar, rail underneath, no logo.
      sidebarPlacement="below-navbar"
      sidebar={
        <AppSidebar
          belowNavbar
          sections={[
            {
              items: [
                // The portal root *is* the Action Tray, and it's a path prefix
                // of every other item, so it has to match exactly.
                // Client words, not the agency's: "Projects" is their deliverables, "Chat" the conversation.
                { label: "Projects", href: base, icon: Inbox, exact: true, badge: actionCount },
                { label: "Requests", href: `${base}/requests`, icon: ClipboardList },
                { label: "Files", href: `${base}/files`, icon: FolderOpen },
                { label: "Billing", href: `${base}/billing`, icon: CreditCard },
                { label: "Chat", href: `${base}/correspondence`, icon: MessageSquare },
              ],
            },
          ]}
        />
      }
      navbar={
        <AppNavbar
          left={
            appearance.showAgencyBranding && appearance.agencyName ? (
              // The agency's own mark: its logo when it has one, and its name.
              <Link href={base} aria-label={`${appearance.agencyName} — Projects`} className="flex items-center gap-2">
                {appearance.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={appearance.logoUrl} alt="" className="size-7 rounded-md object-cover" />
                )}
                <span className="font-heading text-lg font-semibold tracking-tight text-foreground">
                  {appearance.agencyName}
                </span>
              </Link>
            ) : appearance.hideProductMark ? (
              // VX-R03 — white label: the neutral mark can't be ours either. The agency's own name if we have it,
              // otherwise nothing but the link back.
              <Link href={base} aria-label="Projects" className="font-heading text-xl tracking-tight text-foreground">
                {appearance.agencyName ?? "Projects"}
              </Link>
            ) : (
            // Plus Jakarta Sans (font-heading) is loaded as a variable font with a
            // 200–800 weight axis and no slant axis, so the breath is weight only.
            <Link
              href={base}
              aria-label="HustlyTasker — Projects"
              className="flex items-center gap-2 font-heading text-xl tracking-tight text-foreground"
            >
              <ProductLogo height={22} decorative />
              <BreathingText
                staggerDuration={0.08}
                fromFontVariationSettings="'wght' 200"
                toFontVariationSettings="'wght' 800"
              >
                hustlytasker.
              </BreathingText>
            </Link>
            )
          }
          center={<NavbarSearch />}
          right={
            <>
              <ThemeToggleTabs className="w-28" />
              <Link
                href="/"
                className="ml-2 hidden rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-block"
              >
                About us
              </Link>
            </>
          }
        />
      }
    >
      {loading ? <PortalLoading /> : children}
    </AppShell>
  )
}

function PortalLoading() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}
