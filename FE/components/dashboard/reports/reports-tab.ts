/**
 * The Reports page's tabs, in the URL as `?view=`: Production (no `view`), Finance (`view=finance`) and Monthly rank
 * (`view=rank`). Kept out of the client component so the server page can read the URL with it.
 */
export type ReportsTab = "production" | "finance" | "rank"

/** The tab a `?view=` value opens; anything unknown opens Production. */
export function reportsTabOf(view: string | string[] | null | undefined): ReportsTab {
  return view === "finance" || view === "rank" ? view : "production"
}

/** The URL of a tab (Production has no `view`, so the plain Reports link opens it). */
export function reportsTabHref(tab: ReportsTab): string {
  return tab === "production" ? "/dashboard/reports" : `/dashboard/reports?view=${tab}`
}
