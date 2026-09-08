import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { LeaderboardCard } from "@/components/shadcn-studio/leaderboard/leaderboard-card"

export default function RankingsCard({
  preset = "comfortable",
}: {
  // Optional, defaults to "comfortable" — falls back gracefully if ever
  // rendered standalone, outside the board widgets panel's preset concept.
  preset?: BoardWidgetSizePreset
}) {
  return (
    <LeaderboardCard
      title="Weekly Leaderboard"
      titleHref="/dashboard/team-performance"
      fromDate="2026-05-01"
      toDate="2026-05-07"
      currentUserId="u-5"
      expanded={preset === "expanded"}
      podiumRankings={[
        { userId: "u-1", userName: "Ava Elizabeth Turner", rank: 1, value: 289400, avatarUrl: "https://i.pravatar.cc/96?img=32" },
        { userId: "u-2", userName: "Leo Harrison", rank: 2, value: 251800, avatarUrl: "https://i.pravatar.cc/96?img=12" },
        { userId: "u-3", userName: "Rowan Elijah", rank: 3, value: 238300, avatarUrl: "https://i.pravatar.cc/96?img=15" },
      ]}
      rankings={[
        { userId: "u-1", rank: 1, userName: "Ava Elizabeth Turner", byline: "Level 42 - Diamond", value: 289400, displayed: true },
        { userId: "u-2", rank: 2, userName: "Leo Harrison", byline: "Level 39 - Platinum", value: 251800, displayed: true },
        { userId: "u-3", rank: 3, userName: "Rowan Elijah", byline: "Level 37 - Platinum", value: 238300, displayed: true },
        { userId: "u-4", rank: 4, userName: "Mia Sophia Bennett", byline: "Level 34 - Gold", value: 221700, displayed: false },
        { userId: "u-5", rank: 5, userName: "Olivia Reed", byline: "Level 32 - Gold", value: 210900, displayed: true },
        { userId: "u-6", rank: 6, userName: "William Turner", byline: "Level 31 - Gold", value: 199500, displayed: false },
        { userId: "u-7", rank: 7, userName: "Ruby Claire", byline: "Level 29 - Silver", value: 198300, displayed: false },
        { userId: "u-8", rank: 8, userName: "Ethan Brooks", byline: "Level 28 - Silver", value: 187200, displayed: true },
        { userId: "u-9", rank: 9, userName: "Chloe Madison", byline: "Level 27 - Silver", value: 176800, displayed: true },
        { userId: "u-10", rank: 10, userName: "Noah Bennett", byline: "Level 26 - Silver", value: 169300, displayed: false },
      ]}
    />
  )
}
