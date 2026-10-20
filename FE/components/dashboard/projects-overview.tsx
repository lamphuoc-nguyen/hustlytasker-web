"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { FolderKanban } from "lucide-react"
import { withFolderScope } from "@/lib/folder-navigation"

import { getProjectProgress } from "@/lib/api"
import type { ProjectProgressResponse, ProjectStage } from "@/lib/api"
import { useClientTree, type ClientNode } from "@/lib/hooks/use-client-tree"
import { HelpTip } from "@/components/ui/help-tip"

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]

/** How many projects fetch their progress. Past this the table still lists them, without the bar. */
const PROGRESS_LIMIT = 30

export interface ProjectRow {
  id: number
  name: string
  brandId: number
  brand: string
  subfolders: number
  /** VX-NAV-TIMELINE — the project's own period, when it was given one. */
  startDate: string | null
  endDate: string | null
  /** V60 — its stage set by hand on the Project Level View; null = read from its tasks. */
  stage: ProjectStage | null
}
type Row = ProjectRow

/**
 * Every project in the tree, brand by brand. A project is a campaign under a brand; a brand with no campaigns is its
 * own project, which is how a one-off job is filed.
 */
export function projectRows(
  roots: ClientNode[],
  foldersByClient: Map<number, unknown[]>,
  { brandId = null, brandFolderId = null }: { brandId?: number | null; brandFolderId?: string | null } = {}
): ProjectRow[] {
  const rows: ProjectRow[] = []
  for (const root of roots) {
    if (brandId != null && root.id !== brandId) continue
    if (brandFolderId != null && root.brandFolderId !== brandFolderId) continue
    const projects = root.children.length === 0 ? [root] : root.children
    for (const node of projects) {
      rows.push({
        id: node.id,
        name: node.name,
        brandId: root.id,
        brand: root.name,
        subfolders: foldersByClient.get(node.id)?.length ?? 0,
        startDate: node.raw.startDate ?? null,
        endDate: node.raw.endDate ?? null,
        stage: node.raw.projectStage ?? null,
      })
    }
  }
  return rows
}

/** Each project's progress (and automatic period), one read per project for the first PROGRESS_LIMIT of them. */
export function useProjectProgress(workspaceId: string | null, rows: ProjectRow[]) {
  const [progress, setProgress] = useState<{ key: string; byId: Map<number, ProjectProgressResponse> } | null>(null)
  const ids = rows.slice(0, PROGRESS_LIMIT).map((row) => row.id)
  const progressKey = workspaceId && ids.length > 0 ? `${workspaceId}#${ids.join(",")}` : null

  useEffect(() => {
    if (!progressKey || !workspaceId) return
    let cancelled = false
    const wanted = progressKey.split("#")[1].split(",").map(Number)
    Promise.all(
      wanted.map((clientId) =>
        getProjectProgress(workspaceId, clientId)
          .then(({ data }) => [clientId, data] as const)
          .catch(() => null)
      )
    ).then((answers) => {
      if (cancelled) return
      const byId = new Map<number, ProjectProgressResponse>()
      for (const answer of answers) if (answer) byId.set(answer[0], answer[1])
      setProgress({ key: progressKey, byId })
    })
    return () => {
      cancelled = true
    }
  }, [progressKey, workspaceId])

  return progress?.key === progressKey ? progress.byId : null
}

/** A project's period as dates: the ones it was given, else its tasks' deadlines, else none. */
export function projectPeriod(row: ProjectRow, bar: ProjectProgressResponse | undefined) {
  if (row.startDate && row.endDate) return { start: row.startDate, end: row.endDate, automatic: false }
  if (bar?.firstDeadline && bar.lastDeadline) {
    return { start: bar.firstDeadline.slice(0, 10), end: bar.lastDeadline.slice(0, 10), automatic: true }
  }
  return null
}

function day(iso: string) {
  const at = new Date(`${iso}T00:00:00`)
  return `${MONTHS[at.getMonth()]} ${at.getDate()}`
}

/**
 * VX-NAV-PROJECT-CREATE-001 — a project's period, in the order the model answers it: the dates it was given, or
 * else the span of its own tasks' deadlines ("automatic"), or else nothing yet.
 *
 * <p>The workspace's month is deliberately not used as a stand-in: a workspace is the agency's books for a month,
 * not a claim about when a campaign runs.
 */
function timelineOf(row: Row, bar: ProjectProgressResponse | undefined): { label: string; automatic: boolean } {
  if (row.startDate && row.endDate) {
    return { label: `${day(row.startDate)} – ${day(row.endDate)}`, automatic: false }
  }
  if (bar?.firstDeadline && bar.lastDeadline) {
    return {
      label:
        bar.firstDeadline === bar.lastDeadline
          ? day(bar.firstDeadline)
          : `${day(bar.firstDeadline)} – ${day(bar.lastDeadline)}`,
      automatic: true,
    }
  }
  return { label: "No dates yet", automatic: false }
}

/**
 * VX-NAV-GLOBAL-001 — Global View's project list: every project in this workspace, the brand it belongs to, how far
 * it has got, and the period it runs in. `brandId` narrows it to one brand (VX-NAV-BRAND-001);
 * `brandFolderId` narrows it to one brand folder (VX-NAV-FOLDER-SAVED-001).
 *
 * <p>A project is a campaign under a brand; a brand with no campaigns is its own project, which is how a one-off job
 * is filed. Progress is the server's own formula (a completed task counts 1, a parent counts the share of its
 * outputs the client approved), not a count made up here.
 */
export default function ProjectsOverview({
  workspaceId,
  brandId = null,
  brandFolderId = null,
  emptyMessage = "No projects yet. Create a brand, then add a project inside it.",
}: {
  workspaceId: string
  brandId?: number | null
  /** V57 — only the projects of brands filed under this folder. A campaign follows its brand. */
  brandFolderId?: string | null
  emptyMessage?: string
}) {
  const { roots, foldersByClient, loading, enabled } = useClientTree()
  const rows = projectRows(roots, foldersByClient, { brandId, brandFolderId })
  const bars = useProjectProgress(workspaceId, rows)

  if (!enabled) return null

  return (
    <section aria-label="Projects" className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-3 bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
          <span>Project</span>
          <span>Brand</span>
          <span className="flex items-center gap-1.5">
            Progress
            {/* Only the first projects are measured: the rest show a dash, and the (?) says why. */}
            {rows.length > PROGRESS_LIMIT && (
              <HelpTip
                topic="Progress"
                content={`Progress is shown for the first ${PROGRESS_LIMIT} projects; open a project to see its own.`}
              />
            )}
          </span>
          <span>Timeline</span>
        </div>
        {loading && rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Loading projects...</p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            {emptyMessage}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((row) => {
              const bar = bars?.get(row.id)
              const timeline = timelineOf(row, bar)
              return (
                <li key={row.id}>
                  <Link
                    href={withFolderScope(`/dashboard/projects/${row.id}`, workspaceId)}
                    className="grid grid-cols-[2fr_1fr_1fr_1fr] items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <FolderKanban className="size-4 shrink-0 text-muted-foreground" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">{row.name}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          Active
                          {row.subfolders > 0 &&
                            ` · ${row.subfolders} sub-folder${row.subfolders === 1 ? "" : "s"}`}
                        </span>
                      </span>
                    </span>
                    <span className="truncate text-sm text-muted-foreground">{row.brand}</span>
                    <span className="flex items-center gap-2">
                      {bar ? (
                        <>
                          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: `${bar.percent}%` }}
                            />
                          </span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {bar.doneUnits} / {bar.taskCount}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">&mdash;</span>
                      )}
                    </span>
                    {/* An automatic period is the tasks talking, so it says so on hover rather than looking entered. */}
                    <span
                      className="truncate text-xs text-muted-foreground"
                      title={timeline.automatic ? "From this project's task deadlines" : undefined}
                    >
                      {timeline.label}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
