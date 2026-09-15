"use client"

import { ArrowDownRight, ArrowUpRight } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Card } from "@/components/ui/card"
import { getPerformanceScore, getPerformanceTier } from "@/lib/format-performance"
import { teamPerformance, teamPerformancePeriod } from "@/lib/mock/team-performance"

export default function TeamPerformanceView() {
  const totalAssigned = teamPerformance.reduce((sum, m) => sum + m.tasksAssigned, 0)
  const totalCompleted = teamPerformance.reduce((sum, m) => sum + m.tasksCompleted, 0)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-heading text-3xl font-bold text-foreground">
          Team Performance
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          How each teammate is completing and delivering their assigned work.
        </p>
      </div>

      <Card className="flex flex-col gap-5 p-5 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-foreground">Task completion</h2>
          <p className="text-xs text-muted-foreground">
            {teamPerformancePeriod} · {totalCompleted} of {totalAssigned} tasks completed across{" "}
            {teamPerformance.length} people
          </p>
        </div>

        <div className="flex flex-col divide-y divide-border">
          {teamPerformance.map((member) => {
            const completionRate = member.tasksAssigned
              ? member.tasksCompleted / member.tasksAssigned
              : 0
            const onTimeRate = member.tasksCompleted
              ? member.onTimeCompleted / member.tasksCompleted
              : 0
            const score = getPerformanceScore(completionRate, onTimeRate)
            const tier = getPerformanceTier(score)
            const trendUp = member.trend >= 0

            return (
              <div
                key={member.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-[180px] flex-1 items-center gap-2.5 sm:flex-none">
                  <Avatar size="sm">
                    <AvatarImage src={member.avatarUrl} alt={member.name} />
                    <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-foreground">
                      {member.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {member.tasksCompleted} of {member.tasksAssigned} tasks
                    </span>
                  </div>
                </div>

                <div className="h-2 min-w-[100px] flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn("h-full rounded-full transition-[width]", tier.barClassName)}
                    style={{ width: `${Math.min(completionRate * 100, 100)}%` }}
                  />
                </div>

                <span className="w-20 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                  {Math.round(onTimeRate * 100)}% on time
                </span>

                <span
                  className={cn(
                    "inline-flex w-14 shrink-0 items-center justify-end gap-0.5 text-xs font-semibold tabular-nums",
                    trendUp ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                  )}
                >
                  {trendUp ? (
                    <ArrowUpRight className="size-3" />
                  ) : (
                    <ArrowDownRight className="size-3" />
                  )}
                  {trendUp ? "+" : ""}
                  {member.trend}%
                </span>

                <span
                  className={cn(
                    "inline-flex w-fit shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-semibold",
                    tier.badgeClassName
                  )}
                >
                  {tier.label}
                </span>
              </div>
            )
          })}
        </div>

        <p className="text-xs text-muted-foreground">
          Score blends task completion rate and on-time delivery, recalculated at the end of
          each week.
        </p>
      </Card>
    </div>
  )
}
