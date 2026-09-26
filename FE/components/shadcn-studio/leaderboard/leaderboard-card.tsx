"use client"

import { useState } from "react"
import Link from "next/link"
import { Crown } from "lucide-react"

import { cn, getInitials, MONTH_LABELS } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export interface LeaderboardPodiumEntry {
  userId: string
  userName: string
  rank: number
  value: number
  avatarUrl?: string
}

export interface LeaderboardRankingEntry {
  userId: string
  rank: number
  userName: string
  byline?: string
  value: number
  displayed?: boolean
}

interface LeaderboardCardProps {
  title?: string
  // Optional: makes the title a nav link to wherever the full leaderboard
  // lives, same convention as the other board panel widgets' titles. Left
  // out of the props by default (plain text) since this component is
  // reusable and doesn't own a page of its own — the caller supplies it.
  titleHref?: string
  /** Small control shown at the right of the header, e.g. a refresh button. */
  action?: React.ReactNode
  fromDate?: string
  toDate?: string
  currentUserId?: string
  podiumRankings: LeaderboardPodiumEntry[]
  rankings: LeaderboardRankingEntry[]
  className?: string
  // "Expanded" (board-widgets-panel.tsx) — everywhere else this card is
  // used, the full ranked list stays tucked inside the Dialog, only the
  // top-3 podium shows inline. When expanded, show a few more ranks inline
  // too (the ones curated as `displayed: true`, beyond the podium), so
  // "dominate the panel" surfaces real extra content, not just a wider
  // podium the same 3 people already filled.
  expanded?: boolean
  // Formats `value` everywhere it's shown. Defaults to "N pts" on the podium
  // and a plain number in the list; pass one when `value` is money.
  formatValue?: (value: number) => string
}

function RankingRow({
  entry,
  currentUserId,
  formatValue,
}: {
  entry: LeaderboardRankingEntry
  currentUserId?: string
  formatValue: (value: number) => string
}) {
  const isCurrentUser = entry.userId === currentUserId

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60",
        isCurrentUser && "bg-muted"
      )}
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
        {entry.rank}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
          <span className="truncate">{entry.userName}</span>
          {isCurrentUser && (
            <Badge variant="secondary" size="sm" className="shrink-0">
              You
            </Badge>
          )}
        </span>
        {entry.byline && (
          <span className="truncate text-xs text-muted-foreground">{entry.byline}</span>
        )}
      </div>
      <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
        {formatValue(entry.value)}
      </span>
    </div>
  )
}

const podiumOrder = [2, 1, 3] as const

const podiumStyles: Record<
  number,
  { height: string; ring: string; badge: string; bar: string }
> = {
  1: {
    height: "h-16",
    ring: "ring-amber-400",
    badge: "bg-amber-400 text-amber-950",
    bar: "border-amber-400 bg-gradient-to-t from-amber-400 to-amber-300",
  },
  2: {
    height: "h-11",
    ring: "ring-slate-300",
    badge: "bg-slate-300 text-slate-900",
    bar: "border-slate-300 bg-gradient-to-t from-slate-400 to-slate-300",
  },
  3: {
    height: "h-8",
    ring: "ring-orange-400",
    badge: "bg-orange-400 text-orange-950",
    bar: "border-orange-400 bg-gradient-to-t from-orange-500 to-orange-400",
  },
}

function parseDateParts(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  return { year, month, day }
}

function formatDateRange(from: string, to: string) {
  const start = parseDateParts(from)
  const end = parseDateParts(to)
  const startLabel = `${MONTH_LABELS[start.month - 1]} ${start.day}`

  if (start.year !== end.year) {
    return `${startLabel}, ${start.year} - ${MONTH_LABELS[end.month - 1]} ${end.day}, ${end.year}`
  }
  if (start.month !== end.month) {
    return `${startLabel} - ${MONTH_LABELS[end.month - 1]} ${end.day}, ${end.year}`
  }
  return `${startLabel} - ${end.day}, ${end.year}`
}

export function LeaderboardCard({
  title = "Leaderboard",
  titleHref,
  action,
  fromDate,
  toDate,
  currentUserId,
  podiumRankings,
  rankings,
  className,
  expanded = false,
  formatValue,
}: LeaderboardCardProps) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const formatPodiumValue = formatValue ?? ((value: number) => `${value.toLocaleString()} pts`)
  const formatRowValue = formatValue ?? ((value: number) => value.toLocaleString())

  const sortedRankings = [...rankings].sort((a, b) => a.rank - b.rank)
  const extraRankings = expanded
    ? sortedRankings.filter((entry) => entry.rank > 3 && entry.displayed)
    : []

  return (
    <Card className={cn("@container flex flex-col gap-5 p-5", className)}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-0 p-0">
        <CardTitle>
          {titleHref ? (
            <Link
              href={titleHref}
              className="transition-colors hover:text-primary hover:underline"
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </CardTitle>
        {(action || (fromDate && toDate)) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {fromDate && toDate && (
              <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                {formatDateRange(fromDate, toDate)}
              </span>
            )}
            {action}
          </div>
        )}
      </CardHeader>

      <CardContent className="flex items-end justify-center gap-2 p-0 @xs:gap-4 @sm:gap-6">
        {podiumOrder.map((place) => {
          const person = podiumRankings.find((entry) => entry.rank === place)
          if (!person) return null
          const style = podiumStyles[place]

          return (
            <div key={person.userId} className="flex min-w-0 flex-col items-center gap-2">
              {place === 1 && (
                <Crown className="size-4 fill-amber-400 text-amber-400 @sm:size-5" />
              )}

              <div className="relative">
                <Avatar
                  className={cn(
                    "size-7 ring-2 ring-offset-2 ring-offset-background @xs:size-8 @sm:size-10",
                    style.ring
                  )}
                >
                  <AvatarImage src={person.avatarUrl} alt={person.userName} />
                  <AvatarFallback>{getInitials(person.userName)}</AvatarFallback>
                </Avatar>
                <span
                  className={cn(
                    "absolute -bottom-1 left-1/2 flex size-4 -translate-x-1/2 items-center justify-center rounded-full text-[10px] font-semibold ring-2 ring-background @sm:size-5 @sm:text-[11px]",
                    style.badge
                  )}
                >
                  {place}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                className="flex max-w-12 flex-col items-center gap-0.5 rounded-sm outline-none @xs:max-w-16 @sm:max-w-20"
              >
                <span className="w-full truncate text-center text-[11px] font-medium text-foreground underline-offset-2 hover:underline focus-visible:underline @sm:text-xs">
                  {person.userName}
                </span>
                <span className="w-full truncate text-center text-[10px] text-muted-foreground @sm:text-[11px]">
                  {formatPodiumValue(person.value)}
                </span>
              </button>

              <div
                className={cn(
                  "w-8 rounded-t-xl border border-b-0 @xs:w-12 @sm:w-16",
                  style.height,
                  style.bar
                )}
              />
            </div>
          )
        })}
      </CardContent>

      {extraRankings.length > 0 && (
        <div className="flex flex-col gap-0.5">
          {extraRankings.map((entry) => (
            <RankingRow
              key={entry.userId}
              entry={entry}
              currentUserId={currentUserId}
              formatValue={formatRowValue}
            />
          ))}
        </div>
      )}

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {fromDate && toDate && (
              <DialogDescription>{formatDateRange(fromDate, toDate)}</DialogDescription>
            )}
          </DialogHeader>

          <div className="flex max-h-96 flex-col gap-1 overflow-y-auto">
            {sortedRankings.map((entry) => (
              <RankingRow
                key={entry.userId}
                entry={entry}
                currentUserId={currentUserId}
                formatValue={formatRowValue}
              />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

export default LeaderboardCard
