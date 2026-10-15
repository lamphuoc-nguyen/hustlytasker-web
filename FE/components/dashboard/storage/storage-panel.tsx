"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Film, Folder, Image as ImageIcon } from "lucide-react"

import { getStorageBreakdown, getUsage, searchStorageFiles } from "@/lib/api"
import type {
  ReviewMediaKind,
  StorageBreakdown,
  StorageCategory,
  StorageFile,
  StorageFileSearchParams,
  UsageResponse,
} from "@/lib/api"
import { formatBytes } from "@/lib/format-bytes"
import { formatRelativeTime } from "@/lib/notification-meta"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { cn } from "@/lib/utils"
import { FormAlert } from "@/components/ui/form-alert"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"

// ─── Usage summary ───

/** The categories, biggest story first. Each has literal classes so Tailwind keeps them: a dot/bar fill and a ring stroke. */
const SEGMENTS = [
  { key: "deliverablesBytes", label: "Deliverables", className: "bg-primary", stroke: "stroke-primary" },
  {
    key: "oldVersionsBytes",
    label: "Old versions",
    className: "bg-amber-400 dark:bg-amber-500",
    stroke: "stroke-amber-400 dark:stroke-amber-500",
  },
  { key: "rawSourcesBytes", label: "Raw files", className: "bg-sky-400 dark:bg-sky-500", stroke: "stroke-sky-400 dark:stroke-sky-500" },
  {
    key: "hqFilesBytes",
    label: "HQ & project files",
    className: "bg-violet-400 dark:bg-violet-500",
    stroke: "stroke-violet-400 dark:stroke-violet-500",
  },
  {
    key: "commentImagesBytes",
    label: "Comment files",
    className: "bg-emerald-400 dark:bg-emerald-500",
    stroke: "stroke-emerald-400 dark:stroke-emerald-500",
  },
  { key: "otherBytes", label: "Other", className: "bg-muted-foreground/40", stroke: "stroke-muted-foreground/40" },
] as const satisfies readonly { key: keyof StorageBreakdown; label: string; className: string; stroke: string }[]

/**
 * Velox Storage (VX-D24), laid out like Timeliner's Storage Management: what's used (against the plan when it has a
 * limit), the largest category, what cleanup could free and what's in the trash; then where the bytes go by brand and
 * by category. Agency-wide: every workspace's files count toward the same plan.
 */
export function StorageUsage({ workspaceId, profileId }: { workspaceId: string; profileId: string | null }) {
  const [breakdown, setBreakdown] = useState<{ key: string; data: StorageBreakdown } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [usage, setUsage] = useState<UsageResponse | null>(null)
  const { byId } = useClientTree()

  useEffect(() => {
    let cancelled = false
    getStorageBreakdown(workspaceId)
      .then(({ data }) => !cancelled && setBreakdown({ key: workspaceId, data }))
      .catch(() => !cancelled && setError("Couldn't load storage usage."))
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  useEffect(() => {
    if (!profileId) return
    let cancelled = false
    // The plan's own numbers (pool-wide, with its limit) — agency owners/admins can read them; others see agency bytes only.
    getUsage(profileId)
      .then(({ data }) => !cancelled && setUsage(data))
      .catch(() => {
        // No billing access: the summary still shows this agency's bytes, without a limit.
      })
    return () => {
      cancelled = true
    }
  }, [profileId])

  if (error) return <FormAlert variant="error">{error}</FormAlert>
  const data = breakdown?.key === workspaceId ? breakdown.data : null
  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />

  const limit = usage?.storageLimitBytes ?? null
  const used = usage ? usage.storageUsedBytes : data.countedBytes
  // Other agencies sharing the plan: counted in `used`, not in this agency's categories.
  const otherAgencies = Math.max(0, used - data.countedBytes)
  const largest = [...SEGMENTS].sort((a, b) => data[b.key] - data[a.key])[0]
  const categoryTotal = SEGMENTS.reduce((sum, s) => sum + data[s.key], 0)
  const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
  const brands = data.byBrand ?? []
  const brandMax = Math.max(...brands.map((b) => b.bytes), 1)

  return (
    <section aria-label="Storage usage" className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Storage used"
          value={formatBytes(used)}
          detail={
            limit ? `of ${formatBytes(limit)} · ${pctOf(used, limit)}%` : usage ? "No storage limit on your plan" : "This agency's files"
          }
        />
        <Stat
          label="Largest category"
          value={data[largest.key] > 0 ? largest.label : "—"}
          detail={
            data[largest.key] > 0
              ? `${formatBytes(data[largest.key])} · ${pctOf(data[largest.key], categoryTotal)}% of usage`
              : "Nothing stored yet"
          }
        />
        <Stat
          label="Reclaimable"
          value={formatBytes(data.oldVersionsBytes)}
          detail={data.oldVersionsBytes > 0 ? "Old versions you could clean" : "Nothing needs cleaning"}
        />
        <Stat
          label="In trash"
          value={formatBytes(data.trashBytes)}
          detail={`Deleted forever after ${data.trashRetentionDays} days · not counted`}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-baseline gap-2">
            <h3 className="text-sm font-semibold">Where your storage goes</h3>
            <span className="text-xs text-muted-foreground">All brands</span>
          </div>
          {brands.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">No files yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {brands.map((brand) => {
                const name = brand.name ?? "Not on a brand"
                const node = brand.clientId ? byId.get(Number(brand.clientId)) : undefined
                return (
                  <li key={brand.clientId ?? "none"} className="flex items-center gap-3">
                    {brand.clientId ? (
                      <LetterAvatar label={name} className="size-6 shrink-0 text-[10px]" />
                    ) : (
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        <Folder className="size-3" />
                      </span>
                    )}
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex items-center justify-between gap-2 text-sm">
                        {node ? (
                          <Link href={`/dashboard/projects/${node.id}`} className="truncate font-medium hover:underline">
                            {name}
                          </Link>
                        ) : (
                          <span className="truncate font-medium">{name}</span>
                        )}
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          <span className="font-medium text-foreground">{formatBytes(brand.bytes)}</span> · {brand.files}{" "}
                          {brand.files === 1 ? "file" : "files"}
                        </span>
                      </span>
                      <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${Math.max((brand.bytes / brandMax) * 100, brand.bytes > 0 ? 2 : 0)}%` }}
                        />
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          {otherAgencies > 0 && (
            <p className="text-[11px] text-muted-foreground">Other agencies on your plan use {formatBytes(otherAgencies)} more.</p>
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <h3 className="text-sm font-semibold">By category</h3>
          <div className="flex items-center gap-5">
            <CategoryRing data={data} total={categoryTotal} />
            <ul className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs">
              {SEGMENTS.filter((s) => s.key !== "otherBytes" || data.otherBytes > 0).map((s) => (
                <li key={s.key} className="flex items-center gap-2">
                  <span className={cn("size-2 shrink-0 rounded-full", s.className)} />
                  <span className="min-w-0 flex-1 truncate">{s.label}</span>
                  <span className="text-muted-foreground tabular-nums">{formatBytes(data[s.key])}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

/** A ring split by category, the total in the middle. */
function CategoryRing({ data, total }: { data: StorageBreakdown; total: number }) {
  const radius = 42
  const circumference = 2 * Math.PI * radius
  const arcs = SEGMENTS.filter((s) => data[s.key] > 0).reduce<{ key: string; stroke: string; length: number; offset: number }[]>(
    (list, s) => {
      const start = list.length > 0 ? list[list.length - 1].offset + list[list.length - 1].length : 0
      return [...list, { key: s.key, stroke: s.stroke, length: total > 0 ? (data[s.key] / total) * circumference : 0, offset: start }]
    },
    []
  )
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="10" className="stroke-muted" />
        {arcs.map((arc) => (
          <circle
            key={arc.key}
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            strokeWidth="10"
            className={arc.stroke}
            strokeDasharray={`${arc.length} ${circumference - arc.length}`}
            strokeDashoffset={-arc.offset}
          />
        ))}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-sm font-semibold tabular-nums">{formatBytes(total)}</span>
        <span className="text-[10px] text-muted-foreground">Total</span>
      </span>
    </div>
  )
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card px-4 py-3">
      <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
      <span className="truncate font-heading text-2xl font-semibold tabular-nums">{value}</span>
      <span className="truncate text-[11px] text-muted-foreground" title={detail}>
        {detail}
      </span>
    </div>
  )
}

// ─── Finder ───

export interface StorageFilters {
  category: StorageCategory | "all"
  clientId: string
  mediaKind: ReviewMediaKind | "all"
  /** Minimum size in bytes as a string ("0" = any). */
  minBytes: string
  /** Uploaded within this many days ("0" = any time). */
  days: string
}

export const EMPTY_STORAGE_FILTERS: StorageFilters = { category: "all", clientId: "all", mediaKind: "all", minBytes: "0", days: "0" }

export function storageFiltersActive(f: StorageFilters) {
  return f.category !== "all" || f.clientId !== "all" || f.mediaKind !== "all" || f.minBytes !== "0" || f.days !== "0"
}

const CATEGORY_ITEMS = [
  { value: "all", label: "All" },
  { value: "DELIVERABLE", label: "Deliverables" },
  { value: "RAW_SOURCE", label: "Raw files" },
]
const TYPE_ITEMS = [
  { value: "all", label: "Any type" },
  { value: "VIDEO", label: "Video" },
  { value: "IMAGE", label: "Image" },
]
const SIZE_ITEMS = [
  { value: "0", label: "Any size" },
  { value: String(100 * 1024 ** 2), label: "Over 100 MB" },
  { value: String(1024 ** 3), label: "Over 1 GB" },
  { value: String(5 * 1024 ** 3), label: "Over 5 GB" },
]
const DATE_ITEMS = [
  { value: "0", label: "Any date" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
]

/** Category · Client · Type · Size · Date — any one set switches the page to a flat, filtered list of files. */
export function StorageFilterBar({
  filters,
  onChange,
}: {
  filters: StorageFilters
  onChange: (next: StorageFilters) => void
}) {
  const { roots } = useClientTree()
  const clientItems = [
    { value: "all", label: "Any brand" },
    ...roots.flatMap((root) => [
      { value: String(root.id), label: root.name },
      ...root.children.map((c) => ({ value: String(c.id), label: `${root.name} / ${c.name}` })),
    ]),
  ]
  const pick = (key: keyof StorageFilters, label: string, items: { value: string; label: string }[], width: string) => (
    <Select items={items} value={filters[key]} onValueChange={(v) => v && onChange({ ...filters, [key]: v as string })}>
      <SelectTrigger className={cn("h-8 text-xs", width)} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter files">
      {/* Timeliner's file explorer chips: what kind of file, one tap each. */}
      <div className="flex items-center gap-1" role="group" aria-label="Category">
        {CATEGORY_ITEMS.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filters.category === item.value}
            onClick={() => onChange({ ...filters, category: item.value as StorageFilters["category"] })}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
              filters.category === item.value
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            )}
          >
            {item.value !== "all" && (
              <span
                className={cn("size-1.5 rounded-full", item.value === "DELIVERABLE" ? "bg-primary" : "bg-sky-400 dark:bg-sky-500")}
              />
            )}
            {item.label}
          </button>
        ))}
      </div>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      {pick("clientId", "Brand", clientItems, "w-44")}
      {pick("mediaKind", "Type", TYPE_ITEMS, "w-28")}
      {pick("minBytes", "Size", SIZE_ITEMS, "w-32")}
      {pick("days", "Date", DATE_ITEMS, "w-32")}
      {storageFiltersActive(filters) && (
        <button
          type="button"
          onClick={() => onChange(EMPTY_STORAGE_FILTERS)}
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          Clear filters
        </button>
      )}
    </div>
  )
}

/**
 * Every file of the workspace that matches — largest first by default, so the big ones surface — with where it comes
 * from (client, task), its versions and what they take up together.
 */
export function StorageFinder({
  workspaceId,
  filters,
  query,
  onOpenFolder,
}: {
  workspaceId: string
  filters: StorageFilters
  query: string
  onOpenFolder: (folderId: string) => void
}) {
  const [sort, setSort] = useState<"size" | "updated" | "name">("size")
  const [result, setResult] = useState<{ key: string; files: StorageFile[]; truncated: boolean } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)
  const q = query || ""
  const { category, clientId, mediaKind, minBytes, days } = filters
  const key = [workspaceId, q, category, clientId, mediaKind, minBytes, days, sort].join("|")

  useEffect(() => {
    let cancelled = false
    const request: StorageFileSearchParams = {
      q: q || undefined,
      category: category === "all" ? undefined : category,
      clientId: clientId === "all" ? undefined : clientId,
      mediaKind: mediaKind === "all" ? undefined : mediaKind,
      minBytes: minBytes === "0" ? undefined : Number(minBytes),
      // "Last N days" counts back from when the search runs.
      since: days === "0" ? undefined : sinceDays(Number(days)),
      sort,
      limit: 200,
    }
    searchStorageFiles(workspaceId, request)
      .then(({ data }) => !cancelled && setResult({ key, files: data.files, truncated: data.truncated }))
      .catch(() => !cancelled && setError({ key, message: "Couldn't search the files." }))
    return () => {
      cancelled = true
    }
  }, [key, workspaceId, q, category, clientId, mediaKind, minBytes, days, sort])

  const current = result?.key === key ? result : null
  const currentError = error?.key === key ? error.message : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {current
            ? `${current.files.length}${current.truncated ? "+" : ""} ${current.files.length === 1 ? "file" : "files"} in this workspace${current.truncated ? " — narrow the filters to see the rest" : ""}`
            : "Searching…"}
        </p>
        <Select
          items={[
            { value: "size", label: "Largest first" },
            { value: "updated", label: "Newest first" },
            { value: "name", label: "Name" },
          ]}
          value={sort}
          onValueChange={(v) => v && setSort(v as typeof sort)}
        >
          <SelectTrigger className="h-8 w-36 text-xs" aria-label="Sort">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="size">Largest first</SelectItem>
            <SelectItem value="updated">Newest first</SelectItem>
            <SelectItem value="name">Name</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {currentError ? (
        <FormAlert variant="error">{currentError}</FormAlert>
      ) : !current ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : current.files.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">No files match these filters.</p>
      ) : (
        <ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3 overflow-y-auto">
          {current.files.map((file) => (
            <li key={file.assetId}>
              <FileTile file={file} onOpenFolder={onOpenFolder} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function FileTile({ file, onOpenFolder }: { file: StorageFile; onOpenFolder: (folderId: string) => void }) {
  const openTask = useOpenTask()
  const taskId = file.taskId
  const Icon = file.mediaKind === "VIDEO" ? Film : ImageIcon
  const origin = [file.category === "DELIVERABLE" ? "Deliverable" : "Raw source", file.clientName].filter(Boolean).join(" · ")
  return (
    <div className="flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <Icon className="size-5 text-muted-foreground" strokeWidth={1.75} />
        {file.versionNumber !== null && (
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">V{file.versionNumber}</span>
        )}
      </div>
      <p className="line-clamp-2 text-sm font-semibold break-all text-foreground" title={file.name}>
        {file.name}
      </p>
      <p className="text-[11px] text-muted-foreground">
        {origin} · {formatBytes(file.sizeBytes)}
        {file.versionCount > 1 && (
          <span title="Every version together — what deleting this file would free">
            {" "}
            · {file.versionCount} versions, {formatBytes(file.totalBytes)}
          </span>
        )}
      </p>
      {file.taskTitle && taskId && (
        // Video review R1 (V11): the task view over Storage, on this file — closing it comes back to these results.
        <button
          type="button"
          onClick={() => openTask(taskId, { assetId: file.assetId })}
          className="truncate text-left text-[11px] text-primary-ink hover:underline"
          title={file.taskTitle}
        >
          Task: {file.taskTitle}
        </button>
      )}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
        <span>Updated {formatRelativeTime(file.updatedAt)}</span>
        <button
          type="button"
          onClick={() => onOpenFolder(file.folderId)}
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          <Folder className="size-3" />
          Open folder
        </button>
      </div>
    </div>
  )
}

/** A zone-less local date-time `days` ago, as the API's LocalDateTime expects. */
function sinceDays(days: number) {
  const d = new Date(Date.now() - days * 86_400_000)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
}
