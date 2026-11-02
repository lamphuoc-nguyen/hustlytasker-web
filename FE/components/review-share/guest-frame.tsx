"use client"

import { LinkIcon } from "lucide-react"

import type { ShareContentBrand } from "@/lib/api"
import { ProductLogo } from "@/components/brand/product-logo"
import { accentInkVariable, accentVariables } from "@/lib/portal-appearance"
import { cn } from "@/lib/utils"
import { ThemeToggleTabs } from "@/components/shell/app-navbar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

/**
 * The public review pages' chrome: brand + theme toggle, no account UI (there's no signed-in user).
 *
 * <p>VX-R03 — the agency's own mark and accent, once the link's content says what they are (the gate, before that,
 * knows nothing about the agency on purpose). White label leaves no HustlyTasker mark here either.
 *
 * <p>`fill` — the review board: from `lg` up the page is exactly as tall as the window, so what's inside can size itself
 * to it instead of pushing the controls off screen. A window too short for that scrolls, it never cuts anything off.
 */
export function GuestFrame({
  brand,
  fill = false,
  children,
}: {
  brand?: ShareContentBrand | null
  fill?: boolean
  children: React.ReactNode
}) {
  const branded = !!brand?.showAgencyBranding && !!brand.agencyName
  return (
    <div
      className={cn("flex min-h-dvh flex-col bg-muted/30 dark:bg-background", fill && "lg:h-dvh lg:min-h-[600px]")}
      style={{ ...accentVariables(brand?.accent), ...accentInkVariable(brand?.accent) }}
    >
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
        {branded ? (
          <span className="flex min-w-0 items-center gap-2">
            {brand?.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logoUrl} alt="" className="size-7 shrink-0 rounded-md object-cover" />
            )}
            <span className="truncate font-heading text-xl tracking-tight text-foreground">{brand?.agencyName}</span>
          </span>
        ) : brand?.hideProductMark ? (
          <span className="font-heading text-xl tracking-tight text-foreground">{brand.agencyName ?? "Review"}</span>
        ) : (
          <span className="flex items-center gap-2 font-heading text-xl tracking-tight text-foreground">
            <ProductLogo height={22} decorative />
            hustlytasker.
          </span>
        )}
        <ThemeToggleTabs className="w-28" />
      </header>
      <main className={cn("flex flex-1 flex-col p-4 sm:p-6", fill && "lg:min-h-0")}>{children}</main>
    </div>
  )
}

export function GuestCenteredSpinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-16">
      <Spinner className="size-6 text-muted-foreground" />
    </div>
  )
}

export function GuestMessageCard({
  icon: Icon = LinkIcon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ComponentType<{ className?: string }>
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-1 items-center justify-center">
      <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-border bg-card p-8 text-center">
        <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-5" />
        </span>
        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        {actionLabel && onAction && (
          <Button variant="outline" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  )
}
