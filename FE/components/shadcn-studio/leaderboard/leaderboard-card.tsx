import { Crown } from "lucide-react"

import { cn } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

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
  fromDate?: string
  toDate?: string
  currentUserId?: string
  podiumRankings: LeaderboardPodiumEntry[]
  rankings: LeaderboardRankingEntry[]
  className?: string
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

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]

function getInitials(name: string) {
  return name
    .split(" ")
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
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
  fromDate,
  toDate,
  currentUserId,
  podiumRankings,
  rankings,
  className,
}: LeaderboardCardProps) {
  const listEntries = rankings
    .filter((entry) => entry.displayed || entry.userId === currentUserId)
    .sort((a, b) => a.rank - b.rank)

  return (
    <Card className={cn("flex flex-col gap-5 p-5", className)}>
      <CardHeader className="flex-row items-center justify-between gap-2 border-0 p-0">
        <CardTitle>{title}</CardTitle>
        {fromDate && toDate && (
          <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            {formatDateRange(fromDate, toDate)}
          </span>
        )}
      </CardHeader>

      <CardContent className="flex items-end justify-center gap-6 p-0">
        {podiumOrder.map((place) => {
          const person = podiumRankings.find((entry) => entry.rank === place)
          if (!person) return null
          const style = podiumStyles[place]

          return (
            <div key={person.userId} className="flex flex-col items-center gap-2">
              {place === 1 && (
                <Crown className="size-5 fill-amber-400 text-amber-400" />
              )}

              <div className="relative">
                <Avatar
                  size="lg"
                  className={cn("ring-2 ring-offset-2 ring-offset-background", style.ring)}
                >
                  <AvatarImage src={person.avatarUrl} alt={person.userName} />
                  <AvatarFallback>{getInitials(person.userName)}</AvatarFallback>
                </Avatar>
                <span
                  className={cn(
                    "absolute -bottom-1 left-1/2 flex size-5 -translate-x-1/2 items-center justify-center rounded-full text-[11px] font-semibold ring-2 ring-background",
                    style.badge
                  )}
                >
                  {place}
                </span>
              </div>

              <div className="flex flex-col items-center gap-0.5">
                <span className="max-w-20 truncate text-xs font-medium text-foreground">
                  {person.userName}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {person.value.toLocaleString()} pts
                </span>
              </div>

              <div
                className={cn(
                  "w-16 rounded-t-xl border border-b-0",
                  style.height,
                  style.bar
                )}
              />
            </div>
          )
        })}
      </CardContent>

      <div className="flex flex-col gap-1">
        {listEntries.map((entry, index) => {
          const previous = listEntries[index - 1]
          const showGap = previous && entry.rank - previous.rank > 1
          const isCurrentUser = entry.userId === currentUserId

          return (
            <div key={entry.userId} className="flex flex-col">
              {showGap && (
                <div className="flex justify-center py-0.5 text-xs tracking-widest text-muted-foreground/50">
                  •••
                </div>
              )}
              <div
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2 py-1.5",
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
                    <span className="truncate text-xs text-muted-foreground">
                      {entry.byline}
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                  {entry.value.toLocaleString()}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export default LeaderboardCard
