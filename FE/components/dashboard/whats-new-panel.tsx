"use client"

/**
 * The top bar's "What's New": a panel in the middle of the screen with the how-to videos and the release notes. Until this
 * browser has opened it, a pointer under the button says to click; after that a dot marks notes it hasn't seen. What was seen
 * is remembered in this browser only.
 */
import { useState, useSyncExternalStore } from "react"
import { Play, Sparkles, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { WHATS_NEW, WHATS_NEW_GUIDES, WHATS_NEW_SEEN_KEY } from "@/lib/whats-new"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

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

export default function WhatsNewPanel({ hintHidden = false }: { hintHidden?: boolean }) {
  const [open, setOpen] = useState(false)
  const latest = WHATS_NEW[0]?.id ?? null
  // The server can't know what this browser saw, so it renders "all seen" and the dot appears once hydrated.
  const seen = useSyncExternalStore(subscribe, readSeen, () => latest)
  // Newer = listed above the last one seen (the list is newest first); a seen id no longer listed means all are new.
  const seenIndex = seen ? WHATS_NEW.findIndex((entry) => entry.id === seen) : -1
  const unseen = latest !== null && seen !== latest
  const fresh = (index: number) => seenIndex === -1 || index < seenIndex
  // The pointer is for a first visit: later notes only bring the dot back.
  const hint = !hintHidden && !open && latest !== null && seenIndex === -1

  function markSeen() {
    if (!latest) return
    try {
      window.localStorage.setItem(WHATS_NEW_SEEN_KEY, latest)
    } catch {
      // Private mode or blocked storage: the dot just comes back next visit.
    }
    listeners.forEach((listener) => listener())
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // Mark as seen when it closes, so the "new" highlights stay up while it's being read.
        if (!next) markSeen()
      }}
    >
      <div className="relative">
        <DialogTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className={cn("relative", hint && "whats-new-target")}
              aria-label={unseen ? "What's New (new)" : "What's New"}
              title="What's New"
            />
          }
        >
          <Sparkles className="size-[18px]" aria-hidden="true" />
          {unseen && <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary ring-2 ring-background" />}
        </DialogTrigger>
        {hint && (
          <div className="whats-new-hint absolute top-full right-0 z-50 mt-3 flex w-max items-center gap-1 rounded-lg bg-primary py-1 pr-1 pl-3 text-primary-foreground">
            <span aria-hidden className="absolute -top-1 right-3 size-2.5 rotate-45 rounded-[2px] bg-primary" />
            <button type="button" onClick={() => setOpen(true)} className="text-left text-sm outline-none focus-visible:underline">
              <span className="font-semibold">Click here</span> for updates and guides
            </button>
            <button type="button" onClick={markSeen} aria-label="Dismiss" className="rounded-md p-1 outline-none hover:bg-primary-foreground/10 focus-visible:bg-primary-foreground/10">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <DialogContent className="flex max-h-[calc(100dvh-2rem)] min-h-[min(calc(100dvh-2rem),clamp(26rem,60vh,40rem))] w-[min(calc(100vw-2rem),clamp(40rem,60vw,64rem))] max-w-none flex-col gap-0 p-0">
        <div className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="font-heading text-xl font-semibold">What&apos;s New</DialogTitle>
          <DialogDescription>Updates and guides for HustlyTasker.</DialogDescription>
        </div>
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
          <section className="flex flex-col gap-3" aria-labelledby="whats-new-guides">
            <div>
              <h3 id="whats-new-guides" className="type-section">
                Guides
              </h3>
              <p className="text-sm text-muted-foreground">Watch these first. They&apos;ll save you time.</p>
            </div>
            <ol className="grid gap-2 sm:grid-cols-2">
              {WHATS_NEW_GUIDES.map((guide) => (
                <li
                  key={guide.id}
                  className="relative flex items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:border-primary-ink/50 hover:bg-primary/5"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary-ink">
                    <Play className="size-4" aria-hidden="true" />
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="text-sm font-semibold">{guide.title}</p>
                    <a
                      href={guide.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Click here to watch: ${guide.title}`}
                      className="text-sm text-primary-ink underline underline-offset-2 after:absolute after:inset-0"
                    >
                      Click here to watch
                    </a>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="whats-new-updates">
            <h3 id="whats-new-updates" className="type-section">
              Updates
            </h3>
            <ul className="flex flex-col gap-3">
              {WHATS_NEW.map((entry, index) => (
                <li key={entry.id} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-0.5 font-semibold",
                        entry.tag === "New" ? "bg-primary/15 text-primary-ink" : "bg-muted text-muted-foreground"
                      )}
                    >
                      {entry.tag}
                    </span>
                    <span className="text-muted-foreground">{shortDate(entry.date)}</span>
                    {fresh(index) && <span aria-label="Unread" className="size-1.5 rounded-full bg-primary" />}
                  </div>
                  <p className="text-sm font-semibold">{entry.title}</p>
                  <p className="text-sm text-muted-foreground">{entry.body}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
