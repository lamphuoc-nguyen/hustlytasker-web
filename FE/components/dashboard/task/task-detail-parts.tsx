"use client"

/** The small building blocks a task's detail surfaces are assembled from: a labelled row,
 *  a section heading, an editable card and its context menu. They were exported out of
 *  task-detail-modal.tsx, which meant the task-request sheet had to import from a modal it
 *  never renders. */
import { ExternalLink, Pencil, RotateCcw, Undo2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

export function formatDateTime(iso: string | null): string | null {
  if (!iso) return null
  return dateTimeFormatter.format(new Date(iso))
}

export function EditablePanelMenu({
  enabled,
  canReset,
  canRevert,
  onReset,
  onRevert,
  children,
}: {
  enabled: boolean
  canReset: boolean
  canRevert: boolean
  onReset: () => void
  onRevert: () => void
  children: React.ReactNode
}) {
  if (!enabled) return <>{children}</>
  return (
    <ContextMenu>
      <ContextMenuTrigger className="contents">{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem disabled={!canReset} onClick={onReset}>
          <RotateCcw />
          Reset to default
        </ContextMenuItem>
        <ContextMenuItem disabled={!canRevert} onClick={onRevert}>
          <Undo2 />
          Revert changes
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function NoteIllustration() {
  return (
    <svg
      width="140"
      height="124"
      viewBox="0 0 180 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="size-auto"
    >
      {/* Shadow */}
      <ellipse cx="90" cy="148" rx="60" ry="8" className="fill-muted-foreground/8 dark:fill-muted-foreground/5" />

      {/* Isometric board - back face */}
      <path
        d="M30 40 L90 10 L160 45 L100 75 Z"
        className="fill-muted/80 dark:fill-muted/40 stroke-border"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Board - front face */}
      <path
        d="M30 40 L100 75 L100 110 L30 75 Z"
        className="fill-muted dark:fill-muted/60 stroke-border"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Board - right face */}
      <path
        d="M100 75 L160 45 L160 80 L100 110 Z"
        className="fill-background stroke-border"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Content lines on the board surface - isometric */}
      <circle cx="62" cy="35" r="4" className="fill-primary/20" />
      <line
        x1="72"
        y1="33"
        x2="105"
        y2="17"
        className="stroke-muted-foreground/20"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="110"
        y1="15"
        x2="130"
        y2="5"
        className="stroke-muted-foreground/15"
        strokeWidth="4"
        strokeLinecap="round"
      />

      <circle cx="55" cy="50" r="4" className="fill-primary/30" />
      <line
        x1="65"
        y1="48"
        x2="100"
        y2="31"
        className="stroke-muted-foreground/20"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="105"
        y1="29"
        x2="135"
        y2="14"
        className="stroke-muted-foreground/12"
        strokeWidth="4"
        strokeLinecap="round"
      />

      <circle cx="48" cy="65" r="4" className="fill-destructive/25" />
      <line
        x1="58"
        y1="63"
        x2="88"
        y2="48"
        className="stroke-muted-foreground/18"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function NotesEmptyState({ interactive }: { interactive: boolean }) {
  return (
    <Empty className="py-4">
      <EmptyHeader>
        <EmptyMedia>
          <NoteIllustration />
        </EmptyMedia>
        <EmptyTitle>No notes yet</EmptyTitle>
        <EmptyDescription>
          {interactive ? "Click to add context for this task." : "Nothing has been added yet."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right font-medium text-foreground">{value}</span>
    </div>
  )
}

export function LinkRow({ label, href }: { label: string; href: string | null }) {
  if (!href) return null
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-w-0 items-center gap-1 truncate font-medium text-primary hover:underline"
      >
        <span className="truncate">{href}</span>
        <ExternalLink className="size-3 shrink-0" />
      </a>
    </div>
  )
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col rounded-xl border border-border px-3.5 py-3">
      <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="flex flex-col divide-y divide-border">{children}</div>
    </div>
  )
}

export function EditableCard({
  title,
  onEdit,
  className,
  children,
}: {
  title: string
  onEdit?: () => void
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${title.toLowerCase()}`}
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

/** Cancel/Save button row for a card-level inline editor (e.g. Deadline, Finance, Notes). */
export function InlineFieldActions({
  onCancel,
  onSave,
  saving,
}: {
  onCancel: () => void
  onSave: () => void
  saving: boolean
}) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" size="xs" onClick={onCancel} disabled={saving}>
        Cancel
      </Button>
      <Button size="xs" onClick={onSave} disabled={saving}>
        {saving ? "Saving..." : "Save"}
      </Button>
    </div>
  )
}

export function TimelineEntry({ dotClassName, children }: { dotClassName: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", dotClassName)} />
      <span className="text-xs text-muted-foreground">{children}</span>
    </li>
  )
}
