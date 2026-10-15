"use client"

/**
 * The top bar's "What's New" (Timeliner parity): Velox's latest release notes, with a dot on the button until they've
 * been opened once. What was seen is remembered in this browser only.
 */
import { useSyncExternalStore } from "react"
import { Sparkles } from "lucide-react"

import { cn } from "@/lib/utils"
import { WHATS_NEW, WHATS_NEW_SEEN_KEY } from "@/lib/whats-new"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

// Every mounted button re-reads when one of them marks the notes seen.
const listeners = new Set<() => void>()
function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

function readSeen(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(WHATS_NEW_SEEN_KEY)
  } catch {
    return null
  }
}

function shortDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

export default function WhatsNewPopover() {
  const latest = WHATS_NEW[0]?.id ?? null
  // The server can't know what this browser saw, so it renders "all seen" and the dot appears once hydrated.
  const seen = useSyncExternalStore(subscribe, readSeen, () => latest)
  // Newer = listed above the last one seen (the list is newest first); a seen id no longer listed means all are new.
  const seenIndex = seen ? WHATS_NEW.findIndex((entry) => entry.id === seen) : -1
  const unseen = latest !== null && seen !== latest
  const fresh = (index: number) => seenIndex === -1 || index < seenIndex

  return (
    <Popover
      onOpenChange={(open) => {
        // Mark as seen when it closes, so the "new" highlights stay up while it's being read.
        if (open || !latest) return
        try {
          window.localStorage.setItem(WHATS_NEW_SEEN_KEY, latest)
        } catch {
          // Private mode or blocked storage: the dot just comes back next visit.
        }
        listeners.forEach((listener) => listener())
      }}
    >
      <PopoverTrigger
        render={
          <Button variant="ghost" size="icon" className="relative" aria-label={unseen ? "What's New (new)" : "What's New"} title="What's New" />
        }
      >
        <Sparkles className="size-[18px]" aria-hidden="true" />
        {unseen && <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary ring-2 ring-background" />}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 gap-0 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">What&apos;s New</p>
          <p className="text-xs text-muted-foreground">The latest in HustlyTasker.</p>
        </div>
        <ul className="flex max-h-[60vh] flex-col overflow-y-auto">
          {WHATS_NEW.map((entry, index) => (
            <li key={entry.id} className="flex flex-col gap-1 border-b border-border px-4 py-3 last:border-b-0">
              <div className="flex items-center gap-2 text-[11px]">
                <span
                  className={cn(
                    "rounded-md px-1.5 py-0.5 font-semibold",
                    entry.tag === "New" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                  )}
                >
                  {entry.tag}
                </span>
                <span className="text-muted-foreground">{shortDate(entry.date)}</span>
                {fresh(index) && <span aria-label="Unread" className="ml-auto size-1.5 rounded-full bg-primary" />}
              </div>
              <p className="text-sm font-semibold">{entry.title}</p>
              <p className="text-xs text-muted-foreground">{entry.body}</p>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
