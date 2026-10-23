"use client"

import { Children, useId } from "react"
import { Plus } from "lucide-react"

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
 * WP2.D — the header's resources are one compact row (the task list gets the height): every card has the same small
 * size, its name with a (?) on the first line and one line of what's inside on the second.
 */
const CARD_SIZE = "h-15 w-60 shrink-0"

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
      data-slot="resource-card"
      className={cn(
        "relative flex flex-col justify-center gap-0.5 rounded-lg border border-border bg-background/60 px-3 py-2 transition-colors",
        CARD_SIZE,
        // A card that can't be opened right now (the folder is being opened) keeps its full text contrast.
        onClick ? "hover:border-ring hover:bg-accent/40" : "cursor-default"
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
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
      {description && (
        <span data-slot="resource-card-description" className="truncate pl-5.5 type-meta">
          {description}
        </span>
      )}
    </div>
  )
}

/** "+ New page" at the end of the row — the same height as the cards, only as wide as its words. */
export function NewResourceButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-15 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-border px-3 text-sm text-muted-foreground transition-colors hover:border-ring hover:bg-accent/40 hover:text-foreground"
    >
      <Plus className="size-4" aria-hidden="true" />
      {children}
    </button>
  )
}

/**
 * One named group of cards ("Production", "Management"): a 12 px label written across, above its cards. Renders nothing
 * when the viewer has no card in it.
 */
export function ResourceGroup({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  children?: React.ReactNode
}) {
  const labelId = `${useId()}-label`
  // `false`/`null` (a card the viewer can't open) and empty lists drop out here.
  const cards = Children.toArray(children)
  if (cards.length === 0) return null
  return (
    <div role="group" aria-labelledby={labelId} className="flex shrink-0 flex-col gap-1.5">
      <span id={labelId} className="flex items-center gap-1.5 type-meta">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        {label}
      </span>
      <div className="flex gap-2">{cards}</div>
    </div>
  )
}
