import { X } from "lucide-react"

/**
 * What the filters are doing to a comment list: how many are left, each filter that isn't on show elsewhere with a way
 * off it, and a way back to everything. It also owns up to the open note being one of those filtered away, so a filter
 * never makes the note on screen vanish without a word. Both review pages show it, only while a filter is on.
 */
export default function ReviewFilterBar({
  shown,
  total,
  chips = [],
  noteHidden = false,
  onShowNote,
  onClear,
}: {
  shown: number
  total: number
  chips?: { label: string; onClear: () => void }[]
  noteHidden?: boolean
  onShowNote?: () => void
  onClear: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
      <span className="tabular-nums">
        {shown} of {total}
      </span>
      {chips.map((chip) => (
        <span key={chip.label} className="inline-flex h-6 max-w-40 items-center gap-0.5 rounded-full bg-muted pr-0.5 pl-2 text-foreground">
          <span className="truncate">{chip.label}</span>
          <button
            type="button"
            aria-label={`Remove filter: ${chip.label}`}
            onClick={chip.onClear}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <button type="button" onClick={onClear} className="ml-auto font-medium text-foreground hover:underline">
        Clear filters
      </button>
      {noteHidden && (
        <p className="w-full">
          The open note is filtered out.{" "}
          <button type="button" onClick={onShowNote} className="font-medium text-foreground hover:underline">
            Show it
          </button>
        </p>
      )}
    </div>
  )
}
