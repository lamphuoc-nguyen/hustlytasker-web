"use client"

import { useState } from "react"
import { Lock, Store } from "lucide-react"

import { cn } from "@/lib/utils"
import { Switch } from "@/components/ui/switch"

interface MarketplaceSwitcherProps {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

export default function MarketplaceSwitcher({
  open: openProp,
  defaultOpen = true,
  onOpenChange,
}: MarketplaceSwitcherProps) {
  const [openState, setOpenState] = useState(defaultOpen)
  const open = openProp ?? openState

  function handleChange(checked: boolean) {
    setOpenState(checked)
    onOpenChange?.(checked)
  }

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 rounded-2xl border px-4 py-3.5 transition-colors",
        open ? "border-emerald-500/25 bg-emerald-500/[0.06]" : "border-border bg-muted/30"
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full border",
            open
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
              : "border-border bg-muted text-muted-foreground"
          )}
        >
          <Lock className="size-4.5" />
        </span>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Store className={cn("size-3.5 shrink-0", open ? "text-emerald-500" : "text-muted-foreground")} />
            <span className={cn("text-sm font-semibold", open ? "text-emerald-500" : "text-foreground")}>
              Marketplace
            </span>
          </div>
          <p className={cn("mt-0.5 truncate text-xs", open ? "text-emerald-500/80" : "text-muted-foreground")}>
            {open ? "Open — team members can claim tasks" : "Closed — team members can't claim tasks"}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <span className="relative flex size-2.5">
          {open && (
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          )}
          <span
            className={cn(
              "relative inline-flex size-2.5 rounded-full",
              open ? "bg-emerald-500" : "bg-muted-foreground/40"
            )}
          />
        </span>
        <Switch checked={open} onCheckedChange={handleChange} />
      </div>
    </div>
  )
}
