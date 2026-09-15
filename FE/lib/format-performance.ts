export interface PerformanceTier {
  label: string
  badgeClassName: string
  barClassName: string
}

/** Score blends completion rate (60%) and on-time rate (40%) into a single 0-100 value. */
export function getPerformanceScore(completionRate: number, onTimeRate: number) {
  return Math.round(completionRate * 60 + onTimeRate * 40)
}

export function getPerformanceTier(score: number): PerformanceTier {
  if (score >= 90) {
    return {
      label: "Excellent",
      badgeClassName: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400",
      barClassName: "bg-emerald-500",
    }
  }
  if (score >= 75) {
    return {
      label: "On track",
      badgeClassName: "border-border bg-muted text-foreground",
      barClassName: "bg-foreground",
    }
  }
  if (score >= 55) {
    return {
      label: "Needs attention",
      badgeClassName: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400",
      barClassName: "bg-amber-500",
    }
  }
  return {
    label: "At risk",
    badgeClassName: "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400",
    barClassName: "bg-red-500",
  }
}
