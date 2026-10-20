"use client"

import { useId } from "react"

import { cn } from "@/lib/utils"
import { HelpTip } from "@/components/ui/help-tip"
import { WHERE_FILES_GO_PLACES, WHERE_FILES_GO_TIP } from "@/components/dashboard/where-files-go"

/*
 * What each resource card on the project header is for. The card's face shows only what is inside (a preview, a
 * state like "No links yet."); the sentence that explains the card waits behind the (?) after its title.
 */
export const BRIEF_CARD_HELP = "Campaign goals, audience and deliverables"

/** The upload rule, then all of the old "What goes where?" popover — the same copy the Getting started card reads. */
export const RAW_FILES_CARD_HELP = ["Uploads go to storage — they don't create tasks.", ...WHERE_FILES_GO_TIP]

export const LINKS_CARD_HELP = WHERE_FILES_GO_PLACES[1].body

export const CLIENT_CONTACTS_CARD_HELP =
  "Who at the client gets updates and their own review link, and on which channels."

/**
 * A resource card on the project header: its name with a (?) for what it is, and a preview of what's inside. The whole
 * card opens it — the title's button stretches over the card — while the (?) sits above that stretch, so pressing it
 * reads the tip instead of opening the card.
 */
export function ResourceCard({
  icon: Icon,
  title,
  help,
  description,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  /** What the card is for — behind the (?) after the title, and the card button's accessible description. */
  help: React.ReactNode
  /** What's inside, or its state ("No links yet.", "Opening folder..."). Nothing when there's nothing to show. */
  description?: string | null
  onClick?: () => void
}) {
  const helpId = `${useId()}-help`
  return (
    <div
      className={cn(
        "relative flex h-28 w-60 shrink-0 flex-col gap-1.5 rounded-xl border border-border bg-background/60 px-3.5 py-3 transition-colors",
        onClick ? "hover:border-ring hover:bg-accent/40" : "opacity-70"
      )}
    >
      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            aria-describedby={helpId}
            className="truncate text-left after:absolute after:inset-0"
          >
            {title}
          </button>
        ) : (
          <span className="truncate">{title}</span>
        )}
        <HelpTip topic={title} content={help} descriptionId={helpId} className="z-10 -ml-0.5" />
      </span>
      {description && <span className="line-clamp-3 text-xs text-muted-foreground">{description}</span>}
    </div>
  )
}
