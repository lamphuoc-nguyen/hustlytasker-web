"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { RefreshCw } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatVnd } from "@/lib/format-money"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { ApiError, BILLING_FEATURE_NOT_IN_PLAN, getLeaderboard, refreshLeaderboard } from "@/lib/api"
import type { LeaderboardEntryResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"
import { LeaderboardCard } from "@/components/shadcn-studio/leaderboard/leaderboard-card"

const TITLE = "Leaderboard"
const TITLE_HREF = "/dashboard/team-performance"
/** `LEADERBOARD_REFRESH_COOLDOWN` — refreshed by anyone in this workspace within the last 30 seconds. */
const REFRESH_COOLDOWN_CODE = 1245

/**
 * Real top 10 from `GET /workspaces/{id}/leaderboard`, ranked by completed
 * revenue. The backend doesn't window it by date, so there's no date range.
 * It caches the result for 24 hours, hence the refresh button.
 */
export default function RankingsCard({
  preset = "comfortable",
}: {
  // Optional, defaults to "comfortable" — falls back gracefully if ever
  // rendered standalone, outside the board widgets panel's preset concept.
  preset?: BoardWidgetSizePreset
}) {
  const { workspaceId } = useActiveWorkspace()
  const { user } = useCurrentUser()
  const [entries, setEntries] = useState<LeaderboardEntryResponse[] | null>(null)
  const [error, setError] = useState<{ message: string; notInPlan: boolean } | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    const id = workspaceId
    let cancelled = false

    async function load() {
      try {
        const { data } = await getLeaderboard(id)
        if (cancelled) return
        setEntries(data)
        setError(null)
      } catch (err) {
        if (cancelled) return
        setError({
          message: err instanceof ApiError ? err.message : "Couldn't load the leaderboard.",
          notInPlan: err instanceof ApiError && err.code === BILLING_FEATURE_NOT_IN_PLAN,
        })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  async function handleRefresh() {
    if (!workspaceId) return
    setRefreshing(true)
    try {
      await refreshLeaderboard(workspaceId)
      const { data } = await getLeaderboard(workspaceId)
      setEntries(data)
      setError(null)
      toast.add({ type: "success", title: "Leaderboard updated" })
    } catch (err) {
      if (err instanceof ApiError && err.code === REFRESH_COOLDOWN_CODE) {
        toast.add({
          type: "info",
          title: "Refreshed moments ago",
          description: "The leaderboard can be refreshed once every 30 seconds.",
        })
      } else {
        toast.add({
          type: "error",
          title: "Couldn't refresh the leaderboard",
          description: err instanceof ApiError ? err.message : "Please try again.",
        })
      }
    } finally {
      setRefreshing(false)
    }
  }

  const refreshButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label="Refresh leaderboard"
      title="Refresh"
      disabled={refreshing}
      onClick={handleRefresh}
    >
      <RefreshCw className={cn(refreshing && "animate-spin")} />
    </Button>
  )

  if (error || !entries || entries.length === 0) {
    return (
      <Card className="flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={TITLE_HREF}
            className="text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline"
          >
            {TITLE}
          </Link>
          {/* Worth offering on an empty board too: an empty result is cached for 24 hours like any other. */}
          {(entries || error) && !error?.notInPlan && refreshButton}
        </div>
        {error?.notInPlan ? (
          <p className="text-sm text-muted-foreground">
            Leaderboards aren&apos;t included in your current plan.{" "}
            <Link
              href="/dashboard/settings/billing"
              className="font-medium text-foreground underline underline-offset-2"
            >
              See plans
            </Link>
          </p>
        ) : error ? (
          <p className="text-sm text-destructive">{error.message}</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {entries ? "No completed work yet." : "Loading..."}
          </p>
        )}
      </Card>
    )
  }

  const ranked = entries.map((entry, index) => ({ entry, rank: index + 1 }))

  return (
    <LeaderboardCard
      title={TITLE}
      titleHref={TITLE_HREF}
      action={refreshButton}
      currentUserId={user?.id}
      expanded={preset === "expanded"}
      formatValue={formatVnd}
      podiumRankings={ranked.slice(0, 3).map(({ entry, rank }) => ({
        userId: entry.userId,
        userName: entry.username,
        rank,
        value: entry.revenue,
        avatarUrl: entry.avatarUrl ?? undefined,
      }))}
      rankings={ranked.map(({ entry, rank }) => ({
        userId: entry.userId,
        rank,
        userName: entry.username,
        byline: `${entry.taskCount} ${entry.taskCount === 1 ? "task" : "tasks"}`,
        value: entry.revenue,
        displayed: true,
      }))}
    />
  )
}
