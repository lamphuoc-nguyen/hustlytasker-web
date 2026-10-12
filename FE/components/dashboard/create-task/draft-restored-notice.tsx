"use client"

import { History } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** VQ-20: shown when a create-task form opens on the draft it was closed with; Discard empties it. */
export function DraftRestoredNotice({ onDiscard, className }: { onDiscard: () => void; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-border bg-muted px-3 py-2",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <History className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <p className="min-w-0 text-xs text-foreground">
          <span className="font-semibold">Draft restored</span>
          <span className="text-muted-foreground"> · kept for 3 minutes after you close this form</span>
        </p>
      </div>
      <Button type="button" variant="outline" size="xs" onClick={onDiscard}>
        Discard
      </Button>
    </div>
  )
}
