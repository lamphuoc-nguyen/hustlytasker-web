"use client"

/**
 * The note being written, floating over the player where the moment is — Timeliner-style: what it points at in the
 * title, Timecoded or General, the text, then emoji, images, who will see it and send. Leaf component: the review
 * page decides where a note points and posts it.
 */
import { useRef } from "react"
import { ImageIcon, ImagePlus, Loader2, Lock, Send, Smile, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const EMOJIS = ["👍", "👎", "🎉", "❤️", "🔥", "👀", "😂", "🙏", "✅", "❌", "⚠️", "💡", "🎵", "✂️", "🎬", "⏱️"]

export default function ReviewComposer({
  textareaRef,
  title,
  anchor,
  mode,
  onModeChange,
  draft,
  onDraftChange,
  placeholder,
  maxLength,
  posting,
  error,
  canSend,
  pendingFiles,
  attachAccept,
  canAttachMore,
  onAddFiles,
  onRemoveFile,
  chips,
  audience,
  onSubmit,
  onClose,
  className,
}: {
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>
  title: string
  /** What the note points at — "0:12", "0:12 – 0:20", "Page 3". Hidden for a General note. */
  anchor: string | null
  /** Pinned to the playhead (or page), or about the whole cut. Absent when there's no choice (a reply, a range). */
  mode?: "timecoded" | "general"
  onModeChange?: (mode: "timecoded" | "general") => void
  draft: string
  onDraftChange: (value: string) => void
  placeholder: string
  maxLength: number
  posting: boolean
  error: string | null
  canSend: boolean
  pendingFiles: File[]
  attachAccept: string
  canAttachMore: boolean
  onAddFiles: (files: FileList | null) => void
  onRemoveFile: (index: number) => void
  /** A range or a drawing going out with this note. */
  chips?: React.ReactNode
  /** Who reads it: the team only, or the client too (a reply on the client's thread). */
  audience: "internal" | "client"
  onSubmit: () => void
  onClose: () => void
  className?: string
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const localRef = useRef<HTMLTextAreaElement>(null)
  const areaRef = textareaRef ?? localRef

  function insert(text: string) {
    const area = areaRef.current
    if (!area) {
      onDraftChange(draft + text)
      return
    }
    const start = area.selectionStart ?? draft.length
    const end = area.selectionEnd ?? draft.length
    onDraftChange(draft.slice(0, start) + text + draft.slice(end))
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(start + text.length, start + text.length)
    })
  }

  return (
    <div
      role="dialog"
      aria-label={title}
      className={cn(
        "flex w-80 max-w-[calc(100%-2rem)] flex-col gap-2 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl",
        className
      )}
      onKeyDown={(e) => {
        // Keys typed here are the note's, not the player's shortcuts.
        e.stopPropagation()
        if (e.key === "Escape") {
          e.preventDefault()
          onClose()
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{title}</span>
          {anchor && mode !== "general" && (
            <span className="shrink-0 rounded-md bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
              {anchor}
            </span>
          )}
        </p>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {mode && onModeChange && (
        <div role="tablist" aria-label="Where the note points" className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5">
          {(["timecoded", "general"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={mode === option}
              onClick={() => onModeChange(option)}
              className={cn(
                "rounded-md py-1 text-xs font-medium transition-colors",
                mode === option ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option === "timecoded" ? "Timecoded" : "General"}
            </button>
          ))}
        </div>
      )}

      {chips}

      <textarea
        ref={areaRef}
        autoFocus
        value={draft}
        maxLength={maxLength}
        onChange={(e) => onDraftChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault()
            if (canSend) onSubmit()
          }
        }}
        placeholder={placeholder}
        rows={3}
        disabled={posting}
        className="min-h-16 w-full resize-none rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />

      {pendingFiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pendingFiles.map((file, index) => (
            <span
              key={`${file.name}-${index}`}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs"
            >
              <ImageIcon className="size-3 shrink-0 text-muted-foreground" />
              <span className="max-w-36 truncate">{file.name}</span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                disabled={posting}
                onClick={() => onRemoveFile(index)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex items-center gap-1">
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                title="Emoji"
                aria-label="Emoji"
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              />
            }
          >
            <Smile className="size-4" />
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="grid w-auto grid-cols-8 gap-0.5 p-1.5">
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => insert(emoji)}
                className="flex size-7 items-center justify-center rounded-md text-base hover:bg-muted"
              >
                {emoji}
              </button>
            ))}
          </PopoverContent>
        </Popover>
        <button
          type="button"
          title="Attach images"
          aria-label="Attach images"
          disabled={posting || !canAttachMore}
          onClick={() => fileRef.current?.click()}
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        >
          <ImagePlus className="size-4" />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={attachAccept}
          multiple
          className="hidden"
          onChange={(e) => {
            onAddFiles(e.target.files)
            e.target.value = ""
          }}
        />

        <span
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
          title={
            audience === "internal"
              ? "Team only — the client never sees internal notes"
              : "A reply on the client's thread — your client can see this"
          }
        >
          {audience === "internal" ? <Lock className="size-3" /> : null}
          {audience === "internal" ? "Internal" : "Client can see"}
        </span>
        <Button size="icon-sm" onClick={onSubmit} disabled={!canSend} aria-label="Send comment">
          {posting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
        </Button>
      </div>
    </div>
  )
}
