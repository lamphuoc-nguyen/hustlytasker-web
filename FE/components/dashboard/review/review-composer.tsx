"use client"

/**
 * The note being written, Timeliner-style: what it points at in the title, Timecoded or General, the text, then emoji,
 * images, who will see it and send. Leaf component: the review page decides where it sits (the foot of the panel, or
 * floating over the player when there's no panel), where a note points, and posts it.
 */
import { useEffect, useRef, useState } from "react"
import { ImageIcon, ImagePlus, Loader2, Lock, Mic, PenLine, Send, Smile, Square, UnfoldHorizontal, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatClock } from "@/lib/format-timecode"
import { isImeKey } from "@/lib/ime"
import { isVoiceNote } from "@/lib/review-comment-attachments"
import { formatRangeLabel, type TimeRange } from "@/lib/review-range"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

/** A voice note stops on its own after this long — a few minutes is a note, not a meeting (and stays well under 10 MB). */
const MAX_RECORDING_SECONDS = 5 * 60

/** The first container this browser can record into: WebM/Opus (Chrome, Firefox), else MP4/AAC (Safari). */
function recordingMime() {
  if (typeof MediaRecorder === "undefined") return null
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) ?? ""
}

/**
 * Records one voice note from the microphone. `start` asks for the mic (the browser's own prompt), `stop` hands the
 * recording over as a file, `cancel` throws it away. The mic is released either way.
 */
function useVoiceRecorder(onRecorded: (file: File) => void, onError: (message: string) => void) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const keepRef = useRef(true)

  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    const cap = setTimeout(() => recorderRef.current?.stop(), MAX_RECORDING_SECONDS * 1000)
    return () => {
      clearInterval(timer)
      clearTimeout(cap)
    }
  }, [recording])

  // A recording left running when the composer closes is discarded and the mic released.
  useEffect(
    () => () => {
      keepRef.current = false
      recorderRef.current?.stop()
    },
    []
  )

  async function start() {
    if (recorderRef.current) return
    const mime = recordingMime()
    if (mime === null || !navigator.mediaDevices?.getUserMedia) {
      onError("This browser can't record audio.")
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      const chunks: Blob[] = []
      recorder.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data)
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        setRecording(false)
        recorderRef.current = null
        if (!keepRef.current || chunks.length === 0) return
        const type = recorder.mimeType || mime || "audio/webm"
        const extension = type.includes("mp4") ? "m4a" : "webm"
        onRecorded(new File(chunks, `voice-note-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${extension}`, { type }))
      }
      recorderRef.current = recorder
      keepRef.current = true
      setSeconds(0)
      recorder.start()
      setRecording(true)
    } catch {
      onError("Couldn't use the microphone — allow it in the browser to record a voice note.")
    }
  }

  return {
    recording,
    seconds,
    start,
    stop: () => recorderRef.current?.stop(),
    cancel: () => {
      keepRef.current = false
      recorderRef.current?.stop()
    },
  }
}

/** What a note carries beyond its words, as chips: both review pages show the same ones. */
export function NoteChips({
  versionNote,
  lostFiles = 0,
  range,
  onAddRange,
  onClearRange,
  shapeCount = 0,
  onClearDrawing,
}: {
  /** "Draft on v3": which version this note goes to. */
  versionNote?: string | null
  /** Images a reload couldn't keep. */
  lostFiles?: number
  /** The note's range, finished. */
  range?: TimeRange | null
  /** Present when the note could have a range and has none yet. */
  onAddRange?: () => void
  onClearRange: () => void
  shapeCount?: number
  onClearDrawing: () => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      {versionNote && (
        <span className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground">{versionNote}</span>
      )}
      {lostFiles > 0 && (
        <span className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-foreground">
          {lostFiles} {lostFiles === 1 ? "file" : "files"} weren&apos;t kept. Attach again.
        </span>
      )}
      {range ? (
        <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-1.5 py-0.5 text-sky-700 dark:text-sky-300">
          <UnfoldHorizontal className="size-3" />
          {formatRangeLabel(range)}
          {/* Clearing the range keeps the text and the drawing. */}
          <button type="button" aria-label="Remove the range" onClick={onClearRange}>
            <X className="size-3" />
          </button>
        </span>
      ) : (
        onAddRange && (
          <button
            type="button"
            onClick={onAddRange}
            title="Comment on a stretch of the video — then drag the two handles on the timeline"
            className="inline-flex items-center gap-1 rounded-md border border-dashed border-sky-500/50 px-1.5 py-0.5 text-sky-700 hover:bg-sky-500/10 dark:text-sky-300"
          >
            <UnfoldHorizontal className="size-3" />
            Range
          </button>
        )
      )}
      {shapeCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-primary-ink">
          <PenLine className="size-3" />
          Drawing · {shapeCount} shape{shapeCount === 1 ? "" : "s"}
          <button type="button" aria-label="Discard the drawing" onClick={onClearDrawing}>
            <X className="size-3" />
          </button>
        </span>
      )}
    </div>
  )
}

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
  onAddVoiceNote,
  autoRecordToken = 0,
  onRemoveFile,
  chips,
  audience,
  disabled = false,
  autoFocus = true,
  onTextFocus,
  onAnchorClick,
  retargetLabel,
  onRetarget,
  onDiscard,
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
  /** A voice note recorded with the mic — present when this composer can take one. */
  onAddVoiceNote?: (file: File) => void
  /** Changes (to a new non-zero value) to start recording right away — the player's mic button. */
  autoRecordToken?: number
  onRemoveFile: (index: number) => void
  /** A range or a drawing going out with this note. */
  chips?: React.ReactNode
  /** Who reads it: the team only, or the client too (a reply on the client's thread). Absent: no question of it. */
  audience?: "internal" | "client"
  /** Nothing can be written yet (a version still processing). */
  disabled?: boolean
  /** Take the cursor on opening. Off for a composer that is always there: being there isn't starting a note. */
  autoFocus?: boolean
  /** The text box took the cursor: the moment has to hold still while it's written. */
  onTextFocus?: () => void
  /** Clicking the moment goes back to it. */
  onAnchorClick?: () => void
  /** The playhead has moved off the note's moment: "Use 0:20" points the note there instead. */
  retargetLabel?: string | null
  onRetarget?: () => void
  /** Present when there's something to throw away. */
  onDiscard?: () => void
  onSubmit: () => void
  /** Absent: this composer is always there, with nothing to close. */
  onClose?: () => void
  className?: string
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const localRef = useRef<HTMLTextAreaElement>(null)
  const [recordError, setRecordError] = useState<string | null>(null)
  const recorder = useVoiceRecorder(
    (file) => {
      setRecordError(null)
      onAddVoiceNote?.(file)
    },
    setRecordError
  )
  const startRef = useRef(recorder.start)
  useEffect(() => {
    startRef.current = recorder.start
  })
  useEffect(() => {
    if (autoRecordToken) void startRef.current()
  }, [autoRecordToken])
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
      role="group"
      aria-label={title}
      data-review-composer=""
      className={cn(
        "flex w-80 max-w-[calc(100%-2rem)] flex-col gap-2 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl",
        className
      )}
      onKeyDown={(e) => {
        // Keys typed here are the note's, not the player's shortcuts.
        e.stopPropagation()
        if (e.key === "Escape") {
          e.preventDefault()
          onClose?.()
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{title}</span>
          {anchor &&
            mode !== "general" &&
            (onAnchorClick ? (
              <button
                type="button"
                title="Go to this moment"
                onClick={onAnchorClick}
                className="shrink-0 rounded-md bg-primary/15 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary-ink hover:bg-primary/25"
              >
                {anchor}
              </button>
            ) : (
              <span className="shrink-0 rounded-md bg-primary/15 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary-ink">
                {anchor}
              </span>
            ))}
          {retargetLabel && mode !== "general" && (
            <button
              type="button"
              onClick={onRetarget}
              className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Use {retargetLabel}
            </button>
          )}
        </p>
        {onClose && (
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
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
        autoFocus={autoFocus}
        value={draft}
        maxLength={maxLength}
        onChange={(e) => onDraftChange(e.target.value)}
        onFocus={onTextFocus}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !isImeKey(e)) {
            e.preventDefault()
            if (canSend) onSubmit()
          }
        }}
        placeholder={placeholder}
        rows={3}
        disabled={posting || disabled}
        className="min-h-16 w-full resize-none rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />

      {pendingFiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pendingFiles.map((file, index) => (
            <span
              key={`${file.name}-${index}`}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs"
            >
              {isVoiceNote(file.type) ? (
                <Mic className="size-3 shrink-0 text-muted-foreground" />
              ) : (
                <ImageIcon className="size-3 shrink-0 text-muted-foreground" />
              )}
              <span className="max-w-36 truncate">{isVoiceNote(file.type) ? "Voice note" : file.name}</span>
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
      {(error || recordError) && <p className="text-xs text-destructive">{error ?? recordError}</p>}
      {recorder.recording && (
        <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs" role="status">
          <span className="size-2 animate-pulse rounded-full bg-destructive" aria-hidden />
          <span className="font-medium text-destructive">Recording</span>
          <span className="font-mono text-muted-foreground tabular-nums">{formatClock(recorder.seconds)}</span>
          <button type="button" onClick={recorder.cancel} className="ml-auto text-muted-foreground hover:text-foreground">
            Discard
          </button>
          <Button size="xs" variant="destructive" className="gap-1" onClick={recorder.stop}>
            <Square className="size-3" fill="currentColor" />
            Stop
          </Button>
        </div>
      )}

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
          disabled={posting || disabled || !canAttachMore}
          onClick={() => fileRef.current?.click()}
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        >
          <ImagePlus className="size-4" />
        </button>
        {onAddVoiceNote && (
          <button
            type="button"
            title="Voice message"
            aria-label="Record a voice message"
            aria-pressed={recorder.recording}
            disabled={posting || !canAttachMore || recorder.recording}
            onClick={() => void recorder.start()}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40",
              recorder.recording && "text-destructive"
            )}
          >
            <Mic className="size-4" />
          </button>
        )}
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

        {onDiscard && (
          <button
            type="button"
            disabled={posting}
            onClick={onDiscard}
            className="ml-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            Discard
          </button>
        )}

        {audience ? (
          <span
            className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground"
            title={
              audience === "internal"
                ? "Team only — the client never sees internal notes"
                : "A reply on the client's thread — your client can see this"
            }
          >
            {audience === "internal" ? <Lock className="size-3" /> : null}
            {audience === "internal" ? "Internal" : "Client can see"}
          </span>
        ) : (
          <span className="ml-auto" />
        )}
        {/* Outline, never lime (CO-08, E8): the review page's one lime fill is its next action (Start, a decision,
            upload), and a note's Send would make a second one. The document composer is outline too. */}
        <Button variant="outline" size="icon-sm" onClick={onSubmit} disabled={!canSend} aria-label="Send comment">
          {posting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
        </Button>
      </div>
    </div>
  )
}
