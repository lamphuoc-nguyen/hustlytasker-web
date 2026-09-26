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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"

// ─── Usage summary ───

/** The chart's categories, in bar order. Each has a literal class so Tailwind keeps it. */
const SEGMENTS = [
  { key: "deliverablesBytes", label: "Deliverables", className: "bg-primary" },
  { key: "rawSourcesBytes", label: "Raw sources", className: "bg-sky-400/70 dark:bg-sky-500/60" },
  { key: "oldVersionsBytes", label: "Old versions", className: "bg-amber-400/70 dark:bg-amber-500/60" },
  { key: "hqFilesBytes", label: "HQ files", className: "bg-violet-400/70 dark:bg-violet-500/60" },
  { key: "commentImagesBytes", label: "Comment images", className: "bg-emerald-400/70 dark:bg-emerald-500/60" },
  { key: "otherBytes", label: "Other", className: "bg-muted-foreground/40" },
] as const satisfies readonly { key: keyof StorageBreakdown; label: string; className: string }[]

/**
 * Velox Storage (VX-D24): what the agency stores and why the quota grows — used (against the plan when it has a
 * limit), raw sources, deliverables and trash, then one bar split by category, with the largest category and what
 * cleanup could free spelled out. Agency-wide: every workspace's files count toward the same plan.
 */
export function StorageUsage({ workspaceId, profileId }: { workspaceId: string; profileId: string | null }) {
  const [breakdown, setBreakdown] = useState<{ key: string; data: StorageBreakdown } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [usage, setUsage] = useState<UsageResponse | null>(null)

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
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />

  const limit = usage?.storageLimitBytes ?? null
  const used = usage ? usage.storageUsedBytes : data.countedBytes
  // Other agencies sharing the plan: counted in `used`, not in this agency's categories.
  const otherAgencies = Math.max(0, used - data.countedBytes)
  const scale = Math.max(limit ?? 0, used, 1)
  const largest = [...SEGMENTS].sort((a, b) => data[b.key] - data[a.key])[0]
  const reclaimable = data.oldVersionsBytes + data.trashBytes

  return (
    <section aria-label="Storage usage" className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Storage used"
          value={formatBytes(used)}
          detail={limit ? `of ${formatBytes(limit)} on your plan` : usage ? "No storage limit on your plan" : "This agency's files"}
        />
        <Stat label="Raw sources" value={formatBytes(data.rawSourcesBytes)} detail="Footage and assets on no task" />
        <Stat label="Deliverables" value={formatBytes(data.deliverablesBytes)} detail="Latest version of task outputs" />
        <Stat
          label="In trash"
          value={formatBytes(data.trashBytes)}
          detail={`Restorable ${data.trashRetentionDays} days, then deleted · not counted`}
        />
      </div>

      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${formatBytes(used)} used${limit ? ` of ${formatBytes(limit)}` : ""}`}
      >
        {SEGMENTS.map((s) =>
          data[s.key] > 0 ? (
            <span
              key={s.key}
              title={`${s.label}: ${formatBytes(data[s.key])}`}
              className={cn("h-full", s.className)}
              style={{ width: `${(data[s.key] / scale) * 100}%` }}
            />
          ) : null
        )}
        {otherAgencies > 0 && (
          <span
            title={`Other agencies on your plan: ${formatBytes(otherAgencies)}`}
            className="h-full bg-foreground/20"
            style={{ width: `${(otherAgencies / scale) * 100}%` }}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {SEGMENTS.filter((s) => data[s.key] > 0).map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", s.className)} />
            {s.label} {formatBytes(data[s.key])}
          </span>
        ))}
        {otherAgencies > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-foreground/20" />
            Other agencies on your plan {formatBytes(otherAgencies)}
          </span>
        )}
        <span className="ml-auto">
          {data[largest.key] > 0 && (
            <>
              Largest: <span className="font-medium text-foreground">{largest.label}</span> ·{" "}
            </>
          )}
          Reclaimable: <span className="font-medium text-foreground">{formatBytes(reclaimable)}</span>
          <span title="Old versions you could delete, plus what's already in the trash"> (old versions + trash)</span>
        </span>
      </div>
    </section>
  )
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card px-4 py-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-heading text-2xl font-semibold tabular-nums">{value}</span>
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
  { value: "all", label: "Any category" },
  { value: "DELIVERABLE", label: "Deliverables" },
  { value: "RAW_SOURCE", label: "Raw sources" },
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
    { value: "all", label: "Any client" },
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
      {pick("category", "Category", CATEGORY_ITEMS, "w-36")}
      {pick("clientId", "Client", clientItems, "w-44")}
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
      {file.taskTitle && file.taskId && (
        <Link
          href={`/dashboard/tasks/${encodeURIComponent(file.taskId)}/review`}
          className="truncate text-[11px] text-primary hover:underline"
          title={file.taskTitle}
        >
          Task: {file.taskTitle}
        </Link>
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
