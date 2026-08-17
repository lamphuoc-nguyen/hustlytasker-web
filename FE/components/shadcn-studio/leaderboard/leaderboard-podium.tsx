import { Crown } from "lucide-react"

import { cn } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export interface LeaderboardRanking {
  userId: string
  userName: string
  rank: number
  value: number
  avatarUrl?: string
}

interface LeaderboardPodiumProps {
  rankings: LeaderboardRanking[]
  title?: string
  description?: string
  className?: string
}

const podiumOrder = [2, 1, 3] as const

const podiumStyles: Record<
  number,
  { height: string; ring: string; badge: string; bar: string }
> = {
  1: {
    height: "h-20",
    ring: "ring-amber-400",
    badge: "bg-amber-400 text-amber-950",
    bar: "border-amber-400 bg-gradient-to-t from-amber-400 to-amber-300",
  },
  2: {
    height: "h-14",
    ring: "ring-slate-300",
    badge: "bg-slate-300 text-slate-900",
    bar: "border-slate-300 bg-gradient-to-t from-slate-400 to-slate-300",
  },
  3: {
    height: "h-10",
    ring: "ring-orange-400",
    badge: "bg-orange-400 text-orange-950",
    bar: "border-orange-400 bg-gradient-to-t from-orange-500 to-orange-400",
  },
}

function getInitials(name: string) {
  return name
    .split(" ")
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

export function LeaderboardPodium({
  rankings,
  title = "Leaderboard",
  description = "Top performers this period",
  className,
}: LeaderboardPodiumProps) {
  return (
    <Card className={cn("flex flex-col gap-6 p-5", className)}>
      <CardHeader className="gap-1 border-0 p-0">
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>

      <CardContent className="flex flex-1 items-end justify-center gap-6 p-0">
        {podiumOrder.map((place) => {
          const person = rankings.find((entry) => entry.rank === place)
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
    </Card>
  )
}

export default LeaderboardPodium
