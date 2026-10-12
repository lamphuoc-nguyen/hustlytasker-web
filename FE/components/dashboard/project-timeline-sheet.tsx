"use client"

import { useState } from "react"
import Link from "next/link"

import { cn } from "@/lib/utils"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { avatarStyle } from "@/components/dashboard/client-tier"
import { projectPeriod, projectRows, useProjectProgress } from "@/components/dashboard/projects-overview"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

const DAY_MS = 24 * 60 * 60 * 1000
/** One tick every two weeks, as on the reference timeline. */
const TICK_DAYS = 14
const tickFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

const toTime = (iso: string) => new Date(`${iso}T00:00:00`).getTime()

/**
 * Global View's "Timeline": every project with a period as a bar on one shared calendar, grouped by brand, with a
 * line at today. A project's period is the dates it was given, or else the span of its tasks' deadlines.
 */
export default function ProjectTimelineSheet({
  open,
  onOpenChange,
  workspaceId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-0 p-0 sm:max-w-3xl">
        <div className="border-b border-border px-5 py-4">
          <SheetTitle className="text-lg font-semibold">Project Timeline</SheetTitle>
        </div>
        {/* Mounted only while open: the progress reads are one per project. */}
        {open && <TimelineBody workspaceId={workspaceId} onNavigate={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  )
}

/** The window's width, in days from a week before today — the reference's 30d / 60d / 90d / 180d. */
const RANGES = [30, 60, 90, 180] as const
type Range = (typeof RANGES)[number]

function TimelineBody({ workspaceId, onNavigate }: { workspaceId: string; onNavigate: () => void }) {
  const { roots, foldersByClient, loading } = useClientTree()
  const rows = projectRows(roots, foldersByClient)
  const bars = useProjectProgress(workspaceId, rows)
  const [range, setRange] = useState<Range>(90)

  const dated = rows.flatMap((row) => {
    const period = projectPeriod(row, bars?.get(row.id))
    return period ? [{ row, start: toTime(period.start), end: toTime(period.end), automatic: period.automatic }] : []
  })
  const undated = rows.length - dated.length

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const now = today.getTime()
  // The window: from a week before today, `range` days wide. Bars that start or end outside it are clipped at its edges.
  const first = now - 7 * DAY_MS
  const last = first + range * DAY_MS
  const firstMonday = first - ((new Date(first).getDay() + 6) % 7) * DAY_MS
  const span = last - firstMonday
  const at = (t: number) => `${((t - firstMonday) / span) * 100}%`
  const ticks: number[] = []
  // Weekly ticks on the 30-day window, fortnightly on the wider ones.
  const tickDays = range <= 30 ? 7 : TICK_DAYS
  for (let t = firstMonday; t <= last; t += tickDays * DAY_MS) ticks.push(t)

  const brands = new Map<number, { name: string; items: typeof dated }>()
  for (const item of dated) {
    const group = brands.get(item.row.brandId) ?? { name: item.row.brand, items: [] }
    group.items.push(item)
    brands.set(item.row.brandId, group)
  }

  if (loading && rows.length === 0) {
    return <p className="px-5 py-6 text-sm text-muted-foreground">Loading projects...</p>
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="flex justify-end px-5 pt-3">
        <div className="flex items-center gap-0.5 rounded-lg border border-border p-0.5" role="group" aria-label="Range">
          {RANGES.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={range === days}
              onClick={() => setRange(days)}
              className={cn(
                "rounded-md px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground",
                range === days && "bg-muted font-medium text-foreground"
              )}
            >
              {days}d
            </button>
          ))}
        </div>
      </div>
      <div className="grid min-w-[640px] grid-cols-[180px_1fr]">
        {/* Axis */}
        <div className="sticky top-0 z-10 border-b border-border bg-card" />
        <div className="sticky top-0 z-10 h-11 border-b border-border bg-card">
          <div className="relative h-full">
            {ticks.map((t) => (
              <span
                key={t}
                style={{ left: at(t) }}
                className="absolute top-2 -translate-x-1/2 text-[10px] font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase"
              >
                {tickFormatter.format(new Date(t))}
              </span>
            ))}
            <span
              style={{ left: at(now) }}
              className="absolute bottom-1 -translate-x-1/2 text-[10px] font-medium text-primary-ink"
            >
              Today
            </span>
          </div>
        </div>

        {[...brands.entries()].map(([brandId, group]) => (
          <BrandGroup key={brandId} brandId={brandId} name={group.name} count={group.items.length}>
            {group.items.map(({ row, start, end, automatic }) => (
              <div key={row.id} className="contents">
                <Link
                  href={`/dashboard/projects/${row.id}`}
                  onClick={onNavigate}
                  className="truncate px-5 py-2 pl-12 text-sm hover:underline"
                  title={row.name}
                >
                  {row.name}
                </Link>
                <div className="relative overflow-hidden py-2">
                  <TodayLine left={at(now)} />
                  {/* Clipped to the window; a period wholly outside it shows no bar. */}
                  {end + DAY_MS > firstMonday && start < last && (
                  <Link
                    href={`/dashboard/projects/${row.id}`}
                    onClick={onNavigate}
                    style={{
                      left: at(Math.max(start, firstMonday)),
                      width: `max(0.5rem, calc(${at(Math.min(end + DAY_MS, last))} - ${at(Math.max(start, firstMonday))}))`,
                    }}
                    title={`${row.name} · ${tickFormatter.format(new Date(start))} – ${tickFormatter.format(
                      new Date(end)
                    )}${automatic ? " (from task deadlines)" : ""}`}
                    className={cn(
                      "absolute top-1/2 h-3.5 -translate-y-1/2 rounded-full bg-primary",
                      automatic && "bg-primary/60"
                    )}
                  />
                  )}
                </div>
              </div>
            ))}
          </BrandGroup>
        ))}
      </div>

      {dated.length === 0 && (
        <p className="px-5 pt-4 text-sm text-muted-foreground">No project has dates yet.</p>
      )}
      {undated > 0 && (
        <p className="px-5 py-4 text-xs text-muted-foreground">
          {undated} project{undated === 1 ? "" : "s"} without dates
        </p>
      )}
    </div>
  )
}

function BrandGroup({
  brandId,
  name,
  count,
  children,
}: {
  brandId: number
  name: string
  count: number
  children: React.ReactNode
}) {
  return (
    <>
      <div className="col-span-2 flex items-center gap-2 px-5 pt-3 pb-1">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
            avatarStyle(brandId)
          )}
        >
          {name.charAt(0).toUpperCase()}
        </span>
        <span className="truncate text-sm font-semibold">{name}</span>
        <span className="text-xs text-muted-foreground">({count})</span>
      </div>
      {children}
    </>
  )
}

function TodayLine({ left }: { left: string }) {
  return <span aria-hidden="true" style={{ left }} className="absolute inset-y-0 w-px bg-primary/50" />
}
